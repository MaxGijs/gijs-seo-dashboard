// Een bijgewerkte bestaande pagina meten we als experiment, niet als nieuw artikel:
// dezelfde pagina vóór en na de aanpassing, op de zoekwoorden waar de kans over ging,
// gecorrigeerd voor groei of krimp van de hele site (seizoen, nieuwe provincies).
// Meetmomenten 7 (signalering), 14 (eerste beoordeling) en 28 dagen (eindoordeel), zoals bij de
// SEO-experimenten; 56 dagen alleen als er na 28 dagen te weinig data is.
// Pure functies: gebruikt door de nachtelijke meting (server), het contentpaneel en de lessen.

import { classify, effectOf, learnOutcome, POSITION_MIN, inSentence, RESULT, type Certainty, type EffectDetail, type EffectResult } from "@/lib/effects"
import type { Ga4Eval } from "./model"
import type { RouteTry } from "@/lib/routes"

export const UPDATE_MILESTONES = [7, 14, 28, 56] as const
export type UpdateMilestone = (typeof UPDATE_MILESTONES)[number]
export const BASELINE_DAYS = 28
// Minder vertoningen dan dit (per 28 dagen, vóór én na) is te weinig om iets te concluderen
export const UPDATE_MIN_IMPRESSIONS = 100

export interface SearchTotals { impressions: number; clicks: number; position: number | null }
export interface UpdateSnapshot {
  window: { start: string; end: string; days: number }
  page: SearchTotals                  // de hele pagina in Google
  queries: SearchTotals               // alleen de zoekwoorden van de kans, op deze pagina
  siteImpressionsPerDay: number | null
  ga4?: Ga4Eval | null
  ga4Error?: string
}
export interface UpdatePoint extends UpdateSnapshot { days: UpdateMilestone; measured_at: string; growth: number | null; confounders: string[]
  detail?: EffectDetail | null        // per zoekopdracht vergeleken, plus niet-aangepaste pagina's (vanaf dag 14)
}
export type UpdateOutcome = "succesvol" | "niet_succesvol" | "onduidelijk"
export interface UpdateMeasure {
  page: string
  queries: string[]
  changed_at: string                  // dag dat de bijgewerkte pagina live ging
  baseline: UpdateSnapshot | null
  points: Partial<Record<`d${UpdateMilestone}`, UpdatePoint>>
  outcome: UpdateOutcome | null
  evidence?: "telt mee" | "telt niet mee" | "te weinig data"
  measured_at?: string                // laatste meting (voor het weekrapport)
}

export const addDays = (iso: string, n: number) => {
  const d = new Date(iso.slice(0, 10) + "T00:00:00Z")
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// Nulmeting: de 28 dagen vóór de aanpassing (niet de dag zelf)
export function baselineWindow(changedAt: string) {
  return { start: addDays(changedAt, -BASELINE_DAYS), end: addDays(changedAt, -1), days: BASELINE_DAYS }
}
// Meting na N dagen: de laatste (hooguit) 28 dagen tot en met dag N na de aanpassing
// Dag 7 is de signalering: gemeten op dag 7 zelf, dus met de dagen 1 t/m 6 na de aanpassing (voorlopige cijfers).
export function pointWindow(changedAt: string, days: UpdateMilestone) {
  if (days === 7) return { start: addDays(changedAt, 1), end: addDays(changedAt, 6), days: 6 }
  const len = Math.min(days, BASELINE_DAYS)
  return { start: addDays(changedAt, days - len + 1), end: addDays(changedAt, days), days: len }
}

// Kerncijfers van een meting, omgerekend naar 28 dagen en gecorrigeerd voor de hele site
export function compare(base: UpdateSnapshot, p: UpdatePoint) {
  const scale = BASELINE_DAYS / p.window.days
  // Correctie: hoe deden niet-aangepaste pagina's het? Anders de groei van de hele site (grover: daar zitten ook nieuwe pagina's in)
  const ratio = p.detail?.control?.ratio ?? p.growth
  const g = ratio && ratio > 0 ? ratio : 1
  const clicksAfter = (p.page.clicks * scale) / g
  const impAfter = (p.page.impressions * scale) / g
  const qImpAfter = (p.queries.impressions * scale) / g
  return {
    clicksBefore: base.page.clicks, clicksAfter: Math.round(clicksAfter * 10) / 10,
    impBefore: base.page.impressions, impAfter: Math.round(impAfter),
    qImpBefore: base.queries.impressions, qImpAfter: Math.round(qImpAfter),
    // Zonder correctie voor de hele site: voor "genoeg data" tellen de echte vertoningen
    qImpAfterRaw: Math.round(p.queries.impressions * scale),
    // Stond de pagina vóór de aanpassing niet in Google voor deze zoekwoorden, dan geldt positie 100 als start
    qPosBefore: base.queries.impressions > 0 ? base.queries.position : 100,
    qPosAfter: p.queries.impressions > 0 ? p.queries.position : 100,
    growth: ratio,
    impAfterRaw: Math.round(p.page.impressions * scale), clicksAfterRaw: Math.round(p.page.clicks * scale * 10) / 10,
    enough: base.page.impressions >= UPDATE_MIN_IMPRESSIONS || p.page.impressions * scale >= UPDATE_MIN_IMPRESSIONS,
  }
}

// Uitkomst volgens de gedeelde regels (lib/effects.ts): wat er gebeurde en hoe zeker dat is. Na 7 en 14
// dagen voorlopig; na 28 dagen definitief, of na 56 dagen als er na 28 dagen te weinig data was.
export interface UpdateJudgement { outcome: UpdateOutcome | null; result: EffectResult | null; final: boolean; at: UpdateMilestone | null; reasons: string[] }
export function judgeUpdate(m: Pick<UpdateMeasure, "baseline" | "points" | "queries">): UpdateJudgement {
  const at = ([56, 28, 14, 7] as const).find(d => m.points[`d${d}`])
  if (!m.baseline || !at) return { outcome: null, result: null, final: false, at: null, reasons: [] }
  const p = m.points[`d${at}`]!, c = compare(m.baseline, p)
  const final = at === 56 || (at === 28 && c.enough)
  const least = Math.min(c.impBefore, c.impAfterRaw)
  const base: Certainty = at === 7 ? "laag" : least >= 300 ? "hoog" : least >= 100 ? "redelijk" : "laag"
  const baseReasons = [`${c.impBefore} vertoningen vóór en ${c.impAfterRaw} erna, per 28 dagen`]
  const lead = (g: Ga4Eval | null | undefined) => (g && g.measurement === "ok" && g.requests !== null && g.requests !== undefined ? g.requests : null)
  const lb = lead(m.baseline.ga4), la = lead(p.ga4)
  const result = classify({
    enough: c.enough, impBefore: c.impBefore, impAfter: c.impAfter, clicksBefore: c.clicksBefore, clicksAfter: c.clicksAfter,
    rawImpAfter: c.impAfterRaw, rawClicksAfter: c.clicksAfterRaw, countedClicks: m.baseline.page.clicks + p.page.clicks,
    pagePosition: p.page.position, same: p.detail?.same ?? null,
    focus: m.queries.length && c.qImpBefore > 0 ? { label: "Gemiddelde positie op de zoekwoorden van deze kans", before: m.baseline.queries.position, after: p.queries.position, impBefore: m.baseline.queries.impressions, impAfter: p.queries.impressions, single: false } : null,
    leads: lb !== null && la !== null ? { before: lb, after: la } : null,
    control: p.detail?.control ?? null, corrected: !!p.growth, shifted: p.detail?.shifted ?? null, offTopic: p.detail?.offTopic ?? null,
    base, baseReasons, provisional: !final,
  })
  // Een campagne in de meetperiode verklaart extra bezoek; nieuwe provincies vangt de vergelijking met andere pagina's op
  const other = p.confounders.filter(x => !(p.detail?.control && x.startsWith("Provincie")))
  if (other.length) { if (result.certainty === "hoog") result.certainty = "redelijk"; result.certaintyReasons.push(`mogelijk ook van invloed: ${other.join("; ")}`) }
  const e = effectOf(result.key)
  return { outcome: e === "positief" ? "succesvol" : e === "negatief" ? "niet_succesvol" : "onduidelijk", result, final, at, reasons: result.reasons }
}
export const updateEvidence = (j: UpdateJudgement): UpdateMeasure["evidence"] => (j.result?.key === "geen-data" ? "te weinig data" : learnOutcome(j.result) ? "telt mee" : "telt niet mee")
export const updateLabel = (j: UpdateJudgement) => (j.result ? `${j.final ? "" : "Voorlopig: "}${j.final ? RESULT[j.result.key].label : inSentence(RESULT[j.result.key].label)}` : null)

export const UPDATE_RULE = `Winst is meer aanvragen, duidelijk meer klikken (minstens 20% en 5 per 28 dagen) of een betere positie op dezelfde zoekopdrachten (minstens 2 posities én 15%, bij minimaal ${POSITION_MIN} vertoningen vóór en erna). Alleen meer vertoningen is nog geen winst. Klikken en vertoningen zijn gecorrigeerd voor hoe niet-aangepaste pagina's het in dezelfde periode deden, of voor de hele site zolang die vergelijking er nog niet is.`

export const OUTCOME_META: Record<UpdateOutcome, { label: string; tone: "success" | "error" | "neutral" }> = {
  succesvol: { label: "Geslaagd", tone: "success" },
  niet_succesvol: { label: "Niet geslaagd", tone: "error" },
  onduidelijk: { label: "Geen duidelijk effect", tone: "neutral" },
}

// Volgende meetmoment (voor de kaart op het bord)
// Verlengd tot 56 dagen: na 28 dagen te weinig data
export function updateNeeds56(m: Pick<UpdateMeasure, "points" | "baseline">) {
  const p = m.points.d28
  return !!p && !!m.baseline && !compare(m.baseline, p).enough
}
export function nextMilestone(m: Pick<UpdateMeasure, "points"> & { baseline?: UpdateMeasure["baseline"] }, changedAt: string) {
  if (m.points.d28 && !updateNeeds56({ points: m.points, baseline: m.baseline ?? null })) return null
  // Eerstvolgende meetpunt ná de laatste meting (een gemist tussenpunt wordt niet alsnog verwacht)
  const last = Math.max(0, ...UPDATE_MILESTONES.filter(x => m.points[`d${x}`]))
  const d = UPDATE_MILESTONES.find(x => x > last && !m.points[`d${x}`])
  return d ? { days: d, date: updateMeasureDate(changedAt, d) } : null
}
// Wanneer de meting echt gebeurt: dag 7 op dag 7 (voorlopige cijfers), daarna zodra de definitieve cijfers binnen zijn
export const updateMeasureDate = (changedAt: string, days: number) => addDays(changedAt, days === 7 ? 7 : days + 3)

export const isPageUpdate = (i: { advice?: string | null }) => i.advice === "bijwerken"

// De zoekwoorden waarop we meten: die van de kans, meest gezocht eerst (hooguit 10)
export function updateQueries(keywords: { query: string; impressions: number; relevance?: string }[] | null | undefined) {
  // Alleen direct relevante zoekwoorden (indirecte zijn context en zeggen niets over het effect)
  return [...(keywords || [])].filter(k => !k.relevance || k.relevance === "direct").sort((a, b) => (b.impressions || 0) - (a.impressions || 0)).slice(0, 10).map(k => k.query.toLowerCase().trim()).filter(Boolean)
}

// Voor het route-geheugen per pagina (lib/routes.ts): een bijgewerkte pagina is een poging met de route "inhoud"
export function updateTry(i: { id: string; title: string; advice?: string | null; status: string; published_at?: string | null; evals?: { update?: UpdateMeasure | null } | null }): RouteTry | null {
  const u = i.evals?.update
  if (!isPageUpdate(i) || i.status !== "gepubliceerd" || !u) return null
  const j = judgeUpdate(u)
  const last = u.points.d56 || u.points.d28 || u.points.d14 || u.points.d7
  return {
    key: `content:${i.id}`, route: "inhoud", page: u.page, query: u.queries[0] || null, date: u.changed_at, outcome: u.outcome,
    summary: last && j.reasons.length ? `${updateLabel(j)}. ${j.reasons[0]}` : null,
    confounders: last?.confounders || [],
    description: `Pagina bijgewerkt via contentkans "${i.title}"`,
  }
}
