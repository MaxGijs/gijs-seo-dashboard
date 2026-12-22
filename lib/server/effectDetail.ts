// Extra gegevens voor een eerlijke uitkomst: hoe deden niet-aangepaste pagina's het in dezelfde periode,
// en verloor een andere eigen pagina op dezelfde zoekopdrachten? Alleen lezen uit Search Console.
import { gscQuery, serviceSearchConsole, toPath } from "./gsc"
import type { Control, QueryNum, Shift } from "@/lib/effects"

type Win = { start: string; end: string; days: number }
type SC = ReturnType<typeof serviceSearchConsole>
const norm = (u: string) => { const x = toPath(u).replace(/[?#].*$/, ""); return x.length > 1 ? x.replace(/\/+$/, "") : x || "/" }

// Per venster één keer ophalen (veel metingen delen dezelfde periode)
const cache = new Map<string, Promise<Map<string, number>>>()
function pagesIn(sc: SC, w: Win) {
  const k = `${w.start}|${w.end}`
  let p = cache.get(k)
  if (!p) {
    if (cache.size > 60) cache.clear()
    p = gscQuery(sc, { startDate: w.start, endDate: w.end, dimensions: ["page"], rowLimit: 5000 }).then(rows => {
      const m = new Map<string, number>()
      for (const r of rows) { const x = norm(r.keys[0]); m.set(x, (m.get(x) || 0) + r.impressions) }
      return m
    })
    p.catch(() => cache.delete(k))
    cache.set(k, p)
  }
  return p
}

// Niet-aangepaste pagina's: eerst in hetzelfde deel van de site (/kennis, /maatregelen, /regio), anders de hele
// site. Alleen pagina's die vóór de aanpassing al vertoningen hadden, zodat nieuwe pagina's niet meetellen.
export async function controlFor(sc: SC, own: string[], changed: Set<string>, before: Win, after: Win): Promise<Control | null> {
  const [b, a] = await Promise.all([pagesIn(sc, before), pagesIn(sc, after)])
  const skip = new Set([...own.map(norm), ...[...changed].map(norm)])
  const section = own.length ? `/${norm(own[0]).split("/")[1] || ""}` : "/"
  const calc = (scope: string): Control | null => {
    let n = 0, ib = 0, ia = 0
    for (const [p, imp] of b) {
      if (skip.has(p) || imp < 5 || (scope !== "/" && !p.startsWith(`${scope}/`))) continue
      n++; ib += imp / before.days; ia += (a.get(p) || 0) / after.days
    }
    if (n < 5 || ib * before.days < 300) return null
    return { ratio: Math.round(Math.min(4, Math.max(0.25, ia / ib)) * 100) / 100, pages: n, scope }
  }
  return (section !== "/" ? calc(section) : null) || calc("/")
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
export async function shiftFor(sc: SC, own: string[], after: QueryNum[], bw: Win, aw: Win): Promise<Shift | null> {
  const qs = [...after].sort((x, y) => y.impressions - x.impressions).slice(0, 10).map(q => q.query)
  if (!qs.length) return null
  const mine = new Set(own.map(norm))
  const read = async (w: Win) => {
    const rows = await gscQuery(sc, { startDate: w.start, endDate: w.end, dimensions: ["page"], dimensionFilterGroups: [{ filters: [{ dimension: "query", operator: "includingRegex", expression: `^(${qs.map(esc).join("|")})$` }] }], rowLimit: 200 })
    const m = new Map<string, number>()
    for (const r of rows) { const p = norm(r.keys[0]); m.set(p, (m.get(p) || 0) + (r.impressions * 28) / w.days) }
    return m
  }
  const [b, a] = await Promise.all([read(bw), read(aw)])
  const sum = (m: Map<string, number>) => [...mine].reduce((s, p) => s + (m.get(p) || 0), 0)
  const gained = sum(a) - sum(b)
  if (gained < 30) return null
  let best: Shift | null = null
  for (const [p, imp] of b) {
    if (mine.has(p) || imp < 30) continue
    const now = a.get(p) || 0
    // De andere pagina halveerde minstens, en dat verklaart een flink deel van de winst
    if (now <= imp * 0.5 && imp - now >= gained * 0.4 && (!best || imp - now > best.before - best.after)) best = { page: p, before: Math.round(imp), after: Math.round(now) }
  }
  return best
}

// Alle pagina's waaraan recent iets is veranderd: die horen niet in de vergelijkingsgroep
export async function changedPages(sb: any): Promise<Set<string>> {
  const since = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10)
  const [{ data: exps }, { data: ideas }] = await Promise.all([
    sb.from("seo_experiments").select("page, changed_pages, target_pages, baseline->targetPage").gte("changed_at", since),
    sb.from("content_ideas").select("published_url, target_page, advice").eq("status", "gepubliceerd").gte("published_at", since),
  ])
  const out = new Set<string>()
  for (const e of exps || []) for (const p of [e.page, e.targetPage, ...(Array.isArray(e.changed_pages) ? e.changed_pages : []), ...(Array.isArray(e.target_pages) ? e.target_pages : [])]) if (typeof p === "string" && p) out.add(norm(p))
  for (const i of ideas || []) { const p = i.published_url || (i.advice === "bijwerken" ? i.target_page : null); if (p) out.add(norm(p)) }
  return out
}
