// Experimenten in één oogopslag: elke meting (of familie) krijgt een of meer van deze kenmerken.
// Ze sluiten elkaar niet uit: een lopende meting kan ook "actie nodig" zijn.
import { addDaysIso, latestReport, measureDate, stillExtended } from "./measureLogic"
import { RESULT, summarizeResults, type EffectResult } from "./effects"
import { nextMeasurement } from "./experiment"
import type { Experiment } from "./types"
import type { ContentIdea } from "./content/model"
import { articleDone, CONTENT_GOALS, latestArticleKey, nextArticlePoint, planVerdict, thin } from "./content/plan"
import { isPageUpdate, nextMilestone, judgeUpdate, updateLabel, type UpdateMeasure } from "./content/update"

export type ExpFilter = "actie" | "nieuw" | "lopend" | "onvoldoende" | "afgerond" | "beinvloed"
export const EXP_FILTERS: { id: ExpFilter; label: string; text: string }[] = [
  { id: "actie", label: "Actie nodig", text: "Verslechterd, vervolgadvies onderzoeken of opnieuw optimaliseren, of een meting die al dagen te laat is." },
  { id: "nieuw", label: "Gemeten deze week", text: "Metingen waarvan in de afgelopen 7 dagen een meting binnenkwam (los van of je ze al bekeken hebt)." },
  { id: "lopend", label: "Lopend", text: "Nog geen eindoordeel." },
  { id: "onvoldoende", label: "Onvoldoende data", text: "Te weinig vertoningen of bezoekers voor een oordeel; de meting is verlengd of gaf geen conclusie." },
  { id: "afgerond", label: "Afgerond", text: "Eindoordeel gegeven." },
  { id: "beinvloed", label: "Beïnvloed of ongeldig", text: "Een andere aanpassing in dezelfde periode, of de meting is ongeldig verklaard. Telt niet mee bij het leren." },
]
export const NEW_DAYS = 7
export const LATE_DAYS = 3

const daysBetween = (a: string, b: string) => Math.round((new Date(`${b.slice(0, 10)}T12:00:00Z`).getTime() - new Date(`${a.slice(0, 10)}T12:00:00Z`).getTime()) / 86400000)

export interface UnitFacts {
  flags: Set<ExpFilter>
  lastDate: string | null        // datum van de laatste meting
  lastDay: number | null         // dag van de laatste meting (7, 14, 28, 56)
  next: { date: string; days: number; label: string } | null
  late: boolean                  // volgende meting is meer dan LATE_DAYS dagen over tijd
  influenced: string[]           // andere aanpassingen in de meetperiode
}

export function unitFacts(members: Experiment[], today = new Date().toISOString().slice(0, 10)): UnitFacts {
  const flags = new Set<ExpFilter>()
  const reps = members.map(m => ({ m, r: latestReport(m) })).filter(x => !!x.r)
  const outcomes = members.map(m => (stillExtended(m as any) ? null : m.outcome))
  const open = outcomes.some(o => !o)
  if (open) flags.add("lopend")
  else if (!outcomes.every(o => o === "ongeldig" || o === "beinvloed")) flags.add("afgerond")
  const influenced = [...new Set(reps.flatMap(x => x.r!.influencedBy || []))]
  if (outcomes.some(o => o === "ongeldig" || o === "beinvloed") || influenced.length) flags.add("beinvloed")
  const sum = reps.length ? summarizeResults(reps.map(x => x.r!.result!)) : null
  if (outcomes.includes("onvoldoende_data") || sum?.key === "geen-data" || reps.some(x => x.r!.extend)) flags.add("onvoldoende")
  // Laatste meting
  let lastDate: string | null = null, lastDay: number | null = null
  for (const { m, r } of reps) { const d = measureDate(m.changed_at, r!.day); if (!lastDate || d > lastDate) { lastDate = d; lastDay = r!.day } }
  for (const m of members) if (m.result_7d && !lastDate) { lastDate = measureDate(m.changed_at, 7); lastDay = 7 }
  if (lastDate && lastDate <= today && daysBetween(lastDate, today) <= NEW_DAYS) flags.add("nieuw")
  // Volgende meting en achterstand
  const next = members.map(m => nextMeasurement(m as any, today)).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => a.date.localeCompare(b.date))[0] || null
  const late = !!next && next.date < addDaysIso(today, -LATE_DAYS)
  const advice = reps.map(x => x.r!.advice)
  if (sum?.key === "slechter" || advice.includes("onderzoeken") || advice.includes("opnieuw optimaliseren") || late) flags.add("actie")
  return { flags, lastDate, lastDay, next: next ? { date: next.date, days: next.days, label: next.label } : null, late, influenced }
}

// ── Content (gepubliceerde artikelen en bijgewerkte pagina's) ─────────────────

export interface ContentFacts {
  flags: Set<ExpFilter>
  goal: string
  status: { label: string; tone: "success" | "progress" | "mixed" | "error" | "neutral" | "warning" | "info" }
  result: { result: EffectResult; provisional: boolean } | null   // bijgewerkte pagina: uitkomst en zekerheid
  last: string | null             // laatste meting in één regel
  lastDate: string | null
  next: { date: string; days: number } | null
  late: boolean
  warning: string | null
}

export function contentFacts(i: ContentIdea, all: ContentIdea[], today = new Date().toISOString().slice(0, 10)): ContentFacts {
  const flags = new Set<ExpFilter>()
  const nf = (n: number) => n.toLocaleString("nl-NL")
  let goal: string, status: ContentFacts["status"], last: string | null = null, lastDate: string | null = null, next: ContentFacts["next"] = null, warning: string | null = null, result: ContentFacts["result"] = null
  if (isPageUpdate(i)) {
    const m: UpdateMeasure | undefined = (i.evals as any)?.update
    goal = "Vóór en na de aanpassing"
    const pts = m ? Object.values(m.points).filter(Boolean).sort((a, b) => b!.days - a!.days) : []
    const p = pts[0]
    if (p) { last = `Dag ${p.days}: ${nf(p.page.impressions)} vertoningen, ${nf(p.page.clicks)} klikken`; lastDate = p.measured_at.slice(0, 10) }
    const j = m ? judgeUpdate(m) : null
    if (j?.result) result = { result: j.result, provisional: !j.final }
    status = j?.result ? { label: updateLabel(j)!, tone: RESULT[j.result.key].tone } : { label: "Lopend", tone: "info" }
    if (m?.outcome) { flags.add("afgerond"); if (j?.result && ["verlies", "verbeteren"].includes(RESULT[j.result.key].group)) flags.add("actie") } else flags.add("lopend")
    if (m && !m.outcome) { const n = nextMilestone(m, m.changed_at || i.published_at!.slice(0, 10)); next = n ? { date: n.date, days: n.days } : null }
    if (m?.evidence === "te weinig data") flags.add("onvoldoende")
    if (pts.some(x => x!.confounders?.length)) { flags.add("beinvloed"); warning = `Beïnvloed: ${pts.flatMap(x => x!.confounders || []).slice(0, 2).join("; ")}` }
    if (!m?.baseline && !m?.outcome) warning = warning || "Nulmeting ontbreekt"
  } else {
    goal = i.success_plan ? CONTENT_GOALS[i.success_plan.goal].label : "Gevolgd, zonder doel"
    const v = planVerdict(i as any, all as any, today)
    const k = latestArticleKey(i)
    const e = k ? (i.evals as any)[k] : null
    if (e) { last = `Dag ${k!.slice(1)}: ${nf(e.impressions)} vertoningen, ${nf(e.clicks)} klikken${e.ga4 ? `, ${nf(e.ga4.views)}× bekeken` : ""}`; lastDate = (e.measured_at || "").slice(0, 10) || null }
    const done = articleDone(i as any)
    if (done) flags.add("afgerond"); else flags.add("lopend")
    status = v ? { label: v.label, tone: v.tone } : { label: done ? "Afgerond" : "Lopend", tone: done ? "neutral" : "info" }
    if (v?.label === "Niet geslaagd") flags.add("actie")
    if (v?.label === "Meetmethode ontbreekt") { flags.add("onvoldoende"); warning = i.success_plan?.goal === "aanvragen" ? "Aanvragen voorlopig: meting wordt gecontroleerd" : "Meetmethode ontbreekt" }
    if (thin(i.evals?.d28)) flags.add("onvoldoende")
    const n = nextArticlePoint(i as any)
    next = n ? { date: n.date, days: n.days } : null
    // Geen doel is geen probleem: een artikel wordt dan gevolgd (geen waarschuwing)
    const g = e?.ga4
    if (!warning && g && g.measurement !== "ok" && i.success_plan?.goal === "aanvragen") warning = "Aanvragen voorlopig: meting wordt gecontroleerd"
    if (!warning && e?.ga4Error) warning = "GA4 kon niet worden gelezen"
  }
  if (lastDate && lastDate <= today && daysBetween(lastDate, today) <= NEW_DAYS) flags.add("nieuw")
  const late = !!next && next.date < addDaysIso(today, -LATE_DAYS)
  if (late) { flags.add("actie"); warning = warning || "Meting te laat" }
  return { flags, goal, status: status!, result, last, lastDate, next, late, warning }
}
