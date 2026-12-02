// Conversie: sessies en energiescanaanvragen uit GA4, voor eigen taken die over leads gaan
// (bijvoorbeeld "woningscan verkorten"). Telt per sessie met de events die als aanvraag gelden.

import { ga4Client, readMeasurement } from "./dashboard"
import type { Measurement } from "@/lib/dashboard"

export interface ConversionWindow { start: string; end: string; sessions: number; requests: number | null; rate: number | null }

const fmt = (d: Date) => d.toISOString().slice(0, 10)
export const addDaysIso = (s: string, n: number) => fmt(new Date(new Date(`${s}T00:00:00Z`).getTime() + n * 86400000))

function pageFilter(page?: string | null) {
  if (!page || page === "/") return null
  return { filter: { fieldName: "landingPage", stringFilter: { matchType: "BEGINS_WITH", value: page } } }
}

export async function conversionWindows(windows: { start: string; end: string }[], page?: string | null): Promise<{ measurement: Measurement; windows: ConversionWindow[] }> {
  const g = ga4Client()
  const measurement = await readMeasurement(g)
  const pf = pageFilter(page)
  const lead = measurement.used.length ? { filter: { fieldName: "eventName", inListFilter: { values: measurement.used } } } : null
  const run = async (w: { start: string; end: string }, withLead: boolean) => {
    const parts = [pf, withLead ? lead : null].filter(Boolean) as any[]
    const [res] = await g.client.runReport({
      property: g.property, dateRanges: [{ startDate: w.start, endDate: w.end }], metrics: [{ name: "sessions" }],
      dimensionFilter: parts.length === 0 ? undefined : parts.length === 1 ? parts[0] : { andGroup: { expressions: parts } },
    } as any)
    return Number(res.rows?.[0]?.metricValues?.[0]?.value || 0)
  }
  const out = await Promise.all(windows.map(async w => {
    const [sessions, requests] = await Promise.all([run(w, false), lead ? run(w, true) : Promise.resolve(null)])
    return { ...w, sessions, requests, rate: requests !== null && sessions ? requests / sessions : null }
  }))
  return { measurement, windows: out }
}

// Oordeel: alleen als de meting klopt en er genoeg aanvragen zijn om iets te zeggen
export function conversionVerdict(before: ConversionWindow, after: ConversionWindow, measurement: Measurement): { verdict: "succesvol" | "niet_succesvol" | "onduidelijk"; reason: string } {
  if (measurement.status !== "ok") return { verdict: "onduidelijk", reason: "De meting van energiescanaanvragen klopt nog niet (zie de controletaak), dus geen oordeel." }
  if (before.requests === null || after.requests === null || before.rate === null || after.rate === null) return { verdict: "onduidelijk", reason: "Geen aanvraaggegevens." }
  if (before.requests + after.requests < 6) return { verdict: "onduidelijk", reason: `Te weinig aanvragen om iets te zeggen (${before.requests} vóór, ${after.requests} na).` }
  if (after.rate >= before.rate * 1.2 && after.requests >= before.requests + 2) return { verdict: "succesvol", reason: `Aandeel bezoeken met een aanvraag van ${(before.rate * 100).toFixed(1)}% naar ${(after.rate * 100).toFixed(1)}%.` }
  if (after.rate <= before.rate * 0.8 && after.requests < before.requests) return { verdict: "niet_succesvol", reason: `Aandeel bezoeken met een aanvraag daalde van ${(before.rate * 100).toFixed(1)}% naar ${(after.rate * 100).toFixed(1)}%.` }
  return { verdict: "onduidelijk", reason: "Geen duidelijke verandering in het aandeel bezoeken met een aanvraag." }
}

// GA4 per artikel: hoeveel mensen bekijken de pagina, hoe lang zijn ze er actief,
// en hoeveel energiescanaanvragen komen van mensen die via deze pagina binnenkwamen.
export interface ArticleGa4 {
  views: number; users: number; engagementSec: number | null
  landingSessions: number; requests: number | null; contacts: number | null; measurement: Measurement["status"]
  scrolled: number | null     // keer tot onderaan gelezen (GA4-event "scroll", 90%)
  ctaClicks: number | null    // klikken op de knop naar de energiescan (event "cta_click", via GTM); null = niet gemeten
  ctaChecked?: boolean        // bepaald met de controle of de knopmeting op dit soort pagina's werkt
}

// Event dat GTM stuurt bij een klik op een knop of link naar de energiescan
export const CTA_EVENT = "cta_click"
// Bestaande events die ook een klik richting de energiescan zijn (in de huidige GTM-container)
export const CTA_EVENTS = [CTA_EVENT, "region_to_scan"]
export async function articleGa4(path: string, start: string, end: string): Promise<ArticleGa4> {
  const g = ga4Client()
  const measurement = await readMeasurement(g)
  const p = path.replace(/\/$/, "") || "/"
  const paths = p === "/" ? ["/"] : [p, `${p}/`]
  const range = [{ startDate: start, endDate: end }]
  const pageF = { filter: { fieldName: "pagePath", inListFilter: { values: paths } } }
  const landF = { filter: { fieldName: "landingPage", inListFilter: { values: paths } } }
  const lead = measurement.used.length ? { filter: { fieldName: "eventName", inListFilter: { values: measurement.used } } } : null
  // Contactformulier: events met "contact" in de naam (geen energiescanaanvraag)
  const contactEvents = measurement.events.filter(e => /contact/i.test(e.name) && !measurement.used.includes(e.name) && e.count > 0).map(e => e.name)
  const contact = contactEvents.length ? { filter: { fieldName: "eventName", inListFilter: { values: contactEvents } } } : null
  // Werkt de meting op dit soort pagina's (zelfde eerste deel van het pad, bijv. /kennis/)? Dan is "geen event" echt 0.
  const section = p.split("/").filter(Boolean)[0]
  const sectionF = section ? { filter: { fieldName: "pagePath", stringFilter: { matchType: "BEGINS_WITH", value: `/${section}/` } } } : pageF
  const [[a], [b], c, d, [ev], [sec]] = await Promise.all([
    g.client.runReport({ property: g.property, dateRanges: range, metrics: [{ name: "screenPageViews" }, { name: "activeUsers" }, { name: "userEngagementDuration" }], dimensionFilter: pageF } as any),
    g.client.runReport({ property: g.property, dateRanges: range, metrics: [{ name: "sessions" }], dimensionFilter: landF } as any),
    lead ? g.client.runReport({ property: g.property, dateRanges: range, metrics: [{ name: "sessions" }], dimensionFilter: { andGroup: { expressions: [landF, lead] } } } as any) : Promise.resolve([null]),
    contact ? g.client.runReport({ property: g.property, dateRanges: range, metrics: [{ name: "sessions" }], dimensionFilter: { andGroup: { expressions: [landF, contact] } } } as any) : Promise.resolve([null]),
    // Gedrag op de pagina zelf: tot onderaan gelezen en klikken op de energiescanknop
    g.client.runReport({ property: g.property, dateRanges: range, dimensions: [{ name: "eventName" }], metrics: [{ name: "eventCount" }], dimensionFilter: { andGroup: { expressions: [pageF, { filter: { fieldName: "eventName", inListFilter: { values: ["scroll", "scroll_90", ...CTA_EVENTS] } } }] } } } as any),
    g.client.runReport({ property: g.property, dateRanges: [{ startDate: "90daysAgo", endDate: "yesterday" }], dimensions: [{ name: "eventName" }], metrics: [{ name: "eventCount" }], dimensionFilter: { andGroup: { expressions: [sectionF, { filter: { fieldName: "eventName", inListFilter: { values: ["scroll", "scroll_90", ...CTA_EVENTS] } } }] } } } as any),
  ])
  const secCount = (names: string[]) => names.reduce((s, n) => s + Number((sec as any)?.rows?.find((x: any) => x.dimensionValues?.[0]?.value === n)?.metricValues?.[0]?.value || 0), 0)
  const ctaWorks = secCount(CTA_EVENTS) > 0, scrollWorks = secCount(["scroll", "scroll_90"]) > 0
  const evCount = (name: string) => { const r = (ev as any)?.rows?.find((x: any) => x.dimensionValues?.[0]?.value === name); return r ? Number(r.metricValues[0].value) : null }
  const m = (r: any, i: number) => Number(r?.rows?.[0]?.metricValues?.[i]?.value || 0)
  const users = m(a, 1)
  return {
    views: m(a, 0), users,
    engagementSec: users ? Math.round(m(a, 2) / users) : null,
    landingSessions: m(b, 0),
    requests: lead ? m((c as any)[0], 0) : null,
    contacts: contact ? m((d as any)[0], 0) : null,
    // GTM stuurt scroll_90; anders het standaard-scrollevent van GA4 (uitgebreide metingen)
    scrolled: evCount("scroll_90") ?? evCount("scroll") ?? (scrollWorks ? 0 : null),
    // Geen klik-event op deze pagina: 0 als de knopmeting op dit soort pagina's de afgelopen 90 dagen wél events stuurde,
    // anders "niet gemeten" (dan stuurt Google Tag Manager hier waarschijnlijk niets)
    ctaClicks: CTA_EVENTS.map(evCount).every(v => v === null) ? (ctaWorks ? 0 : null) : CTA_EVENTS.reduce((a, e) => a + (evCount(e) || 0), 0),
    ctaChecked: true,
    measurement: measurement.status,
  }
}
