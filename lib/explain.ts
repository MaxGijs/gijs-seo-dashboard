// Uitleg bij een meting in gewone taal: waarom deze uitkomst, wat er precies gemeten is, wat er nog volgt
// en hoe zeker het is. Puur en getest; verandert niets aan de uitkomst zelf (die komt uit lib/effects.ts).
// Alle aantallen zijn de echt getelde aantallen uit de meetperiode, dezelfde als in de tabel.
import { positionStep } from "./measure"
import { POSITION_MIN, QUERY_COUNT_MIN, RESULT, type EffectResult } from "./effects"
import { addDaysIso, CRAWL_DAY, EXTENDED_DAY, FINAL_DAY, measureDate, minFor, windowsFor, type Crawl, type QueryPoint, type Report, type Scoped } from "./measureLogic"

const MONTHS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"]
const ds = (d: string) => { const x = new Date(`${d.slice(0, 10)}T12:00:00Z`); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}` }
const nl = (n: number, d = 0) => n.toLocaleString("nl-NL", { maximumFractionDigits: d })
const pl = (n: number) => nl(n, 1)
// "van plek 17 naar 29"; alleen met decimalen als het verschil anders niet te zien is
const fromTo = (b: number, a: number) => (Math.round(b) !== Math.round(a) ? `van plek ${nl(Math.round(b))} naar ${nl(Math.round(a))}` : `van plek ${pl(b)} naar ${pl(a)}`)

export type QueryState = "hoger" | "lager" | "gelijk" | "te-weinig" | "verdwenen" | "nieuw" | "geen"
export const QUERY_TEXT: Record<QueryState, string> = {
  hoger: "Hoger", lager: "Lager", gelijk: "Ongeveer gelijk", "te-weinig": "Te weinig vertoningen", verdwenen: "Niet meer getoond", nieuw: "Nieuw zichtbaar", geen: "Nog nooit getoond",
}
// Het hoofdzoekwoord beslist mee en heeft daarom meer vertoningen en een groter verschil nodig
export function queryState(q: QueryPoint, main = false): QueryState {
  const b = q.before, a = q.after, min = main ? POSITION_MIN : QUERY_COUNT_MIN
  if (!b.impressions && !a.impressions) return "geen"
  if (!a.impressions) return b.impressions >= min ? "verdwenen" : "te-weinig"
  if (!b.impressions) return a.impressions >= min ? "nieuw" : "te-weinig"
  if (b.impressions < min || a.impressions < min || b.position === null || a.position === null) return "te-weinig"
  const step = main ? positionStep(b.position) : Math.max(1, b.position * 0.1)
  return a.position <= b.position - step ? "hoger" : a.position >= b.position + step ? "lager" : "gelijk"
}
export const isMain = (s: Pick<Scoped, "main"> | null | undefined, query: string) => s?.main?.label === `Positie op "${query}"`

export interface Fact { label: string; text: string }
export interface CertaintyParts { plus: string[]; minus: string[] }
export interface Explanation { intro: string; up: string[]; down: string[]; flat: string[]; so: string; measured: Fact[]; next: string[]; certainty: CertaintyParts }

type ExpLike = { changed_at: string; outcome?: string | null; result_7d?: any; result_14d?: any; result_28d?: any; result_56d?: any }

// Waarom deze cijfers samen tot deze uitkomst leiden
function because(r: Report): string {
  const res = r.result as EffectResult, first = res.reasons[0] || ""
  switch (res.key) {
    case "aanvragen": return "Aanvragen tellen het zwaarst. Die namen duidelijk toe, dus dit is winst."
    case "bezoekers": return "Klikken wegen zwaarder dan positie en vertoningen. Die namen duidelijk toe, dus dit is winst."
    case "hoger": return "De positie verbeterde meer dan normaal schommelt (minstens 2 plaatsen en 15%). Daarom is dit winst, ook als er nog geen extra klikken zijn."
    case "zichtbaar": return "Google toont de pagina minstens anderhalf keer zo vaak, maar er kwamen niet duidelijk meer klikken. Daarom is dit een goed teken en nog geen winst."
    case "gezien": case "publiek": case "verschoven": return `${first} ${RESULT[res.key].next}`
    case "wisselend": return "Er is vooruitgang en achteruitgang tegelijk. Daarom noemen we dit geen succes, maar ook geen mislukking."
    case "slechter": return "De achteruitgang is groter dan normaal schommelt, en er staat geen sterke groei tegenover. Daarom telt dit als verlies."
    case "geen-data": return r.status === "wacht" ? "Google heeft de nieuwe versie nog niet bekeken. Zolang dat zo is, zeggen de cijfers niets over je aanpassing." : `Er zijn minstens ${minFor(r.day)} vertoningen nodig vóór én na de aanpassing. Die zijn er nog niet, dus een oordeel zou toeval zijn.`
    default: return "Geen van de verschillen is groot genoeg. We tellen iets pas als effect bij minstens 20% en 5 klikken per 28 dagen, 2 plaatsen en 15% positie, of 50% en 100 vertoningen per 28 dagen."
  }
}

function crawlText(e: ExpLike, r: Report): { text: string; late: boolean; pending: boolean } | null {
  const now = (e[`result_${r.day}d` as "result_14d"]?.crawl || null) as Crawl | null, early = (e.result_7d?.crawl || null) as Crawl | null
  if (!now || now.state === "onbekend" || !now.total) return now ? { text: "Onbekend: Google geeft voor deze pagina geen datum door.", late: false, pending: false } : null
  const one = now.total === 1
  if (now.crawled < now.total) return { text: one ? "Nog niet: Google heeft de nieuwe versie nog niet bekeken." : `Google heeft ${now.crawled} van de ${now.total} pagina's opnieuw bekeken.`, late: now.state !== "verwerkt", pending: now.state !== "verwerkt" }
  const last = now.pages.map(p => p.lastCrawl).filter((x): x is string => !!x).sort().at(-1)
  const lateSeen = !!early && early.state === "niet-verwerkt" && !!last && last.slice(0, 10) > addDaysIso(e.changed_at, CRAWL_DAY)
  const subj = one ? "de nieuwe versie" : `de nieuwe versie van alle ${now.total} pagina's`
  return lateSeen
    ? { text: `Ja, maar laat: na 7 dagen had Google ${subj} nog niet bekeken, bij deze meting wel. Een deel van de meetperiode gaat dus nog over de oude versie.`, late: true, pending: false }
    : { text: `Ja, Google heeft ${subj} bekeken${last ? ` (laatst op ${ds(last)})` : ""}.`, late: false, pending: false }
}

// Losse redenen uit de meting omzetten naar wat het oordeel zekerder of juist minder zeker maakt
export function splitCertainty(reasons: string[], extra: Partial<CertaintyParts> = {}): CertaintyParts {
  const plus: string[] = [...(extra.plus || [])], minus: string[] = [...(extra.minus || [])]
  for (const t of reasons) {
    let m: RegExpMatchArray | null
    if ((m = t.match(/^ruim voldoende vertoningen \((.+)\)$/))) plus.push(`Er zijn ruim genoeg vertoningen (${m[1]}).`)
    else if ((m = t.match(/^net voldoende vertoningen \((.+)\)$/))) minus.push(`Er zijn maar net genoeg vertoningen (${m[1]}). Kleine verschuivingen tellen dan zwaar.`)
    else if (t === "te weinig vertoningen") minus.push("Er zijn te weinig vertoningen.")
    else if ((m = t.match(/^([\d.]+) vertoningen vóór en ([\d.]+) erna, per 28 dagen$/))) {
      const low = Math.min(...[m[1], m[2]].map(x => Number(x.replace(/\./g, "")))), f = (x: string) => nl(Number(x.replace(/\./g, "")))
      ;(low >= 300 ? plus : minus).push(low >= 300 ? `Er zijn ruim genoeg vertoningen (${f(m[1])} vóór, ${f(m[2])} erna, per 28 dagen).` : `Er zijn weinig vertoningen (${f(m[1])} vóór, ${f(m[2])} erna, per 28 dagen). Kleine verschuivingen tellen dan zwaar.`)
    }
    else if (t.startsWith("Google heeft de pagina's opnieuw verwerkt")) { if (!extra.minus?.some(x => x.startsWith("Google"))) plus.push("Google heeft de nieuwe versie bekeken.") }
    else if (t.startsWith("niet bekend of Google")) minus.push("Het is niet bekend of Google de nieuwe versie al heeft bekeken.")
    else if (t === "pagina's nog niet opnieuw verwerkt") { if (!extra.minus?.some(x => x.startsWith("Google"))) minus.push("Google heeft de nieuwe versie nog niet bekeken.") }
    else if (t.startsWith("te weinig weken")) minus.push("Er zijn te weinig weken om te zien hoeveel de positie normaal schommelt.")
    else if ((m = t.match(/^positie schommelt sterk \((.+)\)$/))) minus.push(`De positie schommelt sterk van week tot week (${m[1]}).`)
    else if (t === "stabiele cijfers tussen de weken") plus.push("De positie bleef van week tot week redelijk stabiel.")
    else if ((m = t.match(/^(\d+) zoekopdrachten te vergelijken$/))) plus.push(`Er zijn ${m[1]} zoekopdrachten die we vóór en na kunnen vergelijken.`)
    else if (t.startsWith("andere aanpassingen")) minus.push("Aan dezelfde pagina is in deze periode nog iets anders veranderd.")
    else if (t.startsWith("verstorende factoren")) minus.push("Er speelde in deze periode nog iets anders, zoals een campagne of lancering.")
    else if (t.startsWith("nog niet vergeleken met niet-aangepaste")) minus.push("We weten nog niet of pagina's die je niet hebt aangepast net zo hard groeiden of daalden.")
    else if ((m = t.match(/^vergeleken met (\d+) niet-aangepaste/))) plus.push(`Vergeleken met ${m[1]} pagina's die je niet hebt aangepast.`)
    else if ((m = t.match(/^weinig klikken om op te bouwen \((\d+) geteld\)$/))) minus.push(`Er zijn weinig klikken om op te bouwen (${m[1]} in totaal).`)
    else if (t.startsWith("nog niet per zoekopdracht")) minus.push("De positie is een gemiddelde en nog niet per zoekopdracht vergeleken.")
    else if (t.startsWith("aanvragen zijn")) minus.push("Aanvragen per pagina zijn er weinig, dus één aanvraag maakt al veel verschil.")
    else if (t.startsWith("voorlopig")) minus.push("Dit is een tussenmeting; de eindmeting volgt nog.")
    else minus.push(`${t[0].toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}`)
  }
  return { plus: [...new Set(plus)], minus: [...new Set(minus)] }
}

const some = (list: string[], max: number) => (list.length <= max ? list : [...list.slice(0, max), `En nog ${list.length - max} andere zoekopdracht${list.length - max === 1 ? "" : "en"}.`])

export function explainReport(e: ExpLike, r: Report): Explanation {
  const s = (e[`result_${r.day}d` as "result_14d"]?.scoped || null) as Scoped | null
  const up: string[] = [], down: string[] = [], flat: string[] = []
  const row = (k: string) => r.rows.find(x => x.key === k)
  const imp = row("impressions"), clk = row("clicks"), qs = row("queries"), ps = row("position"), ctr = row("ctr")
  const surge = !!imp && (imp.after ?? 0) >= Math.max((imp.before ?? 0) * 1.5, (imp.before ?? 0) + (100 * r.day) / 28)

  if (imp && imp.before !== null && imp.after !== null) {
    const p = imp.before ? (imp.after - imp.before) / imp.before : imp.after ? 1 : 0
    const t = `De pagina was ${nl(imp.after)} keer te zien in Google, eerst ${nl(imp.before)} keer${imp.before ? ` (${p >= 0 ? "+" : "−"}${Math.abs(Math.round(p * 100))}%)` : ""}.`
    ;(p >= 0.2 ? up : p <= -0.2 ? down : flat).push(t)
  }
  if (qs && qs.before !== null && qs.after !== null && Math.abs(qs.after - qs.before) >= Math.max(3, qs.before * 0.2))
    (qs.after > qs.before ? up : down).push(`Hij verschijnt op ${nl(qs.after)} zoekopdrachten, eerst op ${nl(qs.before)}.`)
  const qUp: string[] = [], qDown: string[] = [], qThin: string[] = []
  for (const q of s?.perQuery || []) {
    const main = isMain(s, q.query), st = queryState(q, main), name = `“${q.query}”${main ? " (hoofdzoekwoord)" : ""}`
    const from = q.before.position !== null && q.after.position !== null ? fromTo(q.before.position, q.after.position) : ""
    if (st === "hoger") qUp.push(`${name} steeg ${from}.`)
    else if (st === "lager") qDown.push(`${name} zakte ${from}.`)
    else if (st === "nieuw") qUp.push(`${name} is nieuw: nu op plek ${nl(Math.round(q.after.position ?? 0))}.`)
    else if (st === "verdwenen") qDown.push(`${name} wordt niet meer getoond.`)
    else if (st === "te-weinig" && (main || q.tracked)) qThin.push(`${name} telt niet mee: te weinig vertoningen (${nl(q.before.impressions)} vóór, ${nl(q.after.impressions)} erna).`)
    else if (st === "gelijk" && main) flat.push(`${name} bleef ongeveer gelijk: ${from}.`)
  }
  up.push(...some(qUp, 4)); down.push(...some(qDown, 4)); flat.push(...some(qThin, 2))
  // Zonder hoofdzoekwoord is de positie een gemiddelde over alle zoekopdrachten
  if (ps && ps.before !== null && ps.after !== null && !ps.label.startsWith("Positie op")) {
    const step = positionStep(ps.before), t = `De gemiddelde positie ging ${fromTo(ps.before, ps.after)}`
    if (ps.after <= ps.before - step) up.push(`${t}.`)
    else if (ps.after >= ps.before + step) (surge ? flat : down).push(surge ? `${t}. Dat telt niet mee: nieuwe zoekopdrachten komen vaak laag binnen en trekken het gemiddelde omlaag.` : `${t}.`)
    else flat.push(`${t}: te klein verschil.`)
  }
  if (clk && clk.before !== null && clk.after !== null) {
    const d = clk.after - clk.before
    ;(d >= 3 && clk.after >= clk.before * 1.2 ? up : d <= -3 && clk.after <= clk.before * 0.8 ? down : flat).push(!clk.before && !clk.after ? "Er is nog niet op de pagina geklikt, vóór en na de aanpassing niet." : `Er is ${nl(clk.after)} keer geklikt, eerst ${nl(clk.before)} keer${Math.abs(d) < 3 && d ? ": te klein verschil" : ""}.`)
  }
  if (ctr && r.rows[0]?.key === "ctr" && ctr.before !== null && ctr.after !== null) {
    const t = `Van iedereen die de pagina zag, klikte ${pl(ctr.after * 100)}% door, eerst ${pl(ctr.before * 100)}%.`
    ;(ctr.after >= Math.max(ctr.before * 1.2, ctr.before + 0.002) ? up : ctr.after <= ctr.before * 0.8 && ctr.before - ctr.after >= 0.002 ? down : flat).push(t)
  }
  const c = s?.detail?.control
  if (c) flat.push(`Pagina's die je niet hebt aangepast (${c.pages}) gingen ${Math.round((c.ratio - 1) * 100) >= 0 ? "+" : "−"}${Math.abs(Math.round((c.ratio - 1) * 100))}% in vertoningen. Daarvoor is gecorrigeerd.`)

  const crawl = crawlText(e, r)
  const w = s?.beforeWindow && s?.afterWindow ? { before: s.beforeWindow, after: s.afterWindow } : windowsFor(e.changed_at, r.day)
  const tracked = (s?.queries || [])
  const measured: Fact[] = []
  if (s?.pages?.length) measured.push({ label: s.pages.length === 1 ? "Pagina" : "Pagina's", text: s.pages.join(", ") })
  else if (s) measured.push({ label: "Pagina", text: "Alle pagina's van de site die op dit zoekwoord verschijnen." })
  if (tracked.length) measured.push({ label: "Zoekwoorden", text: `${tracked.slice(0, 6).map(q => `“${q}”`).join(", ")}${tracked.length > 6 ? ` en nog ${tracked.length - 6}` : ""}${s!.perQuery.some(q => !q.tracked) ? ", plus de grootste zoekopdrachten waarop de pagina al stond" : ""}.` })
  measured.push({ label: "Periode", text: `${r.day} dagen na de aanpassing (${ds(w.after.start)} t/m ${ds(w.after.end)}) vergeleken met de ${r.day} dagen ervoor (${ds(w.before.start)} t/m ${ds(w.before.end)}).` })
  measured.push({ label: "Vertoningen", text: "Hoe vaak de pagina in de zoekresultaten van Google stond." })
  measured.push({ label: "Klikken", text: "Hoe vaak iemand vanuit Google op de pagina klikte." })
  measured.push({ label: "Positie", text: "De plek in Google. Plek 1 is bovenaan en er staan er ongeveer 10 op een pagina. Een lager getal is dus beter." })
  measured.push({ label: "Bron", text: "Google Search Console, de gratis meetgegevens van Google zelf." })
  if (crawl) measured.push({ label: "Gezien door Google?", text: crawl.text })

  const next: string[] = []
  if (!r.final) {
    const d = r.extend ? EXTENDED_DAY : FINAL_DAY
    next.push(`Rond ${ds(measureDate(e.changed_at, d))} volgt de eindmeting. Dan vergelijken we ${d} dagen erna met ${d} dagen ervoor, dus met ${d / r.day === 2 ? "twee keer zoveel" : "meer"} dagen als nu.`.replace("meer dagen als", "meer dagen dan"))
    if (!c) next.push("Dan kijken we ook hoe pagina's die je niet hebt aangepast het deden. Groeiden die net zo hard, dan ligt de groei niet aan jouw aanpassing.")
    next.push("De uitkomst kan daardoor nog veranderen.")
  }
  const many = (s?.pages?.length || 0) > 1
  const intro = `Op ${ds(e.changed_at)} ${many ? "zijn deze pagina's" : "is deze pagina"} aangepast. Hier zie je of ${many ? "ze" : "hij"} het daarna in Google beter ${many ? "doen" : "doet"} dan ervoor.`
  return {
    intro, up, down, flat, so: because(r), measured, next,
    certainty: splitCertainty(r.result!.certaintyReasons, crawl?.late && !crawl.pending ? { minus: ["Google bekeek de nieuwe versie pas laat, dus een deel van de cijfers gaat over de oude versie."] } : {}),
  }
}
