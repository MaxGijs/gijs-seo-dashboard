// Leren van wat een medewerker zelf schrijft bij het afwijzen van een contentkans.
// Geen AI: vaste, uitlegbare patronen. Elke les verwijst naar de zin waar hij uit komt,
// werkt pas licht na één keer en sterker als dezelfde reden vaker terugkomt, en is terug te draaien.
//
// Twee soorten lessen:
// 1. Redenen ("geen aankoopbeslissing", "geen echte zoekvraag", "actualiteit telt te zwaar", …)
// 2. Onderwerpen: woorden die in je toelichting én in de afgewezen kans staan ("miljoenenclaim")

import { SERVICE_TERMS, type ContentIdea, type Impact, type Origin } from "./model"
import type { Lesson } from "@/lib/learning"

export type ReasonCode = "koppeling" | "doelgroep" | "bedrijfsnieuws" | "zoekvraag" | "actualiteit" | "regio" | "kortlopend" | "dubbel" | "indeling" | "geenwijziging" | "onjuist" | "toon" | "klantprobleem" | "voorstel" | "energiescan" | "technisch"

export const REASONS: Record<ReasonCode, { label: string; pattern: RegExp; effect: string; applies: boolean }> = {
  koppeling: {
    label: "Bron en content niet gekoppeld",
    pattern: /verkeerd gekoppeld|verkeerde koppeling|verzonnen koppeling|(heeft|hebben) (toch )?(niks|niets) (met|te maken)|gaat over (een )?(voetbal|sport|zorgpremie)|niet over verduurzaming|niets met (subsidie|verduurzam|woning)/i,
    effect: "Fout van het systeem, geen voorkeur: de bron hoorde niet bij de voorgestelde titel. De relevantiecontrole wijst dit voortaan automatisch af (bron en titel). Telt niet mee voor de dienst of voor onderwerpen.",
    applies: false,
  },
  doelgroep: {
    label: "Verkeerde doelgroep",
    pattern: /(aankoop|koop)beslissing|nieuwszoekers?|gedupeerd|verkeerde doelgroep|niet voor (huis|woning)eigenaren|huurders|installateurs|ondernemers|conversie(kans)?|energiescan (wil(len)? )?aanvragen|commerci[ëe]le (zoek)?intentie|geen klant(en)?|trekt (vooral )?(de )?verkeerde|\bvve'?s?\b|appartement(s)?eigenaren|bezoekers (aan )?die we niet kunnen helpen/i,
    effect: "Nieuwe kansen over hetzelfde soort onderwerp (zelfde herkomst en soort gevolgen) krijgen een lagere score.",
    applies: true,
  },
  bedrijfsnieuws: {
    label: "Zakelijk of juridisch incident",
    pattern: /faillis|failliet|curator|(miljoenen)?claim|rechtszaak|rechter|aanklacht|aangeklaagd|fraude|overname|aandeelhouder|beursgang|bedrijfsnieuws|nieuwsforum|nieuwssite|geen advies(onderwerp|vraag)|adviesbureau/i,
    effect: "Nieuwe nieuwskansen over faillissementen, claims, rechtszaken of overnames krijgen een lagere score, bij elke dienst. Het onderwerp zelf (bijvoorbeeld zonnepanelen) blijft gewoon relevant.",
    applies: true,
  },
  zoekvraag: {
    label: "Onvoldoende zoekvraag",
    pattern: /zoekvraag|zoekvolume|vertoningen|belangstelling|weinig (op )?gezocht|niemand zoekt|andere zoekvragen|search console/i,
    effect: "Nieuwe kansen zonder eigen zoekvraag (minder dan 10 vertoningen) krijgen een lagere score.",
    applies: true,
  },
  actualiteit: {
    label: "Actualiteit telt te zwaar in de score",
    pattern: /(actualiteit|actueel|nieuwswaarde)[^.]{0,80}(te )?(zwaar|hoog|beloond|overschat)|(score|dashboardscore)[^.]{0,30}(te hoog|onterecht|onjuist)|te hoog[^.]{0,30}score/i,
    effect: "Bij nieuws zonder eigen zoekvraag telt actualiteit minder zwaar mee in de score.",
    applies: true,
  },
  regio: {
    label: "Te landelijk, niet voor de regio",
    pattern: /landelijk|niet (in|voor) (onze|de|ons) (regio|werkgebied)|buiten (ons|het) werkgebied|andere provincie/i,
    effect: "Nieuwe nieuwskansen zonder regio (landelijk) krijgen een lagere score.",
    applies: true,
  },
  kortlopend: {
    label: "Kortlopend nieuws, geen blijvend onderwerp",
    pattern: /geen (sterk )?evergreen|snel verouderd|eenmalig|kortstondig|hype|over een (paar|twee) weken/i,
    effect: "Ter informatie; telt mee als het samen met een andere reden wordt genoemd.",
    applies: false,
  },
  dubbel: {
    label: "Bestaande pagina",
    pattern: /bestaat al|al (een|onze|ons) (pagina|artikel|kennispagina|subsidiecheck|tool|rekenhulp)|staat al (op de (site|website)|online)|al op de (site|website)|al (eerder )?(geschreven|gepubliceerd|behandeld)|al behandeld in|bestaande (pagina|artikel|kennispagina)|overlap|dubbel/i,
    effect: "Nieuws dat inhoudelijk op deze kans lijkt, wordt niet opnieuw als nieuw artikel voorgesteld: hetzelfde nieuws via een andere bron wordt bij de bestaande kans gevoegd, een verwant onderwerp wordt \"bestaande pagina bijwerken\".",
    applies: true,
  },
  indeling: {
    label: "Verkeerd ingedeeld (soort nieuws)",
    pattern: /classificatie|ingedeeld|indeling|verkeerde? (soort|categorie)/i,
    effect: "Ter informatie: de indeling van nieuws (regels, subsidie, kosten) wordt nog niet automatisch bijgesteld.",
    applies: false,
  },
  // Apart van "verkeerd ingedeeld": de indeling klopte, maar er was niets nieuws te melden
  geenwijziging: {
    label: "Geen nieuwe regel of nieuw feit: bestaande pagina's kloppen nog",
    pattern: /geen (nieuwe |echte )?regelgeving|geen daadwerkelijk|niet (on)?juist of onvolledig|(maakt|is) de (bestaande|huidige) informatie[^.]{0,30}niet onjuist|niet onjuist of onvolledig|geen (nieuwe )?(feiten|wijziging)|(alleen|pas) (een )?(pagina-?)?update[^.]{0,60}onjuist of onvolledig/i,
    effect: "Ter informatie: een pagina-update of nieuw artikel hoort alleen bij nieuws dat bestaande informatie onjuist of onvolledig maakt; dat controleert de relevantiecontrole al.",
    applies: false,
  },
  klantprobleem: {
    label: "Geen probleem of aankoopvraag van een particuliere woningeigenaar",
    pattern: /geen (klant)?(probleem|vraag)|zonder (klant)?(probleem|vraag)|geen aankoop(vraag)?|niet (het )?probleem van|geen concrete (keuze|vraag)|alleen nieuws|puur nieuws/i,
    effect: "Nieuwe kansen die alleen uit nieuws bestaan, zonder vraag of probleem van de woningeigenaar, krijgen een lagere score.",
    applies: true,
  },
  voorstel: {
    label: "Voorstel, geen vastgesteld beleid",
    pattern: /(slechts|alleen|nog) (een )?voorstel|nog niet (vastgesteld|besloten|definitief)|ambtelijk|geen (vastgesteld|definitief) (beleid|besluit)|plannen van het kabinet/i,
    effect: "Nieuwe kansen over regels of subsidies die nog een voorstel zijn, krijgen een lagere score.",
    applies: true,
  },
  energiescan: {
    label: "Geen natuurlijke koppeling met de energiescan",
    pattern: /geen (natuurlijke |logische )?(koppeling|link|aansluiting) (met|naar) (de )?energiescan|leidt niet (tot|naar) (een )?(energiescan|aanvraag)|geen scan(aanvraag)?/i,
    effect: "Nieuwe kansen met weinig kans op een energiescanaanvraag (regels zonder keuze, uitvoering, alleen nieuws) krijgen een lagere score.",
    applies: true,
  },
  technisch: {
    label: "Te technisch of te ver van de woningeigenaar",
    pattern: /te technisch|te ver (af )?van|vakjargon|voor installateurs|voor vakmensen|te diep/i,
    effect: "Nieuwe kansen met een technisch onderwerp (normen, vermogens, regeltechniek) krijgen een lagere score.",
    applies: true,
  },
  onjuist: {
    label: "Feitelijk onjuist of onvoldoende onderbouwd",
    pattern: /onjuist|klopt niet|feitelijk (fout|onjuist)|niet waar|onvoldoende onderbouwd/i,
    effect: "Ter informatie: gaat mee in de briefing als aandachtspunt.",
    applies: false,
  },
  toon: {
    label: "Toon past niet (te negatief of sensationeel)",
    pattern: /te negatief|bangmakerij|sensatie|angst ?zaaien|clickbait/i,
    effect: "Ter informatie: gaat mee in de briefing als aandachtspunt.",
    applies: false,
  },
}

// De vaste oorzaken waarop het dashboard leert (conceptueel, niet op losse woorden). In het afwijsformulier
// zijn ze direct te kiezen; ze worden ook herkend in een eigen toelichting.
export const CONCEPT_REASONS: ReasonCode[] = ["doelgroep", "klantprobleem", "bedrijfsnieuws", "koppeling", "dubbel", "voorstel", "zoekvraag"]
export const REASON_TAG = "reden:"
export const reasonTag = (code: ReasonCode) => `${REASON_TAG}${code}`
const tagReasons = (tags: (string | undefined)[]) => tags.filter((t): t is string => !!t && t.startsWith(REASON_TAG)).map(t => t.slice(REASON_TAG.length) as ReasonCode).filter(c => c in REASONS)

// Woorden die nooit als "onderwerp dat niet past" gelden: diensten van Gijs en algemene termen
const NEVER_RAW = [
  ...Object.keys(SERVICE_TERMS), ...Object.values(SERVICE_TERMS).flat(),
  "energiescan", "verduurzamen", "verduurzaming", "woning", "woningen", "woningeigenaren", "huiseigenaren", "eigenaren", "particuliere", "particulieren",
  "artikel", "dashboard", "dashboardscore", "score", "actualiteit", "zoekvraag", "zoekvragen", "vertoningen", "search", "console", "onderwerp", "berichtgeving",
  "nieuws", "actueel", "relevante", "relevant", "belangstelling", "aansluiting", "commerciële", "zoekintentie", "conversiekans", "evergreen", "bovendien",
  "waarschijnlijk", "vooral", "concreet", "probleem", "aankoopbeslissing", "eerder", "betreffen", "bewijzen", "vermeld", "beloond", "terwijl", "andere",
  "energie", "subsidie", "subsidies", "huizen", "mensen", "nederland", "overijssel", "gelderland", "utrecht", "flevoland", "regio", "landelijk",
  // Gewone woorden die geen onderwerp zijn
  "voormalige", "voormalig", "nieuwe", "grote", "kleine", "eerste", "laatste", "belangrijke", "verschillende", "bepaalde", "huidige", "mogelijke",
  "andere", "echter", "daarom", "hierover", "daarover", "gewoon", "zeker", "misschien", "precies", "volgens", "tussen", "zonder", "tegen",
  "omdat", "wanneer", "waarbij", "daarnaast", "sinds", "tijdens", "alleen", "steeds", "weinig", "minder", "meer", "groot", "klein", "zwakke",
  "sterke", "sterk", "artikelen", "pagina", "paginas", "klanten", "klant", "bedrijf", "bedrijven", "berichten", "bericht", "nieuwsbericht",
  // Namen van nieuwsbronnen: waar iets stond zegt niets over het onderwerp
  "omroep", "tubantia", "gelderlander", "stentor", "destentor", "nieuwsuur", "telegraaf", "volkskrant", "trouw", "parool", "rijksoverheid",
  "milieucentraal", "omroepgelderland", "rtvutrecht", "omroepflevoland", "dagblad", "nieuwsblad", "persbericht", "bericht", "berichtgeving",
  // Gewone woorden uit een toelichting
  "toelichting", "oordeel", "vermelden", "particuliere", "eigenlijk", "zwakke", "trekken", "aanvragen",
  // Woorden uit de vaste zinnen die het systeem zelf schrijft
  "subsidienieuws", "huiseigenaren", "verduurzamen", "uitleggen", "aanleiding", "publiceerde",
]

const norm = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
const words = (t: string) => (norm(t).match(/[a-z]{6,}/g) || [])
// Eenvoudige stam: meervoud en verbuiging eraf, zodat "faillissementen" en "faillissement" samenvallen
export const stem = (w: string) => w.replace(/(ingen|heden|en|es|s|e)$/, "")
const NEVER = new Set(NEVER_RAW.flatMap(t => words(t)).flatMap(w => [w, stem(w)]))
// Algemeen woord (geen onderwerp): ook gebruikt door de controle "staat al op de site"
export const isGeneric = (w: string) => NEVER.has(w) || NEVER.has(stem(w))
const sentences = (t: string) => t.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean)

export interface ReadNote { reasons: { code: ReasonCode; quote: string }[]; topics: { stem: string; word: string; quote: string }[] }

// Lees één toelichting bij één afgewezen kans
export function readNote(raw: string, ideaText: string, title?: string): ReadNote {
  // Meegekopieerde bronvermeldingen uit Claude ("NOS+1") en dubbele spaties eruit
  const note = raw.replace(/\b\S+\+\d+\b/g, " ").replace(/[ \t]{2,}/g, " ").trim()
  const reasons: ReadNote["reasons"] = []
  for (const code of Object.keys(REASONS) as ReasonCode[]) {
    // "De classificatie is onjuist" gaat over de indeling, en "maakt de informatie niet onjuist" juist niet over een fout
    const s = sentences(note).find(x => REASONS[code].pattern.test(x) && !(code === "onjuist" && (REASONS.indeling.pattern.test(x) || REASONS.geenwijziging.pattern.test(x))))
    if (s) reasons.push({ code, quote: s.length > 220 ? s.slice(0, 217) + "…" : s })
  }
  // Verkeerd gekoppeld nieuws: de woorden komen uit het verkeerde bericht, dus geen onderwerpen leren
  if (reasons.some(r => r.code === "koppeling")) return { reasons, topics: [] }
  // Een onderwerp moet in de titel van de kans staan: daar staat waar de kans echt over gaat
  // (losse woorden uit de samenvatting, zoals "huishoudens", zijn geen onderwerp)
  const inTitle = title !== undefined ? new Set(words(title).map(stem)) : null
  const inIdea = new Map(words(ideaText).filter(w => !inTitle || inTitle.has(stem(w))).map(w => [stem(w), w]))
  const topics: ReadNote["topics"] = []
  const seen = new Set<string>()
  for (const s of sentences(note)) {
    for (const w of words(s)) {
      const st = stem(w)
      if (st.length < 6 || NEVER.has(w) || NEVER.has(st) || seen.has(st) || !inIdea.has(st)) continue
      seen.add(st)
      topics.push({ stem: st, word: inIdea.get(st)!, quote: s.length > 220 ? s.slice(0, 217) + "…" : s })
    }
  }
  return { reasons, topics: topics.slice(0, 4) }
}

type IdeaLike = Pick<ContentIdea, "id" | "title" | "status" | "origin"> & Partial<Pick<ContentIdea, "summary" | "why_now" | "feedback" | "impact" | "decision_note" | "regions">>

// Afgewezen door een fout van het systeem (verkeerd nieuwsbericht of verkeerde dienst gekoppeld): dat zegt niets
// over wat jullie willen. Zo'n afwijzing telt alleen als melding "bron en content niet gekoppeld", niet voor
// de dienst, niet voor andere redenen (zoekvraag, actualiteit, …) en niet voor onderwerpen.
export const WRONG_SERVICE_TAG = "verkeerde dienst gekoppeld"
export function systemError(i: IdeaLike): boolean {
  const tags = (i.feedback || []).map(f => f.tag)
  if (tags.includes(WRONG_SERVICE_TAG) || tags.includes(reasonTag("koppeling"))) return true
  const note = noteOf(i)
  return !!note && sentences(note).some(x => REASONS.koppeling.pattern.test(x))
}
// Tekst waarin onderwerpen gezocht worden: titel en samenvatting van de kans. "Waarom nu" niet bij
// automatische kansen: daar staan zinnen die het systeem zelf schrijft ("Subsidienieuws leidt direct
// tot zoekvragen"), en een woord daaruit is geen onderwerp van het nieuws.
export const ideaText = (i: Partial<Pick<ContentIdea, "title" | "summary" | "why_now" | "origin">>) => `${i.title || ""} ${i.summary || ""}${i.origin === "handmatig" ? ` ${i.why_now || ""}` : ""}`
export const noteOf = (i: IdeaLike) => [...(i.feedback || []).map(f => f.note).filter(Boolean), i.decision_note].filter(Boolean).join(" ").trim()

export interface Learned {
  reasons: Map<ReasonCode, { n: number; quotes: { id: string; title: string; quote: string }[]; impacts: Set<string>; origins: Set<string> }>
  topics: Map<string, { word: string; n: number; quotes: { id: string; title: string; quote: string }[] }>
}

// Alles wat we leren uit de toelichtingen bij afgewezen kansen
export function learnFromFeedback(ideas: IdeaLike[], ignore: Set<string> = new Set()): Learned {
  const out: Learned = { reasons: new Map(), topics: new Map() }
  // Woorden die ook in niet-afgewezen kansen staan, zijn geen onderwerp dat "niet past"
  const okStems = new Set(ideas.filter(i => i.status !== "afgewezen").flatMap(i => words(ideaText(i)).map(stem)))
  for (const i of ideas.filter(x => x.status === "afgewezen")) {
    const note = noteOf(i)
    const chosen = tagReasons((i.feedback || []).map(f => f.tag))
    if (!note && !chosen.length) continue
    const r = note ? readNote(note, ideaText(i), i.title) : { reasons: [], topics: [] } as ReadNote
    // Gekozen redenen tellen altijd; herkende redenen uit de tekst komen erbij
    for (const code of chosen) if (!r.reasons.some(x => x.code === code)) r.reasons.push({ code, quote: `Gekozen reden: ${REASONS[code].label.toLowerCase()}${note ? `. ${note.length > 160 ? note.slice(0, 157) + "…" : note}` : ""}` })
    // Fout van het systeem: alleen de melding zelf, geen voorkeuren
    if (systemError(i)) { r.reasons = r.reasons.filter(x => x.code === "koppeling"); r.topics = [] }
    for (const { code, quote } of r.reasons) {
      if (ignore.has(`reden|${code}`)) continue
      const cur = out.reasons.get(code) || { n: 0, quotes: [], impacts: new Set<string>(), origins: new Set<string>() }
      cur.n++; cur.quotes.push({ id: i.id, title: i.title, quote })
      if (i.impact) cur.impacts.add(i.impact); cur.origins.add(i.origin)
      out.reasons.set(code, cur)
    }
    for (const t of r.topics) {
      if (okStems.has(t.stem) || ignore.has(`onderwerp|${t.stem}`)) continue
      const cur = out.topics.get(t.stem) || { word: t.word, n: 0, quotes: [] }
      cur.n++; cur.quotes.push({ id: i.id, title: i.title, quote: t.quote })
      out.topics.set(t.stem, cur)
    }
  }
  return out
}

// Nieuws over bedrijven in plaats van over een keuze van de huiseigenaar
export const BUSINESS_NEWS = /faillis|failliet|curator|claim|rechtszaak|rechter|aanklacht|aangeklaagd|fraude|overname|overgenomen|aandeelhouder|beursgang|beursgenoteerd|reorganisatie|ontslagen/i

// Heeft deze afwijzing een toelichting waar het dashboard een reden of onderwerp in herkent?
// Dan telt de afwijzing alleen voor die reden of dat onderwerp, niet voor de hele dienst:
// "zonnepanelen" blijft relevant als je een claim tegen een zonnepanelenbedrijf afwijst.
export function explainedRejection(i: IdeaLike): boolean {
  if (tagReasons((i.feedback || []).map(f => f.tag)).some(c => c !== "dubbel")) return true
  const note = noteOf(i)
  if (!note) return false
  const r = readNote(note, ideaText(i), i.title)
  return r.reasons.some(x => x.code !== "dubbel") || r.topics.length > 0
}

// Eén afwijzing is een voorstel, geen les: pas vanaf 2 vergelijkbare afwijzingen (of na bevestiging) toepassen
export const FEEDBACK_MIN = 2
export function onlyApplicable(l: Learned, confirmed: Set<string>): Learned {
  return {
    reasons: new Map([...l.reasons].filter(([code, r]) => r.n >= FEEDBACK_MIN || confirmed.has(`feedback|reden|${code}`))),
    topics: new Map([...l.topics].filter(([st, t]) => t.n >= FEEDBACK_MIN || confirmed.has(`feedback|onderwerp|${st}`))),
  }
}

export const factorFor = (n: number) => Math.max(0.5, Math.pow(0.85, n))
export const nlF = (f: number) => f.toFixed(2).replace(/0$/, "").replace(".", ",")

// Wat betekent het geleerde voor een nieuwe kans? Elke afgewezen kans telt hooguit één keer mee
// (×0,85), hoeveel redenen de toelichting ook bevat; de redenen zelf worden wel allemaal genoemd.
// Technische onderwerpen (normen, vermogens, regeltechniek): ver van de vraag van een woningeigenaar
export const TECHNICAL = /\bnen ?\d|norm(ering)?\b|vermogen|\bkw\b|\bscop\b|\bcop\b|bivalent|regeltechn|rendementsfactor|installateurs?\b|netcode|vakmensen/i

export function feedbackEffects(l: Learned | undefined, d: { subject: string; summary?: string; whyNow?: string; origin: Origin; impact: Impact; regions: string[]; demand: number; kind?: string; proposal?: boolean }) {
  const matches: { label: string; ids: string[] }[] = []
  let actWeight = 1
  if (!l) return { matches, actWeight }
  const text = new Set(words(`${d.subject} ${d.summary || ""}${d.origin === "handmatig" ? ` ${d.whyNow || ""}` : ""}`).map(stem))
  const ids = (q: { id: string }[]) => [...new Set(q.map(x => x.id))]
  // Losse woorden (onderwerpen) zijn alleen ter informatie: het dashboard leert op oorzaken, niet op woorden
  void text
  const news = d.origin === "actualiteit" || d.origin === "trend"
  const r = l.reasons
  const doel = r.get("doelgroep")
  if (doel && doel.origins.has(d.origin) && doel.impacts.has(d.impact)) matches.push({ label: "vergelijkbaar onderwerp zonder aankoopbeslissing", ids: ids(doel.quotes) })
  const zv = r.get("zoekvraag")
  // Alleen voor kansen van dezelfde herkomst als de afgewezen kansen (bijv. nieuws): een evergreen
  // klantvraag zonder gemeten zoekvraag is niet hetzelfde, en zit al onder het plafond van 50
  if (zv && zv.origins.has(d.origin) && d.demand < 10) matches.push({ label: "geen eigen zoekvraag", ids: ids(zv.quotes) })
  const reg = r.get("regio")
  if (reg && news && !d.regions.length) matches.push({ label: "landelijk nieuws", ids: ids(reg.quotes) })
  const biz = r.get("bedrijfsnieuws")
  if (biz && news && BUSINESS_NEWS.test(`${d.subject} ${d.summary || ""} ${d.whyNow || ""}`)) matches.push({ label: "bedrijfsnieuws (faillissement, claim, rechtszaak of overname)", ids: ids(biz.quotes) })
  const kp = r.get("klantprobleem")
  if (kp && d.kind === "nieuws") matches.push({ label: "nieuws zonder klantprobleem", ids: ids(kp.quotes) })
  const vs = r.get("voorstel")
  if (vs && d.proposal) matches.push({ label: "regelgeving is nog een voorstel", ids: ids(vs.quotes) })
  const es = r.get("energiescan")
  if (es && d.kind && ["E", "F", "nieuws"].includes(d.kind)) matches.push({ label: "weinig kans op een energiescanaanvraag", ids: ids(es.quotes) })
  const te = r.get("technisch")
  if (te && TECHNICAL.test(`${d.subject} ${d.summary || ""}`)) matches.push({ label: "te technisch voor de woningeigenaar", ids: ids(te.quotes) })
  const act = r.get("actualiteit")
  if (act && news && d.demand < 10) actWeight = factorFor(act.n)
  return { matches, actWeight }
}

// Lessen voor "Wat hebben we geleerd?" (bron: je eigen feedback)
export function feedbackLessons(l: Learned): Lesson[] {
  const conf = (n: number): Lesson["confidence"] => (n >= 6 ? "hoog" : n >= 3 ? "middel" : "laag")
  const out: Lesson[] = []
  for (const [code, r] of l.reasons) {
    const meta = REASONS[code], f = factorFor(r.n)
    out.push({
      key: `feedback|reden|${code}`, source: "feedback",
      title: `${meta.label} — ${r.n}× in je feedback`,
      conclusion: `Je schreef dit ${r.n}× bij een afwijzing. Herkend in: “${r.quotes[0].quote}”`,
      evidence: { n: r.n, reasons: r.quotes.map(q => q.quote), items: r.quotes.map(q => ({ id: q.id, title: q.title })) },
      confidence: conf(r.n),
      effect: code === "dubbel" ? { type: "content-feedback", text: meta.effect } : meta.applies ? { type: "content-feedback", factor: f, pending: r.n < FEEDBACK_MIN, text: `${meta.effect} Nu ×${nlF(f)}.` } : { type: "info", text: meta.effect },
    })
  }
  for (const [st, t] of l.topics) {
    out.push({
      key: `feedback|onderwerp|${st}`, source: "feedback",
      title: `Woord "${t.word}" in ${t.n} afgewezen ${t.n === 1 ? "kans" : "kansen"} (ter informatie)`,
      conclusion: `Uit je feedback: “${t.quotes[0].quote}”`,
      evidence: { n: t.n, reasons: t.quotes.map(q => q.quote), items: t.quotes.map(q => ({ id: q.id, title: q.title })) },
      confidence: conf(t.n),
      effect: { type: "info", text: `Ter informatie: het dashboard leert niet meer op losse woorden maar op oorzaken (doelgroep, geen klantvraag, zakelijk incident, …). Kies bij een afwijzing de oorzaak; "${t.word}" verlaagt geen scores.` },
    })
  }
  return out
}

// Aandachtspunten voor de briefing uit "ter informatie"-redenen (onjuist, toon, dubbel)
export function briefingNotes(l: Learned): string[] {
  const out: string[] = []
  const add = (code: ReasonCode, text: string) => { const r = l.reasons.get(code); if (r) out.push(`${text} (${r.n}× genoemd in feedback, bijvoorbeeld: “${r.quotes[0].quote}”)`) }
  add("onjuist", "Controleer elk feit en elk bedrag tegen de bron")
  add("toon", "Houd de toon rustig en oplossingsgericht, niet sensationeel")
  add("dubbel", "Controleer eerst of een bestaande pagina dit al behandelt; verwijs daarnaar in plaats van te herhalen")
  add("doelgroep", "Schrijf voor huiseigenaren die een keuze moeten maken, niet voor nieuwszoekers")
  add("koppeling", "Controleer of het nieuwsbericht echt over verduurzaming gaat voordat je erover schrijft")
  add("bedrijfsnieuws", "Gijs is een adviesbureau, geen nieuwssite: schrijf over de keuze of het gevolg voor de huiseigenaar, niet over het bedrijf zelf")
  return out
}

// Voorvertoning in het afwijsformulier: wat herkent het dashboard in deze toelichting?
export function previewNote(note: string, idea: IdeaLike, all: IdeaLike[]) {
  if (!note.trim()) return { reasons: [] as { code: ReasonCode; label: string; applies: boolean }[], topics: [] as string[] }
  const okStems = new Set(all.filter(i => i.status !== "afgewezen" && i.id !== idea.id).flatMap(i => words(ideaText(i)).map(stem)))
  const r = readNote(note, ideaText(idea), idea.title)
  return {
    reasons: r.reasons.map(x => ({ code: x.code, label: REASONS[x.code].label, applies: REASONS[x.code].applies })),
    topics: r.topics.filter(t => !okStems.has(t.stem)).map(t => t.word),
  }
}
