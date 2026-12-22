// Uitkomst van een meting: WAT er gebeurde, los van HOE ZEKER we dat weten.
// Eén set regels voor SEO-metingen en bijgewerkte pagina's (puur, getest, geen AI).
//
// Kleuren lopen als een stoplicht van goed naar slecht: groen = winst, lichtgroen = goed op weg maar nog
// geen winst, geel = geen duidelijk verschil of wisselend, oranje = kan beter, rood = verlies.
// Grijs betekent alleen: nog te weinig data voor een oordeel.
// Alleen winst, verlies en "geen duidelijk effect" tellen mee in de lessen.
import { positionStep } from "./measure"

export type ResultKey = "aanvragen" | "bezoekers" | "hoger" | "zichtbaar" | "gezien" | "publiek" | "verschoven" | "wisselend" | "gelijk" | "slechter" | "geen-data"
export type ResultGroup = "winst" | "op-weg" | "verbeteren" | "midden" | "verlies" | "neutraal"
export type ResultTone = "success" | "progress" | "mixed" | "warning" | "error" | "neutral"
export type Certainty = "hoog" | "redelijk" | "laag"

const TONE: Record<ResultGroup, ResultTone> = { winst: "success", "op-weg": "progress", midden: "mixed", verbeteren: "warning", verlies: "error", neutraal: "neutral" }
const R = (label: string, group: ResultGroup, meaning: string, next: string) => ({ label, group, tone: TONE[group], meaning, next })
export const RESULT: Record<ResultKey, { label: string; group: ResultGroup; tone: ResultTone; meaning: string; next: string }> = {
  aanvragen: R("Levert aanvragen op", "winst", "Via deze pagina komen meer energiescanaanvragen binnen dan vóór de aanpassing.", "Zo laten en dezelfde aanpak op vergelijkbare pagina's proberen."),
  bezoekers: R("Meer bezoekers", "winst", "Er klikken duidelijk meer mensen vanuit Google door naar deze pagina.", "Zo laten en dezelfde aanpak op vergelijkbare pagina's proberen."),
  hoger: R("Hoger in Google", "winst", "De pagina staat hoger op dezelfde zoekopdrachten als vóór de aanpassing. Extra bezoekers volgen vaak pas later.", "Zo laten en afwachten of de klikken volgen."),
  zichtbaar: R("Meer zichtbaar, nog geen extra klikken", "op-weg", "Google toont de pagina veel vaker, maar dat levert nog geen extra bezoekers op. Dat is een goed teken, nog geen resultaat.", "Bekijk op welke nieuwe zoekopdrachten de pagina verschijnt en beantwoord die beter in de tekst."),
  gezien: R("Gezien, niet aangeklikt", "verbeteren", "De pagina staat op pagina 1 en wordt vaak getoond, maar bijna niemand klikt.", "Maak de title en meta description aantrekkelijker, zodat ze beter aansluiten op de zoekvraag."),
  publiek: R("Verkeerd publiek", "verbeteren", "De pagina wordt vaker getoond, maar vooral op zoekopdrachten die niet bij deze pagina passen.", "Richt de tekst en de title scherper op de vraag van woningeigenaren."),
  verschoven: R("Verschoven van een andere pagina", "verbeteren", "Een andere pagina van jullie verloor vertoningen op dezelfde zoekopdrachten. De winst is dus (deels) verplaatst.", "Kies welke pagina de vraag moet beantwoorden: voeg ze samen of maak het verschil duidelijker."),
  wisselend: R("Wisselend beeld", "midden", "Een deel van de cijfers gaat vooruit en een deel achteruit. Daar is nog geen winst of verlies uit af te leiden.", "Kijk welke zoekopdrachten zakten en of dat de zoekopdrachten zijn waarvoor je de pagina wilt laten vinden."),
  gelijk: R("Geen duidelijk effect", "midden", "Er is geen verschil dat groot genoeg is om als effect te tellen.", "Niet terugdraaien, maar besteed de tijd aan andere kansen of probeer een grotere aanpassing."),
  slechter: R("Verslechterd", "verlies", "De pagina krijgt minder klikken of staat lager op dezelfde zoekopdrachten dan vóór de aanpassing.", "Zoek uit wat er veranderde en overweeg de aanpassing (deels) terug te draaien."),
  "geen-data": R("Te weinig data", "neutraal", "Er zijn te weinig vertoningen om iets te concluderen. Dat betekent niet dat de aanpassing niet werkte.", "Verder meten."),
}
// Kleine beginletter midden in een zin; "Google" houdt zijn hoofdletter
export const inSentence = (label: string) => label[0].toLowerCase() + label.slice(1)
export const GROUP_LABEL: Record<ResultGroup, string> = { winst: "winst", "op-weg": "goed op weg", midden: "geen duidelijk verschil", verbeteren: "kan beter", verlies: "verlies", neutraal: "nog geen oordeel" }
export const CERTAINTY_LABEL: Record<Certainty, string> = { hoog: "zekerheid hoog", redelijk: "zekerheid redelijk", laag: "zekerheid laag" }

// Vergelijking op precies dezelfde zoekopdrachten, vóór en na. Gewogen met vaste gewichten (de vertoningen
// vóór de aanpassing), zodat nieuwe zoekopdrachten het gemiddelde niet kunnen verschuiven.
export interface SameQueries { n: number; better: number; worse: number; before: number; after: number; impBefore: number; impAfter: number; lostShare: number }
export interface QueryNum { query: string; impressions: number; clicks: number; position: number | null }
export interface Control { ratio: number; pages: number; scope: string }
export interface Shift { page: string; before: number; after: number }
export interface OffTopic { share: number; impressions: number; examples: string[] }
export interface EffectDetail { same: SameQueries | null; control: Control | null; shifted: Shift | null; offTopic: OffTopic | null }

export const POSITION_MIN = 20          // echt getelde vertoningen, vóór én erna, om de positie te laten meetellen (niet omgerekend)
export const QUERY_COUNT_MIN = 5              // vertoningen vóór én erna om een zoekopdracht als beter of slechter te tellen
const r1 = (n: number) => Math.round(n * 10) / 10

export function sameQueries(before: QueryNum[], after: QueryNum[]): SameQueries | null {
  const b = new Map(before.filter(q => q.impressions > 0 && q.position !== null).map(q => [q.query, q]))
  const a = new Map(after.filter(q => q.impressions > 0 && q.position !== null).map(q => [q.query, q]))
  if (!b.size) return null
  let n = 0, better = 0, worse = 0, wsum = 0, pb = 0, pa = 0, impBefore = 0, impAfter = 0, top = 0, lost = 0
  for (const [k, q] of b) {
    const x = a.get(k)
    // Verdwenen telt alleen voor zoekopdrachten waarop de pagina er echt stond (top 20)
    if (q.position! <= 20) { top += q.impressions; if (!x) lost += q.impressions }
    if (!x) continue
    n++; wsum += q.impressions; pb += q.position! * q.impressions; pa += x.position! * q.impressions
    impBefore += q.impressions; impAfter += x.impressions
    if (q.impressions < QUERY_COUNT_MIN || x.impressions < QUERY_COUNT_MIN) continue   // 1 of 2 vertoningen zegt niets
    const step = Math.max(1, q.position! * 0.1)
    if (x.position! <= q.position! - step) better++
    else if (x.position! >= q.position! + step) worse++
  }
  return { n, better, worse, before: wsum ? r1(pb / wsum) : 0, after: wsum ? r1(pa / wsum) : 0, impBefore, impAfter, lostShare: top >= POSITION_MIN ? Math.round((lost / top) * 100) / 100 : 0 }
}

export type Verdict = "beter" | "slechter" | "gelijk" | null
export function sameVerdict(s: SameQueries | null | undefined): Verdict {
  if (!s) return null
  if (s.lostShare >= 0.5) return "slechter"
  if (!s.n || s.impBefore < POSITION_MIN || s.impAfter < POSITION_MIN) return null
  const step = positionStep(s.before)
  return s.after <= s.before - step ? "beter" : s.after >= s.before + step ? "slechter" : "gelijk"
}

// Zoekopdrachten waarop de pagina pas ná de aanpassing verschijnt en die niets met de pagina te maken hebben
export function offTopicOf(before: QueryNum[], after: QueryNum[], context: string, isTopic: (q: string) => boolean, scale = 1): OffTopic | null {
  const had = new Set(before.map(q => q.query))
  const stems = (t: string) => t.toLowerCase().split(/[^a-zà-ÿ0-9]+/).filter(w => w.length >= 5).map(w => w.slice(0, 6))
  const own = new Set([...stems(context), ...before.flatMap(q => stems(q.query))])
  const fresh = after.filter(q => !had.has(q.query) && q.impressions > 0)
  const total = fresh.reduce((s, q) => s + q.impressions, 0)
  if (!total) return null
  const off = fresh.filter(q => !isTopic(q.query) && !stems(q.query).some(w => own.has(w))).sort((a, b) => b.impressions - a.impressions)
  const imp = off.reduce((s, q) => s + q.impressions, 0)
  return { share: Math.round((imp / total) * 100) / 100, impressions: Math.round(imp * scale), examples: off.slice(0, 3).map(q => q.query) }
}

export interface EffectFacts {
  enough: boolean
  // Omgerekend naar 28 dagen; "erna" gecorrigeerd voor hoe niet-aangepaste pagina's het deden
  impBefore: number; impAfter: number; clicksBefore: number; clicksAfter: number
  rawImpAfter: number; rawClicksAfter: number            // per 28 dagen, zonder correctie
  countedClicks: number                                  // echt getelde klikken vóór + erna
  pagePosition: number | null                            // gemiddelde positie van de pagina erna
  same: SameQueries | null
  focus?: { label: string; before: number | null; after: number | null; impBefore: number | null; impAfter: number | null; single: boolean } | null
  ctr?: { before: number; after: number } | null         // alleen als doorklik het doel van de aanpassing was
  leads?: { before: number; after: number } | null       // getelde aanvragen
  control: Control | null
  corrected: boolean                                     // gecorrigeerd voor groei buiten de aanpassing om
  shifted?: Shift | null
  offTopic?: OffTopic | null
  base: Certainty                                        // zekerheid op basis van de hoeveelheid data
  baseReasons: string[]
  provisional: boolean
}
export interface EffectResult { key: ResultKey; certainty: Certainty; reasons: string[]; certaintyReasons: string[] }

// Positieverschil dat wel opvalt in de tabel maar op te weinig vertoningen rust
export const positionNote = (r: EffectResult) => { const x = r.reasons.find(t => t.includes("maar telt niet mee: minder dan")); return x ? ` ${x}` : "" }

const nl = (n: number, d = 0) => n.toLocaleString("nl-NL", { minimumFractionDigits: d, maximumFractionDigits: d })
const ORDER: Certainty[] = ["laag", "redelijk", "hoog"]

export function classify(f: EffectFacts): EffectResult {
  if (!f.enough) return { key: "geen-data", certainty: "laag", reasons: ["Te weinig vertoningen voor een betrouwbare uitkomst."], certaintyReasons: f.baseReasons }
  const reasons: string[] = []
  // ── Klikken: minstens 20% en 5 per 28 dagen verschil, zowel gecorrigeerd als in de juiste richting ──
  const cd = f.clicksAfter - f.clicksBefore
  const clicksUp = cd >= 5 && f.clicksAfter >= f.clicksBefore * 1.2
  const clicksDown = cd <= -5 && f.clicksAfter <= f.clicksBefore * 0.8 && f.rawClicksAfter < f.clicksBefore
  reasons.push(`Klikken: ${nl(f.clicksBefore, f.clicksBefore % 1 ? 1 : 0)} → ${nl(f.clicksAfter, f.clicksAfter % 1 ? 1 : 0)} per 28 dagen${clicksUp ? " (duidelijk meer)" : clicksDown ? " (duidelijk minder)" : " (geen duidelijk verschil)"}.`)
  // ── Zichtbaarheid: minstens 50% en 100 vertoningen meer ──
  const surge = f.impAfter >= Math.max(f.impBefore * 1.5, f.impBefore + 100)
  reasons.push(`Vertoningen: ${nl(f.impBefore)} → ${nl(f.impAfter)} per 28 dagen${surge ? " (veel meer)" : ""}.`)
  // ── Positie: alleen op dezelfde zoekopdrachten; een gemiddelde kan verschuiven door nieuwe zoekopdrachten ──
  const sv = sameVerdict(f.same)
  if (f.same && f.same.lostShare >= 0.5) reasons.push("De pagina is verdwenen bij de meeste zoekopdrachten waarop hij eerst in de top 20 stond.")
  else if (sv) reasons.push(`Op dezelfde ${f.same!.n} zoekopdrachten: positie ${nl(f.same!.before, 1)} → ${nl(f.same!.after, 1)} (${f.same!.better} beter, ${f.same!.worse} slechter).`)
  else if (f.same) reasons.push(`De positie telt niet mee: te weinig vertoningen op dezelfde zoekopdrachten (minimaal ${POSITION_MIN} vóór en erna).`)
  let fv: Verdict = null
  const fo = f.focus
  if (fo && fo.before !== null && fo.after !== null && (fo.impBefore === null || fo.impBefore >= POSITION_MIN) && (fo.impAfter === null || fo.impAfter >= POSITION_MIN)) {
    const step = positionStep(fo.before)
    fv = fo.after <= fo.before - step ? "beter" : fo.after >= fo.before + step ? "slechter" : "gelijk"
    // Een gemiddelde over meer zoekopdrachten dat zakt terwijl de vertoningen sterk stijgen, zegt niets
    if (!fo.single && fv === "slechter" && surge) {
      fv = null
      reasons.push(`${fo.label} zakte van ${nl(fo.before, 1)} naar ${nl(fo.after, 1)}, maar dat kan komen door nieuwe zoekopdrachten die lager binnenkomen. Daarom telt dit niet mee.`)
    } else reasons.push(`${fo.label}: ${nl(fo.before, 1)} → ${nl(fo.after, 1)}.`)
  } else if (fo && fo.before !== null && fo.after !== null && Math.abs(fo.after - fo.before) >= positionStep(fo.before))
    reasons.push(`${fo.label} ging van ${nl(fo.before, 1)} naar ${nl(fo.after, 1)}, maar telt niet mee: minder dan ${POSITION_MIN} vertoningen vóór of erna.`)
  const conflict = !!sv && !!fv && ((sv === "beter" && fv === "slechter") || (sv === "slechter" && fv === "beter"))
  // Een gemiddelde is alleen een noodgreep als de vergelijking per zoekopdracht ontbreekt
  const pv: Verdict = conflict ? "gelijk" : fo && !fo.single && sv ? sv : sv === "beter" || sv === "slechter" ? sv : fv ?? sv
  if (conflict) reasons.push("Wisselend beeld: het hoofdzoekwoord en de andere zoekopdrachten gaan verschillende kanten op.")

  const c = f.ctr
  const ctrUp = !!c && c.after >= Math.max(c.before * 1.2, c.before + 0.002), ctrDown = !!c && c.after <= c.before * 0.8 && c.before - c.after >= 0.002
  if (c) reasons.push(`Doorklik: ${nl(c.before * 100, 1)}% → ${nl(c.after * 100, 1)}%${ctrUp ? " (beter)" : ctrDown ? " (slechter)" : ""}.`)
  const leadsUp = !!f.leads && f.leads.after - f.leads.before >= 2 && f.leads.after >= f.leads.before * 1.5
  if (leadsUp) reasons.unshift(`Aanvragen via deze pagina: ${f.leads!.before} → ${f.leads!.after}.`)
  const rawCtr = f.rawImpAfter ? f.rawClicksAfter / f.rawImpAfter : 0

  // Lager op (een deel van) de zoekopdrachten, maar niet over de hele linie: geen verlies zolang de pagina
  // veel vaker getoond wordt of minstens zoveel zoekopdrachten beter gaan. Verdwenen zoekopdrachten wel.
  const gone = !!f.same && f.same.lostShare >= 0.5
  const partly = pv === "slechter" && !gone && (surge || (!!f.same && f.same.better > 0 && f.same.better >= f.same.worse))
  const lower = () => reasons.unshift(surge ? "De pagina wordt veel vaker getoond, maar staat lager op zoekopdrachten waarop hij al stond." : "De positie zakte op een deel van de zoekopdrachten, maar steeg op minstens zoveel andere.")

  let key: ResultKey
  if (leadsUp) key = "aanvragen"
  else if (f.shifted && !clicksDown && pv !== "slechter") {
    key = "verschoven"
    reasons.unshift(`${f.shifted.page} zakte op dezelfde zoekopdrachten van ${nl(f.shifted.before)} naar ${nl(f.shifted.after)} vertoningen per 28 dagen.`)
  }
  else if (clicksUp) key = "bezoekers"
  else if (clicksDown) key = "slechter"
  else if (partly) { key = "wisselend"; lower() }
  else if (pv === "slechter") key = "slechter"
  else if (ctrUp && cd >= 3) key = "bezoekers"
  else if (ctrDown && !surge && cd <= -3) key = "slechter"
  else if (pv === "beter") key = "hoger"
  else if (surge && f.offTopic && f.offTopic.share >= 0.6 && f.offTopic.impressions >= 50) {
    key = "publiek"
    reasons.unshift(`${Math.round(f.offTopic.share * 100)}% van de nieuwe vertoningen past niet bij deze pagina, bijvoorbeeld ${f.offTopic.examples.map(q => `"${q}"`).join(", ")}.`)
  }
  else if (f.pagePosition !== null && f.pagePosition <= 10 && f.rawImpAfter >= 200 && rawCtr < 0.01) {
    key = "gezien"
    reasons.unshift(`Gemiddelde positie ${nl(f.pagePosition, 1)}, maar slechts ${nl(rawCtr * 100, 1)}% klikt door.`)
  }
  else if (conflict) key = "wisselend"
  else if (surge) key = "zichtbaar"
  else key = "gelijk"
  if (f.control) reasons.push(`Vergeleken met ${f.control.pages} niet-aangepaste pagina's${f.control.scope === "/" ? "" : ` onder ${f.control.scope}`}: die gingen in dezelfde periode ${f.control.ratio >= 1 ? "+" : ""}${Math.round((f.control.ratio - 1) * 100)}% in vertoningen. Daarvoor is gecorrigeerd.`)

  // ── Zekerheid ──
  const cr = [...f.baseReasons]
  let level = ORDER.indexOf(f.base)
  const cap = (max: Certainty, why: string) => { if (level > ORDER.indexOf(max)) level = ORDER.indexOf(max); cr.push(why) }
  if (!f.control) {
    if (!f.corrected && (key === "zichtbaar" || key === "bezoekers" || key === "publiek" || (key === "wisselend" && surge))) cap("laag", "nog niet vergeleken met niet-aangepaste pagina's")
    else cap("redelijk", "nog niet vergeleken met niet-aangepaste pagina's")
  } else cr.push(`vergeleken met ${f.control.pages} niet-aangepaste pagina's`)
  if ((key === "bezoekers" || (key === "slechter" && clicksDown)) && f.countedClicks < 20) cap(f.countedClicks < 12 ? "laag" : "redelijk", `weinig klikken om op te bouwen (${f.countedClicks} geteld)`)
  if ((key === "hoger" || key === "slechter") && pv && !sv && fo && !fo.single) cap("laag", "nog niet per zoekopdracht vergeleken")
  if (key === "aanvragen" && (f.leads!.after + f.leads!.before) < 8) cap("redelijk", "aanvragen zijn per pagina schaars")
  if (f.provisional) cap("redelijk", "voorlopig: de eindmeting volgt nog")
  return { key, certainty: ORDER[level], reasons, certaintyReasons: cr }
}

// Telt deze uitkomst mee in de lessen? Alleen met redelijke of hoge zekerheid, en alleen als de uitkomst
// iets zegt over of de aanpak werkt. Lichtgroen, oranje en een wisselend beeld niet.
export function learnOutcome(r: Pick<EffectResult, "key" | "certainty"> | null | undefined): "succesvol" | "niet_succesvol" | "onduidelijk" | null {
  if (!r || r.certainty === "laag") return null
  const g = RESULT[r.key].group
  return g === "winst" ? "succesvol" : g === "verlies" ? "niet_succesvol" : r.key === "gelijk" ? "onduidelijk" : null
}
export const effectOf = (k: ResultKey) => (k === "geen-data" ? "onvoldoende" : RESULT[k].group === "winst" ? "positief" : RESULT[k].group === "verlies" ? "negatief" : "neutraal") as "positief" | "negatief" | "neutraal" | "onvoldoende"

// Meer meetpunten (familie): de uitkomst die bij meer dan de helft voorkomt, anders geen duidelijk effect
export function summarizeResults(list: EffectResult[]): { key: ResultKey; certainty: Certainty; text: string; mixed: boolean } {
  const counts = new Map<ResultKey, number>()
  for (const r of list) counts.set(r.key, (counts.get(r.key) || 0) + 1)
  const sorted = [...counts].sort((a, b) => b[1] - a[1])
  const text = sorted.map(([k, n]) => `${n}× ${RESULT[k].label.toLowerCase()}`).join(", ")
  const withData = list.filter(r => r.key !== "geen-data")
  if (!withData.length) return { key: "geen-data", certainty: "laag", text, mixed: false }
  const top = sorted.find(([k]) => k !== "geen-data")!
  const key: ResultKey = top[1] > withData.length / 2 ? top[0] : "gelijk"
  const levels = withData.filter(r => key === "gelijk" || r.key === key).map(r => ORDER.indexOf(r.certainty)).sort((a, b) => a - b)
  return { key, certainty: ORDER[levels[Math.floor((levels.length - 1) / 2)]], text, mixed: key !== top[0] }
}
