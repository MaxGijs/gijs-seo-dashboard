import type { UpdateMeasure } from "./update"
import { ACTION_META } from "./overlap"
import { CATEGORY_META, CONCEPTS, fitOf, scanChance } from "./customer"
// Content Intelligence — gedeelde typen en regels (puur, zonder serveraanroepen).
//
// Het dashboard bepaalt met vaste, uitlegbare regels wanneer er een artikel nodig is:
// een actualiteit uit een betrouwbare bron, zoekvraag zonder goed antwoord op de site,
// of een seizoensmoment. Er wordt nooit iets gepubliceerd; een medewerker beslist.

export type Origin = "actualiteit" | "trend" | "zoekdata" | "seizoen" | "handmatig" | "prestatie" | "groei"
export type IdeaStatus =
  | "nieuw" | "geaccepteerd" | "briefing" | "concept" | "review" | "goedgekeurd" | "gepubliceerd"
  | "later" | "afgewezen" | "verlopen" | "samengevoegd"
export type Impact = "regelgeving" | "subsidie" | "kosten" | "net" | "advies" | "overig"
export type Angle = "probleemgericht" | "negatief" | "positief" | "neutraal"
export type Advice = "nieuw" | "bijwerken" | "samenvoegen" | "niets"
export type Reliability = "overheid" | "voorlichting" | "vakmedia" | "nieuws" | "web" | "eigen-data" | "kalender" | "medewerker"
// Digitaal of fysiek hoort niet bij de beoordeling van een contentkans (operationele planning) en is bewust weggelaten.
export type CapacityMode = "actief" | "normaal" | "minder" | "niet-beschikbaar"

export interface SourceRef { title: string; url?: string; publisher: string; date?: string | null; reliability: Reliability; firstSeen?: boolean }
// Gemeten = rechtstreeks uit data (Search Console, publicatiedatum); afgeleid = door een regel bepaald uit
// gemeten data; aangenomen = vaste aanname tot er echte data is (bijvoorbeeld conversies).
export type Basis = "gemeten" | "afgeleid" | "aangenomen"
export interface ScorePart { label: string; points: number; max: number; why: string; basis?: Basis; value?: number }

// Versie van de regels waarmee voorstellen worden opgebouwd. Onaangeroerde voorstellen van een
// oudere versie worden bij de volgende scan opnieuw opgebouwd.
export const CONTENT_MODEL_VERSION = 3
// Scoremodel: staat bij elke kans (score_model), zodat duidelijk blijft volgens welk model een score is berekend.
// v2 = oud model (actualiteit 25, dienst 20, zoekvraag 20, gevolgen 15, commercieel 10, bron 10).
// v3 = klantvraaggestuurd (klantprobleem 25, aansluiting 20, zoekvraag en groei 20, energiescan 15, meerwaarde 10, actualiteit 5, bron 5).
export const SCORE_MODEL = "v3.4"
export const SCORE_MODELS: Record<string, string> = {
  v2: "v2 · nieuwsgericht (tot nov 2026)",
  v3: "v3 · klantvraaggestuurd (30 nov 2026)",
  "v3.1": "v3.1 · indeling op de hoofdvraag (30 nov 2026)",
  "v3.2": "v3.2 · overlapcontrole met bestaande content vóór de score (2 dec 2026)",
  "v3.3": "v3.3 · harde relevantiecontrole en strengere zoekwoordgroepen (2 dec 2026)",
  "v3.4": "v3.4 · plafonds: zonder geldige directe zoekvraag max 50, aangenomen commerciële aansluiting max 8 (vanaf 2 dec 2026)",
}
// relevance: alleen "direct" telt mee voor de zoekvraag; "indirect" is context. Zonder veld = oud model (alles telde).
export interface KeywordRef { query: string; impressions: number; clicks: number; position: number | null; relevance?: "direct" | "indirect" | "niet"; why?: string }
// Klantvraag-analyse bij een kans (model v3): wat wil de woningeigenaar weten en hoe zeker is dat?
export interface Insight {
  gate?: import("./gate").Gate | null                 // harde relevantiecontrole (betekenis, onderwerp, doelgroep, dienst, bron↔titel, vraag)
  overlap?: import("./overlap").OverlapCheck | null   // overlapcontrole met bewijs (kop, passage, mate, actie)
  relevance?: { points: number; max: number }
  mainQuery?: { query: string; impressions: number } | null   // exacte hoofdzoekvraag
  variants?: string[]                                      // varianten met dezelfde intentie
  basisShare?: { gemeten: number; afgeleid: number; aangenomen: number }   // % van de score per basis
  proof?: Proof                                            // genoeg bewijs? (< 10 directe vertoningen = te weinig, tenzij sterk nieuws)
  question: string                // klantvraag
  kind: import("./customer").Kind // soort vraag (A–F, nieuws, reparatie, buiten)
  why: string                     // waarom relevant: welk probleem, investering of beslissing
  evidence: string[]              // onderbouwing: gemeten, bronnen of strategische aanleiding
  fit: string                     // aansluiting op de dienstverlening
  existing: string                // bestaande content
  uncertainty: string[]           // wat weten we nog niet
  demandDirect: number            // vertoningen van direct relevante zoekwoorden (telt mee)
  demandIndirect: number          // vertoningen van indirect relevante zoekwoorden (alleen context)
  measuredShare: number           // deel van de zoekvraagscore dat op gemeten data berust (0–1)
  concepts: string[]
}
export type Proof = "voldoende" | "te-weinig" | "sterk-nieuws"
export const PROOF_META: Record<Proof, { label: string; text: string }> = {
  voldoende: { label: "Voldoende bewijs", text: "Minstens 10 vertoningen op direct relevante zoekwoorden (28 dagen)." },
  "te-weinig": { label: "Te weinig bewijs", text: "Minder dan 10 vertoningen op direct relevante zoekwoorden en geen sterk nieuws: een onderzoeksrichting, geen bewezen kans." },
  "sterk-nieuws": { label: "Onderbouwd door sterk nieuws", text: "Weinig gemeten zoekvraag, maar recent nieuws uit een betrouwbare bron met een concrete vraag voor de woningeigenaar." },
}
export const MIN_DIRECT_IMPRESSIONS = 10
export const ASSUMED_SCAN_MAX = 8   // aangenomen commerciële aansluiting: hooguit 8 van de 15 punten tot er conversiedata is

export interface Feedback { tag: string; note?: string; at: string; by?: string }
export interface Ga4Eval { views: number; users: number; engagementSec: number | null; landingSessions: number; requests: number | null; contacts?: number | null; scrolled?: number | null; ctaClicks?: number | null; measurement: string }
export interface Eval {
  impressions: number; clicks: number; ctr: number; position: number | null; measured_at: string; window: string
  ga4?: Ga4Eval | null          // bekeken, tijd op de pagina en aanvragen (GA4)
  ga4Before?: Ga4Eval | null    // dezelfde periode vóór publicatie (zinvol bij een bijgewerkte pagina)
  ga4Error?: string
}

export interface ContentIdea {
  id: string
  fingerprint: string | null
  created_at: string
  updated_at: string
  created_by: string | null
  origin: Origin
  status: IdeaStatus
  title: string
  title_options: { angle: Angle; title: string }[]
  summary: string | null
  why_now: string | null
  audience: string | null
  service: string | null
  regions: string[]
  intent: string | null
  angle: Angle | null
  format: string | null
  advice: Advice | null
  advice_note: string | null
  target_page: string | null
  covered_by?: import("./coverage").Coverage | null   // staat dit (of iets vergelijkbaars) al op de site?
  related_pages: string[]
  merged_into?: string | null           // samengevoegd in deze kans
  merge_backup?: Record<string, any> | null
  keywords: KeywordRef[]
  sources: SourceRef[]
  impact: Impact | null
  shelf_life: "actueel" | "evergreen" | null
  goal: string | null
  cta: string | null
  commercial_value: string | null
  reach_value: string | null
  risks: string[]
  score: number
  score_parts: ScorePart[]
  score_override: number | null
  score_model?: string | null                                       // v2 of v3 (zie SCORE_MODELS)
  score_history?: { model: string; score: number; at: string }[]    // eerdere scores bij herberekening
  insight?: Insight | null
  priority: "hoog" | "middel" | "laag" | null
  briefing: string | null
  concept_original: string | null
  concept_original_at: string | null
  concept_final: string | null
  concept_change_pct: number | null
  review: Record<string, { by: string; at: string; ok: boolean; note?: string }>
  feedback: Feedback[]
  decision_note: string | null
  note?: string | null          // vrije notitie van een medewerker
  due_date?: string | null      // deadline voor inleveren (JJJJ-MM-DD)
  outline?: string | null       // opzet van Claude (via de koppeling)
  outline_at?: string | null
  outline_by?: string | null
  text_check?: { at: string; attachment?: string; name?: string; error?: string; stats?: import("./textcheck").TextStats; checks?: import("./textcheck").TextCheck[]; features?: import("./textcheck").TextFeatures; firstLine?: string; readable?: boolean } | null
  note_by?: string | null
  note_at?: string | null
  // Relevantie-check door Claude (via de koppeling), vóór acceptatie: is dit onderwerp het schrijven waard?
  relevance_check?: { verdict: "relevant" | "twijfel" | "niet_relevant"; reasoning: string; at: string; by: string } | null
  published_url: string | null
  published_at: string | null
  // Nieuwe artikelen: 7, 14, 28 en (bij SEO-doel of te weinig data) 56 dagen. Bijgewerkte pagina's: evals.update
  evals: Partial<Record<"d7" | "d14" | "d28" | "d56", Eval>> & { update?: UpdateMeasure | null }
  success_plan?: import("./plan").SuccessPlan | null   // doel en succesgrens, vastgelegd bij publicatie
  execution?: { kind: "aanvulling" | "nieuw"; page: string; note: string | null; by: string; at: string; advice_before: string } | null   // anders uitgevoerd dan geadviseerd
  content_type?: "artikel" | "pagina" | "overig" | null   // soort content, vastgelegd bij publicatie
  content_type_note?: string | null                       // bij overig: wat het is
  owner?: string | null
  original: any
}

export const STATUS_META: Record<IdeaStatus, { label: string; step: number }> = {
  nieuw: { label: "Te beoordelen", step: 0 },
  geaccepteerd: { label: "Geaccepteerd", step: 1 },
  briefing: { label: "Briefing klaar", step: 2 },
  concept: { label: "Concept binnen", step: 3 },
  review: { label: "In review", step: 4 },
  goedgekeurd: { label: "Goedgekeurd", step: 5 },
  gepubliceerd: { label: "Gepubliceerd", step: 6 },
  later: { label: "Later opnieuw bekijken", step: -1 },
  afgewezen: { label: "Afgewezen", step: -1 },
  verlopen: { label: "Verlopen", step: -1 },
  samengevoegd: { label: "Samengevoegd", step: -1 },
}

export const ORIGIN_META: Record<Origin, { label: string }> = {
  actualiteit: { label: "Actualiteit" },
  trend: { label: "Trend (web)" },
  zoekdata: { label: "Zoekvraag" },
  seizoen: { label: "Seizoen" },
  handmatig: { label: "Eigen idee" },
  prestatie: { label: "Minder vertoningen" },
  groei: { label: "Groeiend artikel" },
}

export const IMPACT_META: Record<Impact, { label: string; points: number }> = {
  regelgeving: { label: "Nieuwe of veranderende regels", points: 15 },
  subsidie: { label: "Subsidie of financiering", points: 15 },
  kosten: { label: "Energiekosten en tarieven", points: 12 },
  net: { label: "Stroomnet en aansluiting", points: 9 },
  advies: { label: "Praktisch advies", points: 6 },
  overig: { label: "Overig", points: 3 },
}

export const ANGLE_META: Record<Angle, { label: string }> = {
  probleemgericht: { label: "Probleemgericht" },
  negatief: { label: "Negatief" },
  positief: { label: "Positief" },
  neutraal: { label: "Neutraal" },
}

export const RELEVANCE_META: Record<NonNullable<ContentIdea["relevance_check"]>["verdict"], { label: string; tone: "success" | "warning" | "error" }> = {
  relevant: { label: "Relevant om over te schrijven", tone: "success" },
  twijfel: { label: "Twijfelachtig — lees de toelichting", tone: "warning" },
  niet_relevant: { label: "Niet relevant om over te schrijven", tone: "error" },
}

export const CAPACITY_META: Record<CapacityMode, { label: string; factor: number; hint: string }> = {
  actief: { label: "Actief promoten", factor: 1.15, hint: "Kansen voor deze dienst krijgen voorrang." },
  normaal: { label: "Normale capaciteit", factor: 1, hint: "Geen aanpassing." },
  minder: { label: "Tijdelijk minder promoten", factor: 0.7, hint: "Kansen zakken in de lijst." },
  "niet-beschikbaar": { label: "Dienst tijdelijk niet beschikbaar", factor: 0, hint: "Kansen voor deze dienst worden niet voorgesteld." },
}

export const FEEDBACK_TAGS = [
  "technisch onjuist", "onvoldoende onderbouwd", "te commercieel", "te negatief", "te algemeen",
  "goede invalshoek", "sterke regionale kans", "past niet bij Gijs", "verkeerde dienst gekoppeld",
  "call-to-action verbeteren", "later opnieuw beoordelen",
] as const

export const FORMATS = [
  "Actueel nieuwsartikel", "Uitgebreid kennisartikel", "Kort nieuwsbericht", "FAQ", "Stappenplan", "Vergelijking",
  "Checklist", "Update bestaande pagina", "Lokale landingspagina", "Socialmediabericht", "Nieuwsbrief", "Klantcase",
] as const

// Controles in de review. "Subsidie en actualiteit" en "techniek" zijn verplicht bij regels en subsidies.
// Eén controle volstaat (klein team: Max, met Thom of Naud). De oude rollen blijven staan
// zodat eerdere vinkjes nog leesbaar zijn, maar zijn niet meer verplicht.
export const REVIEW_ROLES = [
  { key: "controle", label: "Gecontroleerd: inhoud, feiten en toon" },
  { key: "marketing", label: "Marketingcontrole" },
  { key: "techniek", label: "Technische controle" },
  { key: "actualiteit", label: "Subsidies en actualiteit gecontroleerd" },
  { key: "eindredactie", label: "Eindredactie" },
  { key: "goedkeuring", label: "Definitieve goedkeuring" },
] as const

export function requiredReviews(_idea: Pick<ContentIdea, "impact">): string[] {
  return ["controle"]
}

// ── Diensten ────────────────────────────────────────────────────────────────
// Het aanbod komt dynamisch uit de site (/maatregelen/*). Hier staan alleen de
// zoektermen die bij een dienst horen; een nieuwe maatregel op de site krijgt
// automatisch zijn eigen naam als zoekterm.

export const SERVICE_TERMS: Record<string, string[]> = {
  warmtepomp: ["warmtepomp", "hybride pomp", "lucht-water", "bodemwarmte", "all-electric"],
  zonnepanelen: ["zonnepane", "salderin", "terugleverkost", "terugleververgoeding", "zonne-energie", "omvormer"],
  thuisbatterij: ["thuisbatterij", "thuisaccu", "thuisopslag", "batterij thuis", "batterij in huis"],
  spouwmuurisolatie: ["spouwmuur", "spouwisolatie"],
  dakisolatie: ["dakisolatie", "dak isoleren", "zolder isoleren"],
  vloerisolatie: ["vloerisolatie", "bodemisolatie", "kruipruimte"],
  isolatieglas: ["isolatieglas", "glasisolatie", "glas isol", "isoleren met glas", "isolerende beglazing", "isolerende ramen", "hr++", "hr+++", "triple glas", "dubbel glas", "enkel glas", "enkelglas", "glas vervangen"],
  kozijnen: ["kozijn"],
  vloerverwarming: ["vloerverwarming"],
  ketel: ["cv-ketel", "gasketel", "hr-ketel", "ketel"],
}
// Onderwerpen die op verduurzamen in het algemeen gaan → energiescan als passende dienst
export const GENERAL_TERMS = [
  "verduurzam", "isolatie", "isoleren", "energielabel", "isde", "warmtefonds", "energierekening", "energiebelasting",
  "energieprijs", "energietarie", "stroomnet", "netcongestie", "netbeheer", "aansluiting verzwaren", "3-fase", "energiebesparing",
  "energie besparen", "aardgasvrij", "gasvrij", "gasprijs", "warmtenet", "energiearmoede",
]
export const SCAN_SERVICE = "energiescan"

// Niet voor particulieren: alleen relevant als er óók een huishoudwoord in staat
const BUSINESS = /\b(kantoor|kantoren|bedrijven|ondernemer|industrie|utiliteit|glastuinbouw|mkb|zakelijk|luchtvaart|kinderopvang)\b/i
const HOUSEHOLD = /(woning|huishoud|huiseigena|thuis|consument|particulier|huurder|bewoner|koophuis|eigen huis)/i

export function servicesIn(text: string, siteServices: string[]): string[] {
  const t = text.toLowerCase()
  const out: string[] = []
  for (const s of siteServices) {
    const terms = SERVICE_TERMS[s] || [s.replace(/-/g, " ")]
    if (terms.some(term => t.includes(term))) out.push(s)
  }
  if (!out.length && GENERAL_TERMS.some(term => t.includes(term))) out.push(SCAN_SERVICE)
  return out
}

// Gijs werkt voor woningeigenaren: berichten die alleen over huurders gaan tellen niet mee
const RENTERS = /(huurder|huurwoning|verhuurder|woningcorporatie|energieprestatievergoeding)/i
const OWNERS = /(huiseigena|woningeigena|woningbezitter|koopwoning|eigen woning|eigen huis)/i

export function isForHouseholds(text: string) {
  if (RENTERS.test(text) && !OWNERS.test(text)) return false
  return !BUSINESS.test(text) || HOUSEHOLD.test(text)
}

// Harde relevantiecontrole vóór er een kans van wordt gemaakt. Een dienst moet in de kop of de
// eerste zinnen staan (niet ergens terloops onderaan), een algemeen verduurzamingsthema in de kop.
// Gaat de kop over iets anders (zorgpremie, pensioen …), dan alleen door als er een dienst in de kop staat.
// Bij twijfel: archiveren, niet als kans tonen.
const OFFTOPIC = /(zorgpremie|zorgverzeker|zorgkosten|basisverzekering|ziekenhuis|pensioen|uitkering|kinderopvang|benzine|diesel|brandstofprijs|vliegtax|boodschappen|huurprijs|hypotheekrente|loonkosten|minimumloon)/i
export function relevanceOf(title: string, summary: string, siteServices: string[]): { relevant: boolean; services: string[]; reason: string } {
  const t = title.toLowerCase()
  const lead = `${title} ${(summary || "").slice(0, 300)}`.toLowerCase()
  const termsOf = (s: string) => SERVICE_TERMS[s] || [s.replace(/-/g, " ")]
  const inTitle = siteServices.filter(s => termsOf(s).some(term => t.includes(term)))
  const inLead = siteServices.filter(s => termsOf(s).some(term => lead.includes(term)))
  const generalTitle = GENERAL_TERMS.some(g => t.includes(g))
  const services = inLead.length ? inLead : generalTitle ? [SCAN_SERVICE] : []
  if (!services.length) return { relevant: false, services: [], reason: "Geen dienst van Gijs of verduurzamingsthema in de kop of de eerste zinnen." }
  if (OFFTOPIC.test(t) && !inTitle.length) return { relevant: false, services, reason: `Gaat in de kern over iets anders ("${(t.match(OFFTOPIC) || [""])[0]}"); verduurzaming wordt alleen terloops genoemd.` }
  if (!isForHouseholds(`${title} ${summary}`)) return { relevant: false, services, reason: "Niet gericht op particuliere woningeigenaren." }
  return { relevant: true, services, reason: inTitle.length ? "Dienst van Gijs in de kop." : inLead.length ? "Dienst van Gijs in de eerste zinnen." : "Verduurzamingsthema in de kop." }
}

export function impactOf(text: string): Impact {
  const t = text.toLowerCase()
  if (/(subsidie|isde|warmtefonds|lening|regeling .*open|financier)/.test(t)) return "subsidie"
  if (/(wet|wetsvoorstel|verplicht|norm\b|normering|standaard|raad van state|kabinet wil|vanaf 20\d\d|regels|verbod|eisen)/.test(t)) return "regelgeving"
  if (/(energierekening|tarie|prijs|kosten|energiebelasting|salderin|terugleverkost|vergoeding)/.test(t)) return "kosten"
  if (/(stroomnet|netcongestie|netbeheer|aansluiting|3-fase|wachtlijst)/.test(t)) return "net"
  if (/(tip|zo |hoe |wat |waarom|besparen|advies)/.test(t)) return "advies"
  return "overig"
}

export const PROVINCES: Record<string, string[]> = {
  overijssel: ["overijssel", "zwolle", "enschede", "deventer", "hengelo", "almelo", "kampen", "twente", "salland"],
  gelderland: ["gelderland", "arnhem", "nijmegen", "apeldoorn", "ede", "veluwe", "achterhoek", "oosterbeek", "zutphen"],
  utrecht: ["utrecht", "amersfoort", "veenendaal", "nieuwegein", "zeist"],
  flevoland: ["flevoland", "flevopolder", "almere", "lelystad", "dronten"],
}
export const LAUNCHED_PROVINCES = new Set(Object.keys(PROVINCES))

export function regionsIn(text: string): string[] {
  const t = text.toLowerCase()
  return Object.entries(PROVINCES).filter(([, words]) => words.some(w => new RegExp(`\\b${w}\\b`).test(t))).map(([p]) => p)
}

// ── Scoring ─────────────────────────────────────────────────────────────────
// 0–100, opgebouwd uit zes onderdelen. Elk onderdeel heeft een uitleg, zodat een
// medewerker ziet waarom iets bovenaan staat en het kan overrulen.

export const RELIABILITY_META: Record<Reliability, { label: string; points: number }> = {
  overheid: { label: "Overheid", points: 10 },
  voorlichting: { label: "Onafhankelijke voorlichting", points: 9 },
  "eigen-data": { label: "Eigen data (Search Console)", points: 10 },
  vakmedia: { label: "Vakmedia", points: 7 },
  nieuws: { label: "Nieuwsmedium", points: 7 },
  web: { label: "Webonderzoek (wekelijkse zoektaak)", points: 6 },
  kalender: { label: "Seizoenspatroon", points: 6 },
  medewerker: { label: "Medewerker", points: 8 },
}

// Aanname tot GA4-conversies beschikbaar zijn: hoofddiensten met een hoge orderwaarde scoren hoger
const COMMERCIAL: Record<string, [number, string]> = {
  energiescan: [10, "leidt direct naar de energiescan, het startpunt van elk traject"],
  warmtepomp: [9, "hoge orderwaarde"],
  zonnepanelen: [8, "veel vraag, hoge orderwaarde"],
  thuisbatterij: [8, "groeiende vraag, hoge orderwaarde"],
  spouwmuurisolatie: [8, "snel terugverdiend, vaak eerste stap"],
  dakisolatie: [8, "vaak eerste stap"],
  vloerisolatie: [7, "vaak gecombineerd met andere isolatie"],
  isolatieglas: [7, "veel zoekvraag"],
  kozijnen: [6, "middelgrote orderwaarde"],
  vloerverwarming: [5, "meestal onderdeel van een groter traject"],
  ketel: [4, "beperkte aansluiting op verduurzaming"],
}

export function commercialFor(service: string | null): [number, string] {
  if (!service) return [3, "geen dienst gekoppeld"]
  return COMMERCIAL[service] || [6, "dienst van Gijs"]
}

export interface ScoreInput {
  origin: Origin
  ageDays: number | null      // leeftijd van de aanleiding (nieuws), null = n.v.t.
  service: string | null
  impact: Impact
  kind: import("./customer").Kind
  concepts: string[]
  demand: number              // vertoningen (28 dagen) van de DIRECT relevante zoekwoorden
  keywordCount: number        // aantal direct relevante zoekwoorden
  indirectDemand?: number     // indirect relevant: alleen context, telt niet mee
  growth?: { prev: number; cur: number } | null   // direct relevante vertoningen, vorige vs. huidige 28 dagen (gemeten)
  potential?: string[]        // concrete onderbouwing van groeipotentieel zonder gemeten zoekvraag (beredeneerd)
  coverage?: "geen" | "onderwerp" | "zelfde-vraag"
  overlap?: { action: import("./overlap").ContentAction; why: string } | null   // uitkomst van de overlapcontrole (gaat voor coverage)
  proposal?: boolean          // regelgeving is (nog) een voorstel
  temporary?: boolean         // tijdelijk nieuws
  urgency?: "hoog" | "middel" | "laag"
  reliability: Reliability
  capacity: CapacityMode
  rejectedSimilar: number     // aantal verschillende eerder afgewezen kansen die op deze lijken
  feedback?: { reasons: string[]; actWeight: number }
}

const REL5: Record<Reliability, number> = { overheid: 5, voorlichting: 5, "eigen-data": 5, vakmedia: 4, medewerker: 4, kalender: 3, nieuws: 3, web: 2 }

// Scoremodel v3: relevantie voor Gijs weegt zwaarder dan de publicatiedatum van nieuws.
export function proofOf(i: Pick<ScoreInput, "demand" | "origin" | "kind" | "reliability" | "ageDays">): Proof {
  if (i.demand >= MIN_DIRECT_IMPRESSIONS) return "voldoende"
  const news = i.origin === "actualiteit" || i.origin === "trend"
  return news && ["A", "B", "C", "D", "E", "F"].includes(i.kind) && REL5[i.reliability] >= 4 && i.ageDays !== null && i.ageDays <= 30 ? "sterk-nieuws" : "te-weinig"
}

export function scoreIdea(i: ScoreInput): { score: number; parts: ScorePart[]; factors: string[]; proof: Proof } {
  const parts: ScorePart[] = []
  const news = i.origin === "actualiteit" || i.origin === "trend"

  // 1. Herkenbaar klantprobleem of informatiebehoefte (25)
  const hasMeasure = i.concepts.some(c => CONCEPTS.find(x => x.id === c)?.kind === "maatregel")
  const need: Record<string, number> = { A: 25, B: 22, D: 20, C: 19, F: 17, E: hasMeasure ? 15 : 10, nieuws: 4, reparatie: 0, buiten: 0 }
  parts.push({ label: "Klantprobleem of informatiebehoefte", points: need[i.kind], max: 25, basis: "afgeleid",
    why: `${CATEGORY_META[i.kind].label}.${i.kind === "E" && !hasMeasure ? " Zonder concrete maatregel blijft de vraag algemeen." : i.kind === "nieuws" ? " Het bericht noemt geen keuze of gevolg voor de woningeigenaar." : ""}` })

  // 2. Aansluiting op dienstverlening Gijs (20)
  const fit = fitOf(i.kind, i.concepts, i.service, serviceLabel)
  parts.push({ label: "Aansluiting op Gijs", points: fit.points, max: 20, why: fit.text, basis: "afgeleid" })

  // 3. Zoekvraag (gemeten, 14): alleen direct relevante zoekwoorden
  const dem = demandPoints(i.demand)
  parts.push({ label: "Zoekvraag (gemeten)", points: dem, max: 14, basis: "gemeten", value: i.demand,
    why: i.demand ? `${i.demand.toLocaleString("nl-NL")} vertoningen in 28 dagen op ${i.keywordCount} direct relevante ${i.keywordCount === 1 ? "zoekwoord" : "zoekwoorden"}.${i.indirectDemand ? ` ${i.indirectDemand.toLocaleString("nl-NL")} vertoningen op verwante zoekwoorden tellen niet mee (alleen context).` : ""}`
      : `Geen direct relevante zoekwoorden in Search Console.${i.indirectDemand ? ` Verwante zoekwoorden (${i.indirectDemand.toLocaleString("nl-NL")} vertoningen) tellen niet mee.` : ""} Geen meting betekent niet dat het onderwerp slecht is.` })

  // 4. Groeipotentieel (6): gemeten groei, of concreet beredeneerd (gemarkeerd als aanname)
  let grow = 0, growWhy = "Geen gemeten groei en geen concrete onderbouwing van groeipotentieel.", growBasis: Basis = "aangenomen"
  if (i.growth && i.growth.prev > 0 && i.growth.cur >= i.growth.prev * 1.3 && i.growth.cur - i.growth.prev >= 15) {
    grow = 6; growBasis = "gemeten"; growWhy = `Direct relevante vertoningen groeien: ${i.growth.prev.toLocaleString("nl-NL")} → ${i.growth.cur.toLocaleString("nl-NL")} (+${Math.round((i.growth.cur / i.growth.prev - 1) * 100)}%) ten opzichte van de 28 dagen daarvoor.`
  } else if (i.growth && i.growth.prev === 0 && i.growth.cur >= 20) {
    grow = 4; growBasis = "gemeten"; growWhy = `Nieuw zichtbaar: ${i.growth.cur.toLocaleString("nl-NL")} vertoningen, de 28 dagen daarvoor nog geen.`
  } else if (i.potential?.length) {
    grow = Math.min(4, 2 * i.potential.length); growWhy = `Beredeneerd, niet gemeten: ${i.potential.join("; ")}.`
  }
  parts.push({ label: "Groeipotentieel", points: grow, max: 6, why: growWhy, basis: growBasis })

  // 5. Kans op relevante energiescanaanvragen (15): aanname tot er conversiedata per onderwerp is
  // Aangenomen, niet gemeten: daarom beperkt tot ASSUMED_SCAN_MAX punten
  const sc = scanChance(i.kind, i.concepts)
  const scPts = Math.min(sc.points, ASSUMED_SCAN_MAX)
  parts.push({ label: "Kans op energiescanaanvraag", points: scPts, max: 15, why: `${sc.text} Aanname, niet gemeten: er zijn nog geen conversiecijfers per onderwerp, dus hooguit ${ASSUMED_SCAN_MAX} van de 15 punten${sc.points > scPts ? ` (zonder die grens ${sc.points})` : ""}.`, basis: "aangenomen" })

  // 6. Unieke inhoudelijke meerwaarde (10)
  const cov = i.coverage || "geen"
  const ovm = i.overlap ? ACTION_META[i.overlap.action] : null
  if (ovm && i.overlap) parts.push({ label: "Unieke inhoudelijke meerwaarde", points: ovm.points, max: 10, basis: "afgeleid", why: `${ovm.label}. ${i.overlap.why}` })
  else parts.push({ label: "Unieke inhoudelijke meerwaarde", points: cov === "geen" ? 10 : cov === "onderwerp" ? 5 : 1, max: 10, basis: "afgeleid",
    why: cov === "geen" ? "Geen bestaande pagina of artikel dat deze vraag beantwoordt." : cov === "onderwerp" ? "Er is een verwante pagina: bijwerken, of alleen schrijven met een duidelijk ander antwoord." : "Een bestaande pagina beantwoordt dezelfde hoofdvraag al: een nieuw artikel is nauwelijks nodig." })

  // 7. Actualiteit en houdbaarheid (5)
  let act = 3, actWhy = "Blijvende vraag.", actBasis: Basis = "afgeleid"
  if (i.temporary) { act = 1; actWhy = "Tijdelijk nieuws: veroudert snel." }
  else if (news && i.ageDays !== null) {
    act = i.kind === "nieuws" ? (i.ageDays <= 21 ? 2 : 1) : i.ageDays <= 21 ? 5 : i.ageDays <= 60 ? 3 : 2
    actBasis = "gemeten"; actWhy = `Aanleiding is ${Math.round(i.ageDays)} dagen oud${i.kind === "nieuws" ? "; zonder klantvraag telt actualiteit nauwelijks" : ""}.`
  } else if (["A", "B", "C", "D", "F"].includes(i.kind)) { act = i.origin === "seizoen" ? 5 : 4; actWhy = i.origin === "seizoen" ? "Blijvende vraag die nu in het seizoen speelt." : "Blijvende (evergreen) vraag." }
  else if (i.origin === "handmatig" && i.urgency) { act = i.urgency === "hoog" ? 5 : i.urgency === "laag" ? 2 : 3; actWhy = `Urgentie volgens de medewerker: ${i.urgency}.` }
  const actW = i.feedback?.actWeight ?? 1
  if (actW < 1 && news) { act = Math.round(act * actW); actWhy += ` Telt minder zwaar (×${actW.toFixed(2).replace(/0$/, "").replace(".", ",")}) volgens je eerdere feedback.` }
  parts.push({ label: "Actualiteit en houdbaarheid", points: act, max: 5, why: actWhy, basis: actBasis })

  // 8. Betrouwbaarheid van bronnen (5)
  parts.push({ label: "Betrouwbaarheid bronnen", points: REL5[i.reliability], max: 5, why: `${RELIABILITY_META[i.reliability].label}.`, basis: "afgeleid" })

  let score = parts.reduce((s, p) => s + p.points, 0)
  const factors: string[] = []
  // Logische beperkingen
  const capAt = (max: number, why: string) => { if (score > max) { factors.push(`Maximaal ${max}: ${why}`); score = max } }
  if (fit.points === 0) capAt(30, "valt buiten de dienstverlening van Gijs")
  if (i.kind === "nieuws") capAt(40, "nieuws zonder klantvraag mag niet alleen door actualiteit hoog eindigen")
  if (cov === "zelfde-vraag" && !ovm) capAt(50, "een bestaande pagina beantwoordt dezelfde vraag")
  // Een relevante vraag die al beantwoord wordt, levert geen hoge score voor nieuwe content op: de score hoort bij de actie
  if (ovm?.cap != null) capAt(ovm.cap, i.overlap!.action === "monitoren" ? "de vraag wordt al beantwoord; de actie is monitoren, geen nieuw artikel" : i.overlap!.action === "consolideren" ? "twee bestaande pagina's beantwoorden dezelfde vraag; eerst de overlap oplossen" : "de vraag staat al op een bestaande pagina; de actie is die pagina verbeteren")
  if (i.proposal) capAt(60, "de regelgeving is nog een voorstel")
  if (i.origin === "groei" && !i.demand) capAt(60, "vroeg signaal van een groeiend artikel zonder gemeten zoekvraag: een onderzoeksrichting, geen bewezen kans")
  // Geen geldige directe zoekvraag (minder dan 10 vertoningen): hooguit 50, ook bij sterk nieuws
  if (i.demand < MIN_DIRECT_IMPRESSIONS) capAt(50, i.demand ? `minder dan ${MIN_DIRECT_IMPRESSIONS} vertoningen op direct relevante zoekwoorden (${i.demand}): te weinig bewijs` : "geen geldige directe zoekvraag")
  const cap = CAPACITY_META[i.capacity]
  if (cap.factor !== 1) { score *= cap.factor; factors.push(`Capaciteit: ${cap.label.toLowerCase()} (×${cap.factor.toLocaleString("nl-NL")})`) }
  if (i.rejectedSimilar > 0) {
    const f = Math.max(0.5, Math.pow(0.85, i.rejectedSimilar))
    score *= f
    const why = i.feedback?.reasons.length ? `; uit je feedback: ${i.feedback.reasons.join(", ")}` : " voor deze dienst"
    factors.push(`Lijkt op ${i.rejectedSimilar} eerder afgewezen ${i.rejectedSimilar === 1 ? "kans" : "kansen"}${why} (×${f.toFixed(2).replace(".", ",")})`)
  }
  return { score: Math.round(score), parts, factors, proof: proofOf(i) }
}

export function effectiveScore(i: Pick<ContentIdea, "score" | "score_override">) {
  return i.score_override ?? i.score
}

export function priorityFor(score: number): "hoog" | "middel" | "laag" {
  return score >= 65 ? "hoog" : score >= 45 ? "middel" : "laag"
}

const NAMES: Record<string, string> = {
  energiescan: "verduurzamen in het algemeen (energiescan)", warmtepomp: "warmtepompen", zonnepanelen: "zonnepanelen", thuisbatterij: "thuisbatterijen",
  spouwmuurisolatie: "spouwmuurisolatie", dakisolatie: "dakisolatie", vloerisolatie: "vloerisolatie", isolatieglas: "isolatieglas",
  kozijnen: "kozijnen", vloerverwarming: "vloerverwarming", ketel: "de cv-ketel",
}
export function serviceLabel(s: string | null) {
  if (!s) return "geen dienst"
  return NAMES[s] || s.replace(/-/g, " ")
}
export function servicePage(s: string | null): string {
  if (!s || s === SCAN_SERVICE) return "/subsidiecheck"
  return `/maatregelen/${s}`
}

// ── Voorstel opbouwen ──────────────────────────────────────────────────────

export function titleOptions(subject: string, impact: Impact): { angle: Angle; title: string }[] {
  const s = subject.replace(/\s+/g, " ").trim().replace(/[.:]$/, "")
  const opts: { angle: Angle; title: string }[] = []
  switch (impact) {
    case "regelgeving":
      opts.push({ angle: "probleemgericht", title: `${s}: moet je nu iets doen?` })
      opts.push({ angle: "neutraal", title: `${s}: dit verandert er voor huiseigenaren` })
      opts.push({ angle: "positief", title: `${s}: zo maak je er slim gebruik van` })
      break
    case "subsidie":
      opts.push({ angle: "positief", title: `${s}: zoveel subsidie kun je krijgen` })
      opts.push({ angle: "probleemgericht", title: `${s}: mis je straks de subsidie?` })
      opts.push({ angle: "neutraal", title: `${s}: wat betekent dit voor jouw huis?` })
      break
    case "kosten":
      opts.push({ angle: "probleemgericht", title: `${s}: wat kost het jou?` })
      opts.push({ angle: "positief", title: `${s}: zo houd je je energierekening laag` })
      opts.push({ angle: "neutraal", title: `${s}: de gevolgen op een rij` })
      break
    case "net":
      opts.push({ angle: "probleemgericht", title: `${s}: kun je nog wel verduurzamen?` })
      opts.push({ angle: "positief", title: `${s}: verduurzamen kan toch, zo pak je het aan` })
      break
    default:
      opts.push({ angle: "neutraal", title: `${s}: wat betekent dit voor huiseigenaren?` })
      opts.push({ angle: "probleemgericht", title: `${s}: waar moet je op letten?` })
  }
  return opts
}

export function defaultAngle(impact: Impact): Angle {
  return impact === "subsidie" ? "positief" : impact === "advies" || impact === "overig" ? "neutraal" : "probleemgericht"
}

export function formatFor(origin: Origin, impact: Impact, ageDays: number | null): string {
  if (origin === "zoekdata") return "Uitgebreid kennisartikel"
  if (origin === "seizoen") return "Stappenplan"
  if (origin === "actualiteit" || origin === "trend") {
    if (ageDays !== null && ageDays <= 21 && (impact === "regelgeving" || impact === "subsidie" || impact === "kosten" || impact === "net")) return "Actueel nieuwsartikel"
    return "Uitgebreid kennisartikel"
  }
  return "Uitgebreid kennisartikel"
}

export function ctaFor(service: string | null, _capacity: CapacityMode, _regions: string[]): string {
  if (!service || service === SCAN_SERVICE) return "Doe de subsidiecheck of plan een energiescan"
  return `Laat in een energiescan uitzoeken of ${serviceLabel(service)} past bij jouw huis`
}

export function regionNote(regions: string[], _capacity: CapacityMode): string | null {
  if (!regions.length) return null
  const names = regions.map(r => r[0].toUpperCase() + r.slice(1)).join(", ")
  return `Raakt ${names}. Noem de regio in de tekst en link naar de passende regiopagina.`
}

export function risksFor(impact: Impact, reliability: Reliability, firstSeen: boolean): string[] {
  const r: string[] = []
  if (impact === "subsidie") r.push("Bedragen, voorwaarden en looptijd van de subsidie vóór publicatie controleren bij de oorspronkelijke bron (RVO of gemeente), met datum.")
  if (impact === "regelgeving") r.push("Gaat het om een voorstel of een besluit? Een voorstel mag niet als vaststaand feit worden gepresenteerd.")
  if (impact === "kosten") r.push("Tarieven en prijzen veranderen; vermeld de peildatum en bron bij elk bedrag.")
  if (reliability === "web") r.push("Gevonden via webonderzoek: open de bron, controleer of die betrouwbaar is en zoek waar nodig de oorspronkelijke overheids- of fabrikantbron op.")
  if (reliability === "nieuws") r.push("Bron is een nieuwsmedium: zoek de oorspronkelijke bron (gemeente, provincie, netbeheerder, overheid) op en verwijs daarnaar.")
  if (reliability === "vakmedia") r.push("Bron is vakmedia: zoek de oorspronkelijke overheids- of fabrikantbron op.")
  if (firstSeen) r.push("De bron gaf geen publicatiedatum; de datum is het moment waarop het dashboard het bericht vond.")
  r.push("Een stevige kop mag, maar het artikel moet nuance en een praktische oplossing bieden.")
  return r
}

export function reliabilityOf(url: string): Reliability {
  const h = (() => { try { return new URL(url).hostname } catch { return "" } })()
  if (/(rijksoverheid|overheid|rvo|government|tweedekamer|provincie|gemeente|cbs|acm|netbeheernederland)\./.test(h) || /\.overheid\.nl$/.test(h)) return "overheid"
  if (/(milieucentraal|verbeterjehuis|consumentenbond|vereniging-eigen-huis|warmtefonds)\./.test(h)) return "voorlichting"
  return "web"
}

// Hoeveel van het concept heeft de redactie veranderd? (woordniveau, 0–100)
export function changePct(a: string, b: string): number {
  const wa = a.toLowerCase().split(/\s+/).filter(Boolean), wb = b.toLowerCase().split(/\s+/).filter(Boolean)
  if (!wa.length) return wb.length ? 100 : 0
  const count = new Map<string, number>()
  wa.forEach(w => count.set(w, (count.get(w) || 0) + 1))
  let same = 0
  wb.forEach(w => { const c = count.get(w) || 0; if (c > 0) { same++; count.set(w, c - 1) } })
  return Math.round(100 * (1 - same / Math.max(wa.length, wb.length)))
}

export function tokens(s: string) {
  return new Set(s.toLowerCase().replace(/[^a-z0-9à-ü\s-]/g, " ").split(/\s+/).filter(w => w.length > 3))
}
export function jaccard(a: Set<string>, b: Set<string>) {
  let inter = 0
  a.forEach(w => { if (b.has(w)) inter++ })
  return inter / Math.max(1, a.size + b.size - inter)
}


// ── Controle op consistentie ───────────────────────────────────────────────
// Een voorstel mag alleen getoond worden als samenvatting, score en zoekwoordtabel dezelfde cijfers gebruiken.
export function consistencyIssues(i: Pick<ContentIdea, "score" | "score_parts" | "keywords" | "original" | "title">): string[] {
  const issues: string[] = []
  const v3 = (i.score_parts || []).find(p => p.label === "Zoekvraag (gemeten)")
  // Model v3: alleen direct relevante zoekwoorden tellen; oud model: alle zoekwoorden in de tabel
  const kwTotal = (i.keywords || []).filter(k => !v3 || !k.relevance || k.relevance === "direct").reduce((s, k) => s + (k.impressions || 0), 0)
  const demand = v3 || (i.score_parts || []).find(p => p.label === "Zoekvraag")
  if (!demand || demand.value === undefined) issues.push("Dit voorstel is gemaakt met een oudere rekenregel: de zoekvraag in de score is niet terug te voeren op de zoekwoordtabel. Het wordt bij de volgende scan opnieuw opgebouwd.")
  else if (demand.value !== kwTotal) issues.push(`De zoekvraag in de score (${demand.value.toLocaleString("nl-NL")} vertoningen) wijkt af van de zoekwoordtabel (${kwTotal.toLocaleString("nl-NL")}).`)
  const sum = (i.score_parts || []).reduce((s, p) => s + p.points, 0)
  if (i.score > sum) issues.push(`De score (${i.score}) is hoger dan de som van de onderdelen (${sum}).`)
  if ((i.title || "").length > TITLE_MAX + 15) issues.push("De werktitel is te lang.")
  return issues
}

export const TITLE_MAX = 80
// Punten voor gemeten zoekvraag (model v3): logaritmisch, max 14
export const demandPoints = (demand: number) => Math.min(14, Math.round(4.5 * Math.log10(1 + Math.max(0, demand))))
