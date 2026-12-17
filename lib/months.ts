// Clicks per maand (SEO-analyses): dagcijfers uit Search Console optellen per kalendermaand.
import type { GscRow } from "./types"

// Dagcijfers optellen per kalendermaand. Een eerste maand die niet vanaf de 1e in de data zit, valt weg
// (anders lijkt die maand ten onrechte laag); de lopende maand blijft, gemarkeerd als niet compleet.
export interface MonthRow { key: string; clicks: number; impressions: number; partial: boolean; until: string }
const MONTHS_LONG = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"]
const MONTHS_SHORT = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"]
export function perMonth(rows: GscRow[]): MonthRow[] {
  const days = [...rows].sort((a, b) => a.keys[0].localeCompare(b.keys[0]))
  const map = new Map<string, MonthRow>()
  for (const r of days) {
    const k = r.keys[0].slice(0, 7)
    const m = map.get(k) || { key: k, clicks: 0, impressions: 0, partial: false, until: r.keys[0] }
    m.clicks += r.clicks; m.impressions += r.impressions; m.until = r.keys[0]
    map.set(k, m)
  }
  const list = [...map.values()]
  if (days.length && days[0].keys[0].slice(8, 10) !== "01") list.shift()
  const last = list.at(-1)
  if (last) { const [y, mo] = last.key.split("-").map(Number); const end = new Date(Date.UTC(y, mo, 0)).getUTCDate(); last.partial = Number(last.until.slice(8, 10)) < end }
  return list
}
export const monthLabel = (m: MonthRow) => `${MONTHS_LONG[Number(m.key.slice(5, 7)) - 1]} ${m.key.slice(0, 4)}${m.partial ? ` (t/m ${Number(m.until.slice(8, 10))}e, loopt nog)` : ""}`
export const monthTick = (k: string) => `${MONTHS_SHORT[Number(k.slice(5, 7)) - 1]}${k.slice(5, 7) === "01" ? ` '${k.slice(2, 4)}` : ""}`

