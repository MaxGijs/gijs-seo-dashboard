// Welke pagina's worden nu gemeten? Per pagina: wat er loopt (SEO-meting, bijgewerkte pagina of nieuw
// artikel), de volgende meting en wanneer de laatste meting klaar is. Zolang een SEO- of contentmeting
// op een pagina loopt, kan er geen nieuwe SEO-kans voor die pagina bij (zie lib/running.ts).
import type { Experiment } from "./types"
import type { RouteTry } from "./routes"
import type { ContentIdea } from "./content/model"
import { contentRuns, experimentTargets, isContentRun, runInfo } from "./running"
import { articleDone, dueDate, needs56, nextArticlePoint } from "./content/plan"
import { normPage } from "./paths"

export type MeasureKind = "seo" | "pagina" | "artikel"
export interface MeasuredItem { kind: MeasureKind; title: string; since: string; next: string | null; end: string; blocks: boolean; key: string }
export interface MeasuredPage { page: string; items: MeasuredItem[]; next: string | null; end: string; blockedUntil: string | null }

export function measuredPages(experiments: Experiment[], contentTries: RouteTry[], ideas: ContentIdea[], today = new Date().toISOString().slice(0, 10)): MeasuredPage[] {
  const map = new Map<string, MeasuredItem[]>()
  const add = (page: string, it: MeasuredItem) => { const p = normPage(page); map.set(p, [...(map.get(p) || []), it]) }
  // SEO-metingen en bijgewerkte contentpagina's (lopend, geen validaties); de homepage alleen als die zelf is aangepast
  for (const e of [...experiments, ...contentRuns(contentTries)]) {
    const run = runInfo(e, today)
    if (!run) continue
    const content = isContentRun(e)
    const pages = [...experimentTargets(e).pages]
    for (const p of pages) add(p, {
      kind: content ? "pagina" : "seo", key: `${e.id}|${p}`,
      title: content ? e.description : e.family_title || e.description,
      // De homepage blokkeert niet (bijna elke sitebrede aanpassing raakt "/"), net als in running.ts
      since: String(e.changed_at).slice(0, 10), next: run.next, end: run.end, blocks: normPage(p) !== "/",
    })
  }
  // Nieuwe artikelen die nog gemeten worden (eigen URL)
  for (const i of ideas) {
    if (i.status !== "gepubliceerd" || i.advice === "bijwerken" || !i.published_url || !i.published_at || articleDone(i as any)) continue
    const n = nextArticlePoint(i as any)
    add(i.published_url, {
      kind: "artikel", key: `a|${i.id}`, title: i.title, since: i.published_at.slice(0, 10), next: n?.date || null,
      end: dueDate(i.published_at, needs56(i as any) ? "d56" : "d28"), blocks: false,
    })
  }
  return [...map].map(([page, items]) => {
    const nexts = items.map(x => x.next).filter((x): x is string => !!x).sort()
    const blocking = items.filter(x => x.blocks).map(x => x.end).sort()
    return { page, items: items.sort((a, b) => a.since.localeCompare(b.since)), next: nexts[0] || null, end: items.map(x => x.end).sort().pop()!, blockedUntil: blocking.pop() || null }
  }).sort((a, b) => a.end.localeCompare(b.end) || a.page.localeCompare(b.page))
}
