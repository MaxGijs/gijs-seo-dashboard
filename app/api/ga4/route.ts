import { NextResponse } from "next/server"
import { BetaAnalyticsDataClient } from "@google-analytics/data"
import { requireUser } from "@/lib/server/guard"
import { PRIMARY_LEAD } from "@/lib/dashboard"

// GET /api/ga4?days=28&offset=0 — sessies en energiescanaanvragen (lead_created, per sessie) per dag.
// offset schuift het venster terug in de tijd, zodat de vorige periode even lang is als de huidige.
export async function GET(request: Request) {
  const guard = await requireUser()
  if (guard.error) return guard.error

  const { searchParams } = new URL(request.url)
  const days = Math.min(Math.max(parseInt(searchParams.get("days") || "28"), 1), 480)
  const offset = Math.max(parseInt(searchParams.get("offset") || "0"), 0)

  const propertyId = process.env.GA4_PROPERTY_ID
  if (!propertyId) {
    return NextResponse.json({ error: "GA4_PROPERTY_ID ontbreekt", code: "config" }, { status: 500 })
  }

  let credentials
  try {
    credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON!)
  } catch {
    return NextResponse.json({ error: "Serviceaccount-gegevens ongeldig", code: "config" }, { status: 500 })
  }

  const client = new BetaAnalyticsDataClient({ credentials })
  const startDate = `${days + offset - 1}daysAgo`
  const endDate = offset === 0 ? "today" : `${offset}daysAgo`

  // Alleen lead_created telt als energiescanaanvraag, en één sessie telt hooguit één keer (sessies met het event).
  // Definitief pas als lead_created in GA4 als key event staat; anders voorlopig (leadFinal = false) en dan
  // weegt het nergens mee (keyEvents = 0), maar staat het aantal wel als "mogelijke aanvragen" in leads.
  const leadFilter = { filter: { fieldName: "eventName", stringFilter: { matchType: "EXACT" as const, value: PRIMARY_LEAD } } }
  try {
    const byDim = async (dim: "landingPage" | "date") => {
      const [[base], [lead]] = await Promise.all([
        client.runReport({ property: `properties/${propertyId}`, dateRanges: [{ startDate, endDate }], metrics: [{ name: "sessions" }], dimensions: [{ name: dim }], limit: 5000 }),
        client.runReport({ property: `properties/${propertyId}`, dateRanges: [{ startDate, endDate }], metrics: [{ name: "sessions" }, { name: "keyEvents" }], dimensions: [{ name: dim }], dimensionFilter: leadFilter, limit: 5000 }),
      ])
      const leads = new Map<string, number>()
      let isKey = false
      for (const r of lead.rows || []) {
        leads.set(r.dimensionValues?.[0]?.value || "", Number(r.metricValues?.[0]?.value || 0))
        if (Number(r.metricValues?.[1]?.value || 0) > 0) isKey = true
      }
      return { base: base.rows || [], leads, isKey }
    }
    // Per landingspagina: sessies en aanvragen — voor de prioriteit per pagina
    if (searchParams.get("type") === "pages") {
      const { base, leads, isKey } = await byDim("landingPage")
      const merged = new Map<string, { path: string; sessions: number; keyEvents: number; leads: number }>()
      for (const r of base) {
        const raw = r.dimensionValues?.[0]?.value || "/"
        const path = (raw.split("?")[0] || "/").replace(/\/$/, "") || "/"
        const m = merged.get(path) || { path, sessions: 0, keyEvents: 0, leads: 0 }
        const l = leads.get(raw) || 0
        m.sessions += Number(r.metricValues?.[0]?.value || 0); m.leads += l; if (isKey) m.keyEvents += l
        merged.set(path, m)
      }
      return NextResponse.json({ rows: [...merged.values()].sort((a, b) => b.sessions - a.sessions), startDate, endDate, leadFinal: isKey, event: PRIMARY_LEAD })
    }
    // Per dag, in het GA4-antwoordformaat (metricValues[0] = sessies, [1] = aanvragen via lead_created)
    const { base, leads, isKey } = await byDim("date")
    const rows = base.map(r => {
      const d = r.dimensionValues?.[0]?.value || ""
      return { dimensionValues: [{ value: d }], metricValues: [{ value: String(r.metricValues?.[0]?.value || 0) }, { value: String(leads.get(d) || 0) }] }
    }).sort((a, b) => a.dimensionValues[0].value.localeCompare(b.dimensionValues[0].value))
    return NextResponse.json({ rows, leadFinal: isKey, event: PRIMARY_LEAD })
  } catch (err: any) {
    const message: string = err?.message || "Onbekende fout"
    const code = /PERMISSION_DENIED/i.test(message) ? "permission" : "error"
    return NextResponse.json({ error: message, code, serviceAccount: credentials?.client_email || null }, { status: 500 })
  }
}
