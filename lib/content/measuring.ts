// Wat wordt er nu gemeten? Zolang een pagina in een meting zit, wordt een kans die díe pagina raakt nog geen kans:
// een nieuwe aanpassing tijdens de meting maakt onduidelijk wat het effect van de vorige was. Na de eindmeting
// mag het (weer) een kans worden.
//
// Telt mee: gepubliceerde artikelen (tot de eindmeting op 28 of 56 dagen), bijgewerkte pagina's (tot er een
// eindoordeel is) en lopende SEO-experimenten en -metingen (tot de eindmeting). Technische validaties niet.

import type { Experiment } from "@/lib/types"
import { experimentTargets, runInfo } from "@/lib/running"
import { normPage } from "@/lib/paths"
import { articleDone, dueDate, needs56 } from "./plan"
import { isPageUpdate, updateMeasureDate, updateNeeds56, type UpdateMeasure } from "./update"

export interface MeasureWindow { path: string; until: string; what: string }

type PublishedIdea = { id: string; title: string; published_url?: string | null; published_at?: string | null; advice?: string | null; target_page?: string | null; evals?: any; origin?: any; success_plan?: any }

const pathOf = (u?: string | null) => (u ? normPage(u.replace(/^https?:\/\/(www\.)?groeninjestraat\.nl/i, "")) : null)

export function measuringPages(ideas: PublishedIdea[], experiments: Experiment[], today = new Date().toISOString().slice(0, 10)): Map<string, MeasureWindow> {
  const out = new Map<string, MeasureWindow>()
  const add = (path: string | null, until: string, what: string) => {
    if (!path || path === "/" || until < today) return
    const cur = out.get(path)
    if (!cur || until > cur.until) out.set(path, { path, until, what })
  }
  for (const i of ideas) {
    if (!i.published_at) continue
    const changed = i.published_at.slice(0, 10)
    if (isPageUpdate(i)) {
      const m: UpdateMeasure | undefined = i.evals?.update
      if (m?.outcome) continue
      const long = m?.points?.d28 && updateNeeds56({ points: m.points, baseline: m.baseline ?? null })
      add(pathOf(i.published_url || i.target_page), updateMeasureDate(changed, long ? 56 : 28), `bijgewerkte pagina "${i.title}"`)
    } else {
      const s = { published_at: i.published_at, evals: i.evals, origin: i.origin, success_plan: i.success_plan }
      if (articleDone(s as any)) continue
      add(pathOf(i.published_url), dueDate(changed, needs56(s as any) ? "d56" : "d28"), `artikel "${i.title}"`)
    }
  }
  for (const e of experiments) {
    const run = runInfo(e, today)
    if (!run) continue
    for (const p of experimentTargets(e).pages) add(p, run.end, `meting "${e.description || e.query || p}"`)
  }
  return out
}

// Raakt deze kans een pagina die nu gemeten wordt? Alleen als de kans díe pagina zou veranderen of erover gaat:
// het advies werkt die pagina bij (of monitort haar), of de overlapcontrole wijst die pagina aan als de plek waar
// de vraag al (deels) staat. Een nieuw artikel dat alleen verwant is aan een gemeten pagina, mag wel.
export function waitsFor(row: { advice?: string | null; target_page?: string | null; insight?: any }, measuring: Map<string, MeasureWindow>): MeasureWindow | null {
  if (!measuring.size) return null
  const pages: string[] = []
  if (row.advice !== "nieuw" && row.target_page) pages.push(row.target_page)
  for (const m of row.insight?.overlap?.matches || []) if (["exact", "semantisch", "gedeeltelijk"].includes(m.level)) pages.push(m.path)
  for (const p of pages) { const w = measuring.get(normPage(p)); if (w) return w }
  return null
}

export const WAIT_NOTE = "Wacht op meting:"
export const waitNote = (w: MeasureWindow) => `${WAIT_NOTE} ${w.path} wordt nog gemeten (${w.what}) tot ${w.until}. Een nieuwe aanpassing nu maakt die meting onbetrouwbaar; daarna komt deze kans automatisch terug als hij dan nog speelt.`
