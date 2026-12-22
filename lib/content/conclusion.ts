// Conclusie na de eindmeting van een nieuw artikel: wat zeggen de cijfers samen, en wat is de volgende stap?
// Vaste, uitlegbare regels (geen AI). Alleen als de eindmeting binnen is (dag 28, of 56 na verlenging).
import type { ContentIdea, Eval } from "./model"
import { articleDone, CONTENT_GOALS, type ArticleKey, type PlanVerdict } from "./plan"
import { num, pos } from "../format"
import type { Certainty, ResultKey, ResultTone } from "../effects"

export interface Conclusion { day: number; verdict: string; facts: string[]; meaning: string; next: string; tone?: ResultTone; certainty?: Certainty; result?: ResultKey }

const pctNl = (r: number) => `${(Math.round(r * 1000) / 10).toString().replace(".", ",")}%`

type Other = Pick<ContentIdea, "id" | "status" | "evals"> & { advice?: ContentIdea["advice"] }
const median = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 }

// Zonder doel is de vergelijking met jullie eigen artikelen het ijkpunt (vanaf 3 andere gemeten artikelen)
function versusOthers(id: string | undefined, key: ArticleKey, e: Eval, all: Other[]): string | null {
  const others = all.filter(o => o.id !== id && o.status === "gepubliceerd" && o.advice !== "bijwerken" && o.evals?.[key]).map(o => o.evals[key] as Eval)
  if (others.length < 3) return null
  const word = (v: number, m: number) => (v >= m * 1.3 ? "meer" : v <= m * 0.7 ? "minder" : "ongeveer evenveel")
  const mi = median(others.map(o => o.impressions)), mc = median(others.map(o => o.clicks))
  return `Vergeleken met jullie ${others.length} andere artikelen na ${key.slice(1)} dagen: ${word(e.impressions, mi)} vertoningen (${num(e.impressions)} tegen meestal ${num(Math.round(mi))}) en ${word(e.clicks, mc)} klikken (${num(e.clicks)} tegen meestal ${num(Math.round(mc))}).`
}

export function articleConclusion(idea: Pick<ContentIdea, "evals" | "success_plan" | "published_at"> & { id?: string }, pv: PlanVerdict | null, all: Other[] = []): Conclusion | null {
  if (!articleDone(idea as any)) return null
  const ev = idea.evals || {}
  const key: ArticleKey = ev.d56 ? "d56" : "d28"
  const e = ev[key] as Eval | undefined
  if (!e) return null
  const prevKey: ArticleKey = key === "d56" ? "d28" : "d14"
  const p = ev[prevKey] as Eval | undefined
  const prevDay = Number(prevKey.slice(1)), day = Number(key.slice(1))

  // 1. Oordeel
  const goal = idea.success_plan?.goal ? CONTENT_GOALS[idea.success_plan.goal]?.label.toLowerCase() : null
  const verdict = !pv ? "Gevolgd zonder doel of succesgrens: er is geen geslaagd of niet geslaagd, wel een beeld van wat het artikel doet."
    : pv.label === "Geslaagd" || pv.label === "Niet geslaagd" ? `${pv.label} volgens het doel${goal ? ` (${goal})` : ""}.`
    : pv.label === "Meetmethode ontbreekt" ? "Geen oordeel: de meting van het doel (aanvragen) wordt nog gecontroleerd. De cijfers hieronder zijn wel bruikbaar."
    : "Gevolgd zonder succesgrens: er is geen geslaagd of niet geslaagd, wel een beeld van wat het artikel doet."

  // 2. Feiten: Google en de site
  const facts: string[] = []
  const ctr = e.impressions ? e.clicks / e.impressions : 0
  facts.push(`Google: ${num(e.impressions)} vertoningen en ${num(e.clicks)} ${e.clicks === 1 ? "klik" : "klikken"} in ${day} dagen${e.impressions ? ` (doorklik ${pctNl(ctr)})` : ""}${e.position ? `, gemiddeld positie ${pos(e.position)}` : ""}.`)
  const growth = p ? e.impressions - p.impressions : null
  const recentShare = p && e.impressions ? (e.impressions - p.impressions) / e.impressions : 0
  if (p && growth !== null) {
    if (growth > 0 && recentShare >= 0.4) facts.push(`De zichtbaarheid groeit nog: ${num(growth)} van de vertoningen kwamen na dag ${prevDay}.`)
    else if (growth <= Math.max(5, p.impressions * 0.05)) facts.push(`Na dag ${prevDay} kwamen er nauwelijks vertoningen bij (${growth >= 0 ? "+" : ""}${num(growth)}): het artikel wordt weinig meer getoond.`)
    if (p.position && e.position && Math.abs(e.position - p.position) >= 1) facts.push(`De positie ${e.position < p.position ? "verbeterde" : "zakte"} van ${pos(p.position)} naar ${pos(e.position)}.`)
  }
  const vs = versusOthers(idea.id, key, e, all)
  if (vs) facts.push(vs)
  const g = e.ga4
  if (g) {
    const leadsKnown = g.measurement === "ok" && g.requests !== null && g.requests !== undefined
    const parts = [`${num(g.views)} keer bekeken`, `${num(g.landingSessions)} ${g.landingSessions === 1 ? "bezoek" : "bezoeken"} via dit artikel`]
    if (g.ctaClicks !== null && g.ctaClicks !== undefined) parts.push(`${num(g.ctaClicks)} ${g.ctaClicks === 1 ? "klik" : "klikken"} naar de energiescan`)
    if (leadsKnown) parts.push(`${num(g.requests!)} ${g.requests === 1 ? "aanvraag" : "aanvragen"}`)
    facts.push(`Op de site: ${parts.join(", ")}.${leadsKnown ? "" : " Aanvragen worden nog niet betrouwbaar gemeten."}`)
  }

  // 3. Wat betekent dit, en wat nu? Eén hoofdpunt, de sterkste regel wint.
  const leads = g && g.measurement === "ok" ? g.requests || 0 : 0
  const views = g?.views ?? 0
  let meaning: string, next: string, tone: ResultTone = "neutral"
  if (leads > 0) {
    tone = "success"; meaning = "Het artikel levert aanvragen op."
    next = "Houden zoals het is en vaker naar dit artikel linken vanaf verwante pagina's."
  } else if (views >= 50 && g?.ctaClicks === 0) {
    tone = "warning"; meaning = "Het artikel wordt gelezen, maar niemand klikt door naar de energiescan."
    next = "Maak de verwijzing naar de energiescan duidelijker (eerder in de tekst en met een concrete aanleiding)."
  } else if (e.position && e.position <= 10 && e.impressions >= 200 && ctr < 0.01) {
    tone = "warning"; meaning = "Google toont het artikel vaak op pagina 1, maar er wordt weinig op geklikt."
    next = "Maak de title en meta description aantrekkelijker, zodat het zoekresultaat beter aansluit op de vraag."
  } else if (e.position && e.position > 10 && e.position <= 20) {
    tone = "progress"; meaning = "Het artikel staat net buiten pagina 1."
    next = "Aanvullen waar het antwoord nog dun is en interne links toevoegen vanaf verwante pagina's."
  } else if (e.impressions < 100) {
    tone = "warning"; meaning = "Het artikel is nauwelijks zichtbaar in Google."
    next = "Kijk of het onderwerp past bij waar mensen echt op zoeken, of voeg het samen met een bestaande pagina."
  } else if (growth !== null && growth > 0 && recentShare >= 0.4) {
    tone = "progress"; meaning = "Het artikel zit nog in de lift."
    next = "Laten staan en over een maand opnieuw kijken; nu iets veranderen verstoort de groei."
  } else {
    tone = "mixed"; meaning = "Het artikel doet het redelijk, zonder duidelijke uitschieter."
    next = "Geen directe actie nodig; meenemen in de volgende ronde van bijwerken."
  }
  return { day, verdict, facts, meaning, next, tone }
}
