// Zoekwoorden normaliseren vóór er adviezen van worden gemaakt: "Geïntegreerde zonnepanelen" en
// "geintegreerde zonnepanelen" zijn hetzelfde zoekwoord en worden één advies (met de varianten erbij).
// Gelijk getrokken: hoofdletters, accenten, koppeltekens en leestekens, enkelvoud/meervoud
// (zonnepaneel/zonnepanelen, warmtepomp/warmtepompen) en los/aaneen geschreven (dak isolatie/dakisolatie).

import type { GscRow } from "./types"

const stem = (w: string) => {
  let s = w
  if (s.length > 5 && /en$/.test(s)) s = s.slice(0, -2)              // panelen → panel, pompen → pomp
  else if (s.length > 5 && /[^aeiou]s$/.test(s) && !/ss$/.test(s)) s = s.slice(0, -1)
  s = s.replace(/(.)\1$/, "$1")                                        // pompp → pomp, kozijnn → kozijn
  if (/z$/.test(s)) s = s.slice(0, -1) + "s"                           // huizen → huis
  return s
}

export function normQuery(q: string): string {
  return q.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/['’`´"]/g, "").replace(/[-_/.,:;!?()]+/g, " ").replace(/\s+/g, " ").trim()
    .split(" ").filter(Boolean).map(stem).join("")
    .replace(/(aa|ee|oo|uu)/g, m => m[0])                              // paneel/panelen, muur (los of aaneen)
}

interface Group { variants: Map<string, number> }   // variant → vertoningen (huidige periode)

// Kies per groep één vaste schrijfwijze: die waar al een beslissing op staat (zodat status en historie
// blijven kloppen), anders de variant met de meeste vertoningen, bij gelijkspel die met accenten.
export function canonicalQueries(queries: { query: string; impressions: number }[], decided: Set<string>): Map<string, { canonical: string; variants: string[] }> {
  const groups = new Map<string, Group>()
  for (const q of queries) {
    const k = normQuery(q.query)
    if (!k) continue
    const g = groups.get(k) || { variants: new Map() }
    g.variants.set(q.query, (g.variants.get(q.query) || 0) + q.impressions)
    groups.set(k, g)
  }
  const out = new Map<string, { canonical: string; variants: string[] }>()
  for (const g of groups.values()) {
    const vs = [...g.variants.entries()].sort((a, b) => b[1] - a[1] || Number(/[^\x00-\x7f]/.test(b[0])) - Number(/[^\x00-\x7f]/.test(a[0])) || a[0].localeCompare(b[0]))
    const canonical = vs.find(([v]) => decided.has(v))?.[0] || vs[0][0]
    const info = { canonical, variants: vs.map(([v]) => v) }
    for (const [v] of vs) out.set(v, info)
  }
  return out
}

// Rijen met dezelfde genormaliseerde vraag samenvoegen: vertoningen en klikken opgeteld, positie gewogen
export function mergeRows(rows: GscRow[], canon: Map<string, { canonical: string }>): GscRow[] {
  const m = new Map<string, GscRow>()
  for (const r of rows) {
    const c = canon.get(r.keys[0])?.canonical || r.keys[0]
    const cur = m.get(c)
    if (!cur) { m.set(c, { ...r, keys: [c, ...r.keys.slice(1)] }); continue }
    const imp = cur.impressions + r.impressions, clicks = cur.clicks + r.clicks
    m.set(c, { ...cur, impressions: imp, clicks, ctr: imp ? clicks / imp : 0, position: imp ? (cur.position * cur.impressions + r.position * r.impressions) / imp : cur.position })
  }
  return [...m.values()].sort((a, b) => b.impressions - a.impressions)
}
