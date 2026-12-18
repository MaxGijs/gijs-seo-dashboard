// Content Intelligence — voorstellen opbouwen uit een aanleiding (puur, zonder netwerk of database).
//
// Regels voor betrouwbaarheid:
// - Elk voorstel heeft één eigen lijst zoekwoorden; de zoekvraag in de score is precies de som daarvan.
// - Alleen informatieve zoekvragen die over het onderwerp gaan tellen mee (geen "isolatie zwolle").
// - Eerst kijken of een bestaande pagina het onderwerp kan dragen, pas daarna een nieuw artikel.
// - Titels worden opgebouwd uit onderwerp en invalshoek, niet uit een ruwe zoekterm of een lange overheidskop.

import type { Item } from "./parse"
import {
  type Angle, type CapacityMode, type ContentIdea, type Impact, type KeywordRef, type Origin, type Reliability, type SourceRef,
  commercialFor, consistencyIssues, CONTENT_MODEL_VERSION, ctaFor, defaultAngle, formatFor, GENERAL_TERMS, priorityFor,
  MIN_DIRECT_IMPRESSIONS, PROVINCES, regionNote, regionsIn, risksFor, SCAN_SERVICE, scoreIdea, SERVICE_TERMS, serviceLabel, servicePage, TITLE_MAX,
} from "./model"
import { explainedRejection, feedbackEffects, noteOf, REASONS, systemError, type Learned } from "./feedback"
import { PREFERENCE_MIN } from "@/lib/learning"
import { coverageText, type Coverage } from "./coverage"
import { assessNews, CATEGORY_META, classify, conceptLabel, directOnly, GENERIC_SUFFIX, isCustomerQuestion, focusOf, questionOf, rateKeywords, sameMainQuestion, sumImpressions, type Kind, type NewsAssessment } from "./customer"
import { SCORE_MODEL, type Insight } from "./model"
import { relevanceGate } from "./gate"
import { ACTION_META, checkOverlap, LEVEL_LABEL, type SitePage } from "./overlap"

export const dayMs = 86400000
export const ageOf = (iso: string | null | undefined) => (iso ? Math.max(0, (Date.now() - new Date(iso).getTime()) / dayMs) : null)
export const nlDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" }) : "onbekende datum")

export function termsFor(service: string) {
  return service === SCAN_SERVICE ? GENERAL_TERMS : SERVICE_TERMS[service] || [service.replace(/-/g, " ")]
}

// Informatieve zoekvraag: een vraag, of een zoekwoord over kosten, subsidie, keuze of werking
export const INFO = /(^|\s)(wat|hoe|waarom|wanneer|welke|welk|hoeveel|is|kan|moet|zijn|beste|heb)\s|kosten|prijs|subsidie|terugverdien|rendabel|bespar|scheelt|nadelen|voordelen|ervaring|verschil|\bvs\b|vergelijk|nodig|zelf|vergunning|verplicht|alternatief|betekenis|condens/
const BRAND = /gijs|groen in je straat|groeninjestraat/

// De zoekwoorden die bij een onderwerp horen: informatief én met een onderwerpterm erin. Gesorteerd, max. 25.
export function topicKeywords(terms: string[], queries: KeywordRef[], exclude?: (q: string) => boolean): KeywordRef[] {
  if (!terms.length) return []
  return queries.filter(q => !BRAND.test(q.query) && INFO.test(q.query) && terms.some(t => q.query.includes(t)) && !(exclude && exclude(q.query)))
    .sort((a, b) => b.impressions - a.impressions).slice(0, 25)
}
const sumImp = (kw: KeywordRef[]) => kw.reduce((s, k) => s + k.impressions, 0)

// Termen die letterlijk in een tekst voorkomen (voor nieuws: alleen wat het bericht echt noemt)
export function termsInText(text: string, services: string[]): string[] {
  const t = text.toLowerCase()
  const all = [...services.flatMap(s => SERVICE_TERMS[s] || [s.replace(/-/g, " ")]), ...GENERAL_TERMS]
  return [...new Set(all.filter(term => t.includes(term)))]
}

// ── Redactie: titels ────────────────────────────────────────────────────────

const NOUN: Record<string, string> = {
  warmtepomp: "een warmtepomp", zonnepanelen: "zonnepanelen", thuisbatterij: "een thuisbatterij", spouwmuurisolatie: "spouwmuurisolatie",
  dakisolatie: "dakisolatie", vloerisolatie: "vloerisolatie", isolatieglas: "isolatieglas", kozijnen: "nieuwe kozijnen",
  vloerverwarming: "vloerverwarming", ketel: "een nieuwe cv-ketel", [SCAN_SERVICE]: "verduurzamen",
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
function noun(service: string | null, hint = "") {
  if (service === "warmtepomp" && /hybride/.test(hint)) return "een hybride warmtepomp"
  if (service === SCAN_SERVICE && /isol/.test(hint)) return "isolatie"
  return NOUN[service || ""] || (service ? service.replace(/-/g, " ") : "verduurzamen")
}
function listNl(xs: string[]) {
  return xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} en ${xs[xs.length - 1]}`
}
const provinceName = (p: string) => cap(p)

// Kort een lange kop in tot een bruikbaar onderwerp
export function shorten(title: string, max = 55): string {
  let t = title.replace(/\s+/g, " ").trim().replace(/^(update|nieuws|persbericht)\s*:?\s+/i, "")
  const colon = t.indexOf(":")
  if (colon > 0 && t.slice(0, colon).split(" ").length >= 3) t = t.slice(0, colon)
  t = t.replace(/\s+[–-]\s+.*$/, "")
  if (t.length <= max) return t
  const cut = t.slice(0, max).replace(/\s+\S*$/, "")
  return cut.replace(/[,;:]$/, "")
}

// Houdt een titel binnen de maximale lengte: liever de vraag weglaten dan midden in een woord afbreken
function fit(main: string, suffix: string): string {
  const full = `${main}${suffix}`
  if (full.length <= TITLE_MAX) return full
  if (main.length <= TITLE_MAX) return main
  return shorten(main, TITLE_MAX)
}

export function newsTitles(title: string, impact: Impact, service: string | null, regions: string[]): { angle: Angle; title: string }[] {
  const year = (title.match(/\b(vanaf|per|in|tot)\s+(20\d\d)\b/i) || [])[2]
  const n = noun(service, title.toLowerCase())
  const where = regions.length === 1 ? ` in ${provinceName(regions[0])}` : ""
  const subject = shorten(title)
  switch (impact) {
    case "net":
      return [
        { angle: "probleemgericht", title: fit(`Vol stroomnet${where}`, ": kun je nog verduurzamen?") },
        { angle: "positief", title: fit(`Vol stroomnet${where}`, ": zo kun je toch verduurzamen") },
        { angle: "neutraal", title: fit(cap(subject), ": wat betekent dit voor jouw huis?") },
      ]
    case "regelgeving":
      return [
        { angle: "probleemgericht", title: fit(`Nieuwe regels voor ${n}${year ? ` vanaf ${year}` : ""}`, ": moet je nu iets doen?") },
        { angle: "neutraal", title: fit(`Nieuwe regels voor ${n}${year ? ` vanaf ${year}` : ""}`, ": dit verandert er") },
        { angle: "positief", title: fit(`Nieuwe regels voor ${n}${year ? ` vanaf ${year}` : ""}`, ": zo speel je erop in") },
      ]
    case "subsidie":
      return [
        { angle: "positief", title: fit(`Subsidie voor ${n === "verduurzamen" ? "je huis" : n}${year ? ` in ${year}` : ""}`, ": dit kun je krijgen") },
        { angle: "probleemgericht", title: fit(`Subsidie voor ${n === "verduurzamen" ? "je huis" : n}${year ? ` in ${year}` : ""}`, ": mis je hem straks?") },
        { angle: "neutraal", title: fit(cap(subject), ": wat betekent dit voor jou?") },
      ]
    case "kosten":
      return [
        { angle: "probleemgericht", title: fit(cap(subject), ": wat kost het jou?") },
        { angle: "positief", title: fit(cap(subject), ": zo houd je de rekening laag") },
        { angle: "neutraal", title: fit(cap(subject), ": de gevolgen op een rij") },
      ]
    default:
      return [
        { angle: "neutraal", title: fit(cap(subject), ": wat betekent dit voor jou?") },
        { angle: "probleemgericht", title: fit(cap(subject), ": waar moet je op letten?") },
      ]
  }
}

type SearchIntent = "subsidie" | "kosten" | "comfort" | "keuze" | "ramen" | "werking"
export function intentOf(q: string): SearchIntent {
  if (/subsidie|isde|warmtefonds|tegoed/.test(q)) return "subsidie"
  if (/ijs|condens|beslagen/.test(q)) return "ramen"
  if (/graden|warmer|tocht|koud/.test(q)) return "comfort"
  if (/kosten|prijs|bespar|terugverdien|rendabel|scheelt|per maand/.test(q)) return "kosten"
  if (/beste|welke|welk|verschil|\bvs\b|vergelijk|alternatief/.test(q)) return "keuze"
  return "werking"
}
const INTENT_LABEL: Record<SearchIntent, string> = {
  subsidie: "subsidie", kosten: "kosten en besparing", comfort: "comfort en temperatuur", keuze: "keuze en vergelijking", ramen: "condens en ijs op ramen", werking: "werking en aanpak",
}

function searchTitles(service: string, intent: SearchIntent, hint: string, place: string | null): { angle: Angle; title: string }[] {
  const n = noun(service, hint)
  const N = cap(n.replace(/^een /, ""))
  const loc = place ? ` in ${place}` : ""
  switch (intent) {
    case "subsidie": return [
      { angle: "positief", title: fit(`Subsidie voor ${n === "verduurzamen" ? "je huis" : n}${loc}`, ": dit kun je krijgen") },
      { angle: "neutraal", title: fit(`Subsidie voor ${n === "verduurzamen" ? "je huis" : n}${loc}`, ": zo vraag je het aan") },
      { angle: "probleemgericht", title: fit(`Subsidie voor ${n === "verduurzamen" ? "je huis" : n}${loc}`, ": de fouten die geld kosten") },
    ]
    case "kosten": return [
      { angle: "neutraal", title: fit(`Wat kost ${n} en wat bespaar je ermee?`, "") },
      { angle: "probleemgericht", title: fit(`Is ${n} het geld waard?`, "") },
      { angle: "positief", title: fit(`Zoveel bespaar je met ${n}`, "") },
    ]
    case "comfort": return [
      { angle: "neutraal", title: fit(`Hoeveel warmer wordt je huis met ${n}?`, "") },
      { angle: "probleemgericht", title: fit(`Nog steeds koud na ${n}? Dit kan de oorzaak zijn`, "") },
    ]
    case "keuze": return [
      { angle: "neutraal", title: fit(`Welke ${N.toLowerCase()} past bij jouw huis?`, "") },
      { angle: "probleemgericht", title: fit(`${N} kiezen: deze fouten maken veel mensen`, "") },
    ]
    case "ramen": return [
      { angle: "neutraal", title: "Condens of ijs op je ramen: wat zegt het over je glas?" },
      { angle: "probleemgericht", title: "IJs op je dubbel glas: is er iets mis?" },
    ]
    default: return [
      { angle: "neutraal", title: fit(`${N}: zo werkt het en dit moet je weten`, "") },
      { angle: "probleemgericht", title: fit(`${N}: waar gaat het vaak mis?`, "") },
    ]
  }
}

// ── Voorstel opbouwen ───────────────────────────────────────────────────────

export interface Draft {
  fingerprint: string
  origin: Origin
  subject: string
  summary: string
  whyNow: string
  service: string | null
  impact: Impact
  regions: string[]
  sources: SourceRef[]
  ageDays: number | null
  reliability: Reliability
  keywords: KeywordRef[]              // precies de zoekwoorden waarop de zoekvraag in de score is gebaseerd
  advice?: "nieuw" | "bijwerken"
  targetPage?: string | null          // bestaande pagina die het onderwerp kan dragen
  adviceReason?: string
  coveredBy?: Coverage | null         // staat (iets vergelijkbaars) al op de site? Zie coverage.ts
  format?: string
  titleOverride?: { angle: Angle; title: string }[]
  urgency?: "hoog" | "middel" | "laag"
  // Klantvraag (model v3)
  question?: string                   // wat wil de woningeigenaar weten? (anders afgeleid uit de titel)
  kind?: Kind                         // soort vraag; anders afgeleid
  fixedKeywords?: boolean             // zoekwoorden zijn al beoordeeld (klantvragen uit Search Console)
  rerate?: KeywordRef[]               // deze zoekwoorden opnieuw beoordelen (samengevoegde kans: niet uit alle zoekwoorden opnieuw kiezen)
  potential?: string[]                // concrete onderbouwing van groeipotentieel zonder meting
  evidence?: string[]                 // extra onderbouwing (bijv. groeiend artikel)
  sameQuestion?: { title: string; path: string | null; level?: "vraag" | "thema" } | null   // bestaande pagina met dezelfde hoofdvraag (of hetzelfde thema)
  assessment?: NewsAssessment | null  // beoordeling van het nieuwsbericht
}

export interface Place { name: string; path: string }
export interface Ctx {
  services: string[]
  hasArticles: boolean
  queries: KeywordRef[]
  prevQueries?: Map<string, number>   // vertoningen per zoekwoord in de 28 dagen daarvóór (voor gemeten groei)
  pages?: SitePage[]                  // gelezen pagina's van de site met kopjes en tekst (overlapcontrole)
  capacity: Map<string, CapacityMode>
  places: Map<string, Place>          // "zwolle" → { name: "Zwolle", path: "/regio/overijssel/zwolle" }
  existing: (Pick<ContentIdea, "id" | "fingerprint" | "origin" | "status" | "service" | "sources" | "created_at" | "title"> & Partial<Pick<ContentIdea, "summary" | "why_now" | "feedback" | "impact" | "decision_note" | "regions" | "published_url" | "published_at" | "target_page" | "advice" | "insight">>)[]
  ignoreRejections?: Set<string>      // "dienst|herkomst" van teruggedraaide lessen
  confirmedRejections?: Set<string>   // "dienst|herkomst" van bevestigde voorstellen (tellen al vanaf één afwijzing)
  learned?: Learned                   // geleerd uit de eigen toelichtingen bij afwijzingen
}

function rejectedIds(ctx: Ctx, service: string | null, origin: Origin): string[] {
  // Teruggedraaide les ("Wat hebben we geleerd?"): afwijzingen van deze soort tellen niet meer mee
  if (ctx.ignoreRejections?.has(`${service || "-"}|${origin}`)) return []
  // Afgewezen omdat het al op de site staat: zegt niets over het onderwerp zelf (daar is de controle "staat al op de site" voor)
  // Met een toelichting waarin een reden of onderwerp herkend wordt: telt alleen via die reden of dat onderwerp (zie feedback.ts)
  const ids = ctx.existing.filter(e => e.status === "afgewezen" && e.service === service && e.origin === origin && !REASONS.dubbel.pattern.test(noteOf(e as any)) && !explainedRejection(e as any) && !systemError(e as any)).map(e => e.id)
  // Eén afwijzing is een voorstel: pas vanaf twee (of na bevestiging) telt het mee in de score
  return ids.length >= PREFERENCE_MIN || ctx.confirmedRejections?.has(`${service || "-"}|${origin}`) ? ids : []
}

// Plaatsnaam in een zoekvraag (langste match eerst, zodat "hof van twente" wint van "twente")
export function placeIn(q: string, places: Map<string, Place>): Place | null {
  const words = q.toLowerCase()
  let best: Place | null = null, bestLen = 0
  for (const [key, p] of places) {
    if (key.length > bestLen && new RegExp(`(^|\\s)${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|\\s)`).test(words)) { best = p; bestLen = key.length }
  }
  return best
}

// Plaatsnaam in een zoekwoord? (dan hoort het bij de regiopagina)
export const placeTest = (ctx: Ctx) => (q: string) => !!placeIn(q, ctx.places) || regionsIn(q).length > 0

// Bestaande pagina of artikel met dezelfde hoofdvraag (gepubliceerde kansen). Daarnaast een algemeen
// overzichtsartikel over hetzelfde thema (bijv. "subsidie voor je huis") dat een specifiekere vraag kan dragen.
const slugText = (url?: string | null) => (url || "").replace(/^https?:\/\/[^/]+/, "").split("/").pop()?.replace(/-/g, " ") || ""
export function existingAnswer(title: string, ctx: Ctx, exceptId?: string): { title: string; path: string | null; level: "vraag" | "thema" } | null {
  const pathOf = (e: Ctx["existing"][number]) => (e.published_url || "").replace(/^https?:\/\/(www\.)?groeninjestraat\.nl/i, "") || e.target_page || null
  const pub = ctx.existing.filter(e => e.id !== exceptId && e.status === "gepubliceerd")
  for (const e of pub) if (sameMainQuestion({ title }, { title: e.title, subject: slugText(e.published_url) }).same) return { title: e.title, path: pathOf(e), level: "vraag" }
  // Thema-artikel: een gepubliceerd stuk dat alleen over het thema zelf gaat (subsidie, regels, kosten) en
  // hetzelfde soort vraag beantwoordt. Dan aanvullen in plaats van een tweede artikel over dat thema.
  const mine = focusOf(title).concepts, kind = classify(title).kind
  for (const e of pub) {
    const theirs = focusOf(e.title, slugText(e.published_url)).concepts
    const shared = theirs.filter(c => mine.includes(c))
    if (theirs.length && shared.length === theirs.length && theirs.every(c => ["subsidie", "salderen", "nettarieven", "kosten"].includes(c)) && classify(`${e.title} ${slugText(e.published_url)}`).kind === kind)
      return { title: e.title, path: pathOf(e), level: "thema" }
  }
  return null
}

const WHY: Record<Kind, (c: string[]) => string> = {
  A: c => `Een probleem dat de bewoner thuis merkt${c.length ? ` (${c.map(conceptLabel).join(", ")})` : ""}. Wie dit zoekt, wil weten wat de oorzaak is en wat helpt.`,
  B: c => `Iemand twijfelt of ${c.length ? c.map(conceptLabel).join(" of ") : "een maatregel"} bij zijn woning past: een vraag vóór een investering.`,
  C: c => `Iemand overweegt te investeren${c.filter(x => x !== "kosten").length ? ` in ${c.filter(x => x !== "kosten").map(conceptLabel).join(", ")}` : ""} en wil weten wat het kost en oplevert.`,
  D: c => `Iemand moet kiezen${c.length ? ` (${c.map(conceptLabel).join(", ")})` : ""} en zoekt houvast bij die beslissing.`,
  E: c => `Een verandering in regels of subsidie${c.length ? ` rond ${c.map(conceptLabel).join(", ")}` : ""} raakt een keuze van de woningeigenaar.`,
  F: c => `Iemand is al bezig of bijna zover en wil weten hoe de uitvoering gaat${c.length ? ` (${c.map(conceptLabel).join(", ")})` : ""}.`,
  nieuws: () => "Het bericht noemt een onderwerp van Gijs, maar geen keuze of probleem van de woningeigenaar.",
  reparatie: () => "Reparatievraag: iemand met een storing zoekt een monteur, geen verduurzamingsadvies.",
  buiten: () => "Valt buiten wat Gijs voor particuliere woningeigenaren doet.",
}

export function buildIdea(d: Draft, ctx: Ctx) {
  const capacity = (d.service && ctx.capacity.get(d.service)) || "normaal"
  // Klantvraag en hoofdonderwerp
  // De hoofdvraag bepaalt de soort, niet de nieuwsbron of losse dienstwoorden. Een expliciete klantvraag in de
  // titel (geen standaardzin als "wat betekent dit voor jou?") gaat voor de indeling van het nieuwsbericht.
  const explicit = [d.question, d.titleOverride?.[0]?.title, d.subject].find(x => x && isCustomerQuestion(x)) || null
  const head = d.question || explicit || d.subject
  const news = d.origin === "actualiteit" || d.origin === "trend"
  const fromQuestion = explicit ? classify(explicit).kind : null
  const fromText = classify(`${head}${news && !explicit ? ` ${d.summary}` : ""}`).kind
  const a = d.assessment?.kind
  const kind: Kind = d.kind
    || (a === "reparatie" || a === "buiten" ? a : null)
    || (fromQuestion && fromQuestion !== "nieuws" ? fromQuestion : null)
    || (a && a !== "nieuws" ? a : null)
    || fromText
  const focus = focusOf(head, d.subject)
  const question = d.question || explicit?.replace(GENERIC_SUFFIX, "?") || d.assessment?.question || questionOf(d.titleOverride?.[0]?.title || d.subject, kind, focus.concepts)
  // Zoekwoorden: alleen wat inhoudelijk bij de vraag hoort. Direct telt mee, indirect is context.
  const kw: KeywordRef[] = d.fixedKeywords ? d.keywords : rateKeywords(d.rerate || ctx.queries, { ...focus, place: !!d.targetPage?.startsWith("/regio/") }, placeTest(ctx))
  const direct = directOnly(kw), indirect = kw.filter(k => k.relevance === "indirect")
  const demand = sumImpressions(direct), demandIndirect = sumImpressions(indirect)
  const prev = ctx.prevQueries
  const growth = prev && prev.size > 0 && direct.length ? { prev: direct.reduce((s, k) => s + (prev.get(k.query) || 0), 0), cur: demand } : null
  // Eerder afgewezen kansen die hierop lijken: zelfde dienst en herkomst, of volgens de eigen toelichtingen.
  const fb = feedbackEffects(ctx.learned, { subject: d.subject, summary: d.summary, whyNow: d.whyNow, origin: d.origin, impact: d.impact, regions: d.regions, demand, kind, proposal: d.assessment?.proposal })
  if (d.coveredBy) fb.matches.push({ label: `staat al op de site (${d.coveredBy.path || d.coveredBy.title})`, ids: [d.coveredBy.id] })
  const similar = new Set([...rejectedIds(ctx, d.service, d.origin), ...fb.matches.flatMap(m => m.ids)])
  // Overlapcontrole vóór de score: wordt deze klantvraag al beantwoord op de site of door een andere kans?
  const ov = ctx.pages && !["reparatie", "buiten", "nieuws"].includes(kind) ? checkOverlap(question, ctx.pages, ctx.existing as any[], { demand, kind }) : null
  const ovHit = ov && ov.action !== "nieuw" ? ov : null
  const found = ovHit ? null : d.sameQuestion !== undefined ? (d.sameQuestion ? { level: "vraag" as const, ...d.sameQuestion } : null) : existingAnswer(head, ctx)
  const same = found?.level === "vraag" ? found : null
  const theme = found?.level === "thema" ? found : null
  // Beredeneerd groeipotentieel: alleen concrete aanleidingen, nooit als meting
  const potential = [...(d.potential || [])]
  const year = Number((`${d.subject} ${d.summary}`.match(/\b(20[2-3]\d)\b/g) || []).sort().pop() || 0)
  if (kind === "E" && year > new Date().getFullYear()) potential.push(`de regel of subsidie gaat in ${year} in; vragen nemen rond die datum toe`)
  if (d.origin === "seizoen") potential.push("seizoensvraag: speelt elk jaar in deze maanden")
  if (!demand && demandIndirect >= 50) potential.push(`verwante zoekwoorden hebben samen ${demandIndirect.toLocaleString("nl-NL")} vertoningen`)
  const scored = scoreIdea({ origin: d.origin, ageDays: d.ageDays, service: d.service, impact: d.impact, kind, concepts: focus.concepts, demand, keywordCount: direct.length, indirectDemand: demandIndirect, growth, potential, coverage: same ? "zelfde-vraag" : d.coveredBy || theme ? "onderwerp" : "geen", overlap: ov ? { action: ov.action, why: ov.motivation } : null, proposal: d.assessment?.proposal, temporary: d.assessment?.temporary, urgency: d.urgency, reliability: d.reliability, capacity, rejectedSimilar: similar.size, feedback: { reasons: fb.matches.map(m => m.label), actWeight: fb.actWeight } })
  const ovPage = ovHit ? ovHit.matches[0]?.path || ovHit.ideas.find(i => i.path)?.path || null : null
  const ovAdvice = ovHit ? ACTION_META[ovHit.action].advice : null
  const format = ovAdvice && ovAdvice !== "nieuw" ? "Update bestaande pagina" : d.format || (same?.path || d.coveredBy?.path ? "Update bestaande pagina" : kind === "D" ? "Vergelijking" : kind === "F" ? "Stappenplan" : formatFor(d.origin, d.impact, d.ageDays))
  const page = servicePage(d.service)
  const pageExists = d.service && d.service !== SCAN_SERVICE ? ctx.services.includes(d.service) : true
  const ownQuestion = kind !== "nieuws" && /\?$/.test(question) && question.length <= TITLE_MAX && !d.titleOverride
  const options = d.titleOverride || (ownQuestion ? [{ angle: "neutraal" as Angle, title: question }, ...newsTitles(d.subject, d.impact, d.service, d.regions).filter(o => o.angle !== "neutraal")] : newsTitles(d.subject, d.impact, d.service, d.regions))
  const angle = ownQuestion ? "neutraal" : options.find(o => o.angle === defaultAngle(d.impact))?.angle || options[0].angle
  const cov = d.coveredBy?.path ? d.coveredBy : null
  const warnPage = d.assessment?.decision === "bijwerken" && d.assessment.warning && pageExists && d.service !== SCAN_SERVICE ? page : null
  const advice = warnPage ? "bijwerken" : ovAdvice && ovAdvice !== "nieuw" ? ovAdvice : same?.path || theme?.path || cov ? "bijwerken" : d.advice || "nieuw"
  const target = warnPage || (ovPage && ovAdvice !== "nieuw" ? ovPage : null) || same?.path || theme?.path || (cov ? cov.path : (d.targetPage !== undefined ? d.targetPage : pageExists ? page : null))
  const notes: string[] = []
  if (ovHit) notes.push(`${ACTION_META[ovHit.action].label}: ${ovHit.motivation}`)
  if (same) notes.push(`Dezelfde hoofdvraag wordt al beantwoord in "${same.title}"${same.path ? ` (${same.path})` : ""}: vul die pagina aan in plaats van een nieuw artikel.`)
  if (d.coveredBy) notes.push(`${coverageText(d.coveredBy)}${cov ? "" : " Controleer of dit daar al in staat voordat je iets nieuws maakt."}`)
  if (theme) notes.push(`Er staat al een artikel over dit thema: "${theme.title}"${theme.path ? ` (${theme.path})` : ""}. Werk dat bij in plaats van een tweede artikel te schrijven; alleen een eigen artikel als de vraag daar niet in past.`)
  if (warnPage) notes.push(`Voeg een korte waarschuwing toe aan ${warnPage}; een los nieuwsartikel is niet nodig.`)
  if (advice === "bijwerken" && !same && !theme && !warnPage && !ovHit) notes.push(`Werk ${target} bij in plaats van een nieuwe pagina te maken${!cov && d.adviceReason ? `: ${d.adviceReason}` : ""}. Een los artikel alleen als het onderwerp daar niet past; anders gaan eigen pagina's met elkaar concurreren.`)
  else if (advice === "nieuw" && !ovHit) notes.push(pageExists && d.service !== SCAN_SERVICE ? `Nieuw artikel. Link vanuit het artikel naar ${page}, zodat beide niet om dezelfde zoekwoorden concurreren.` : "Nieuw artikel: er is geen bestaande pagina die deze vraag beantwoordt.")
  if (advice === "nieuw" && d.adviceReason) notes.push(d.adviceReason)
  if (advice === "nieuw" && !ctx.hasArticles) notes.push("De site heeft nog geen blog- of nieuwssectie. Vraag de websitebouwer daar een plek voor te maken (bijvoorbeeld /kennis/… of /nieuws/…).")
  const rn = regionNote(d.regions, capacity)
  if (rn) notes.push(rn)
  const scanPart = scored.parts.find(p => p.label === "Kans op energiescanaanvraag")!
  const fitPart = scored.parts.find(p => p.label === "Aansluiting op Gijs")!
  // Harde relevantiecontrole (nieuws en zoekvragen; niet bij eigen controles van de site of handmatige ideeën)
  const ownCheck = d.fingerprint.startsWith("actueel:") || d.origin === "handmatig"
  const srcItem = news ? d.sources.find(x => x.reliability !== "eigen-data") : null
  const gate = ownCheck ? null : relevanceGate(
    srcItem ? { title: srcItem.title, summary: d.summary } : { title: [question, ...kw.filter(k => k.relevance === "direct").slice(0, 5).map(k => k.query)].join(". "), summary: d.summary },
    { title: d.titleOverride?.[0]?.title || question, question, kind, fit: fitPart.points },
    { fromSearch: !srcItem })
  const demandPart = scored.parts.find(p => p.label === "Zoekvraag (gemeten)")!, growPart = scored.parts.find(p => p.label === "Groeipotentieel")!
  const searchPts = demandPart.points + growPart.points
  const evidence: string[] = [
    ...(demand ? [`Gemeten: ${demand.toLocaleString("nl-NL")} vertoningen op ${direct.length} direct relevante ${direct.length === 1 ? "zoekwoord" : "zoekwoorden"} (28 dagen), vooral "${direct[0].query}".`] : ["Geen gemeten zoekvraag op direct relevante zoekwoorden."]),
    ...(growPart.basis === "gemeten" && growPart.points ? [growPart.why] : []),
    ...(demandIndirect ? [`Context (telt niet mee): ${demandIndirect.toLocaleString("nl-NL")} vertoningen op ${indirect.length} verwante zoekwoorden.`] : []),
    ...d.sources.filter(s => s.reliability !== "eigen-data").slice(0, 3).map(s => `Bron: ${s.publisher}${s.date ? `, ${nlDate(s.date)}` : ""}: ${s.title}`),
    ...(d.evidence || []),
    ...(growPart.basis === "aangenomen" && growPart.points ? [`Beredeneerd (geen meting): ${potential.join("; ")}.`] : []),
  ]
  const uncertainty: string[] = []
  if (!demand) uncertainty.push("Geen gemeten zoekvraag: of er genoeg mensen op zoeken is onbekend.")
  else if (scored.proof !== "voldoende") uncertainty.push(`Minder dan ${MIN_DIRECT_IMPRESSIONS} vertoningen op direct relevante zoekwoorden: te weinig om op te bouwen.`)
  if (!demand && demandIndirect) uncertainty.push("Er is alleen vraag naar verwante onderwerpen; dat zegt weinig over precies deze vraag.")
  if (d.assessment?.proposal) uncertainty.push("De regel of subsidie is nog een voorstel, geen besluit.")
  if (kind === "E") uncertainty.push("Bedragen, voorwaarden en ingangsdatum controleren bij de oorspronkelijke bron.")
  uncertainty.push("Of dit tot energiescanaanvragen leidt, is een aanname: er zijn nog geen conversiecijfers per onderwerp.")
  if (d.origin === "groei") uncertainty.push("De groei van het artikel is een vroeg signaal, geen structurele prestatie.")
  const insight: Insight = {
    question, kind, why: WHY[kind](focus.concepts.filter(c => !["kosten", "subsidie"].includes(c) || kind === "C" || kind === "E")),
    evidence, fit: fitPart.why,
    existing: ovHit ? `${LEVEL_LABEL[ovHit.level]}: ${ovHit.motivation}` : same ? `Ja: "${same.title}"${same.path ? ` (${same.path})` : ""} beantwoordt dezelfde hoofdvraag.` : theme ? `Deels: "${theme.title}"${theme.path ? ` (${theme.path})` : ""} gaat over hetzelfde thema; vul die aan.` : d.coveredBy ? coverageText(d.coveredBy) : warnPage ? `De dienstpagina ${warnPage} is de plek voor deze waarschuwing.` : advice === "bijwerken" && target ? `Bestaande pagina ${target} kan dit dragen.` : "Geen bestaande pagina met dezelfde hoofdvraag gevonden.",
    uncertainty, demandDirect: demand, demandIndirect, proof: scored.proof,
    measuredShare: searchPts ? (demandPart.points + (growPart.basis === "gemeten" ? growPart.points : 0)) / searchPts : 0,
    concepts: focus.concepts,
    overlap: ov,
    // Hoofdzoekvraag en varianten met dezelfde intentie (alleen direct relevante zoekwoorden)
    mainQuery: direct[0] ? { query: direct[0].query, impressions: direct[0].impressions } : null,
    variants: direct.slice(1).map(k => k.query),
    // Waarop rust de score: gemeten data, afleiding of aanname (aandeel van de punten)
    basisShare: (() => { const tot = scored.parts.reduce((s, p) => s + p.points, 0) || 1; const by = (b: string) => Math.round((scored.parts.filter(p => p.basis === b).reduce((s, p) => s + p.points, 0) / tot) * 100); return { gemeten: by("gemeten"), afgeleid: by("afgeleid"), aangenomen: by("aangenomen") } })(),
    // Relevantie van de klantvraag (los van de vraag of er nieuwe content nodig is)
    relevance: { points: scored.parts.filter(p => ["Klantprobleem of informatiebehoefte", "Aansluiting op Gijs", "Zoekvraag (gemeten)", "Groeipotentieel", "Kans op energiescanaanvraag"].includes(p.label)).reduce((s, p) => s + p.points, 0), max: 80 },
  }
  const effortKind = advice === "bijwerken" ? "middel" : /uitgebreid|kennisartikel|vergelijking|stappenplan/i.test(format) ? "groot" : "middel"

  const row = {
    fingerprint: d.fingerprint,
    origin: d.origin,
    status: capacity === "niet-beschikbaar" ? "later" : "nieuw",
    title: (options.find(o => o.angle === angle) || options[0]).title,
    title_options: options,
    summary: d.summary.slice(0, 600),
    why_now: d.whyNow,
    audience: `Particuliere woningeigenaren${d.service && d.service !== SCAN_SERVICE ? ` die nadenken over ${serviceLabel(d.service)}` : " die willen verduurzamen"}${d.regions.length ? ` in ${listNl(d.regions.map(provinceName))}` : ""}`,
    service: d.service,
    regions: d.regions,
    intent: CATEGORY_META[kind].label,
    angle,
    format,
    advice,
    advice_note: notes.join(" "),
    target_page: target,
    covered_by: d.coveredBy || null,
    related_pages: [...new Set([target, pageExists ? page : null, "/subsidiecheck"].filter(Boolean) as string[])],
    keywords: kw,
    sources: d.sources,
    impact: d.impact,
    shelf_life: format === "Actueel nieuwsartikel" || format === "Kort nieuwsbericht" ? "actueel" : "evergreen",
    goal: format === "Actueel nieuwsartikel"
      ? "Als eerste een betrouwbare, begrijpelijke uitleg bieden (bereik en autoriteit) en lezers doorleiden naar de energiescan."
      : advice === "bijwerken" ? "De bestaande pagina laten scoren op de vragen die mensen nu stellen, zonder een concurrerende nieuwe pagina."
      : "Organisch verkeer op informatieve zoekvragen binnenhalen en lezers doorleiden naar de passende dienst.",
    cta: ctaFor(d.service, capacity, d.regions),
    commercial_value: `${scanPart.points >= 12 ? "Hoog" : scanPart.points >= 7 ? "Middel" : "Laag"} (aanname): ${scanPart.why.replace(/ \(Aanname.*$/, "")}`,
    reach_value: demand >= 300 ? "Hoog" : demand >= 50 ? "Middel" : demand > 0 ? "Laag" : "Onbekend (niet gemeten)",
    risks: risksFor(d.impact, d.reliability, d.sources.some(s => s.firstSeen)),
    score: scored.score,
    score_parts: [...scored.parts, ...scored.factors.map(f => ({ label: "Correctie", points: 0, max: 0, why: f }))],
    priority: scored.score >= 75 || (scored.score >= 65 && effortKind !== "groot") ? "hoog" : scored.score >= 45 || (scored.score >= 40 && advice === "bijwerken") ? "middel" : "laag",
    score_model: SCORE_MODEL,
    insight: { ...insight, gate },
  }
  const idea = { ...row, original: { ...row, version: CONTENT_MODEL_VERSION } }
  // Relevantiecontrole niet geslaagd: geen kans (met de reden)
  if (gate && !gate.passed) return { ...idea, issues: [`Relevantiecontrole: ${gate.reason}`], gateFailed: gate }
  // Automatische controle: een inconsistent voorstel wordt niet opgeslagen
  const issues = consistencyIssues(idea as any)
  return issues.length ? { ...idea, issues } : idea
}

// ── Kansen uit actualiteiten ────────────────────────────────────────────────

export function newsDraft(i: Item & { services: string[]; impact: Impact; regions: string[]; reason?: string | null; assessment?: NewsAssessment | null }, src: { publisher: string; reliability: Reliability }, ctx: Ctx, origin: "actualiteit" | "trend" = "actualiteit"): Draft {
  const ref: SourceRef = { title: i.title, url: i.url, publisher: src.publisher, date: i.published, reliability: src.reliability, firstSeen: i.firstSeen }
  let service = i.services.find(s => s !== SCAN_SERVICE) || i.services[0] || null
  // Stroomnetnieuws zonder specifieke dienst: de warmtepomp is de keuze die het meest geraakt wordt
  if (i.impact === "net" && service === SCAN_SERVICE && ctx.services.includes("warmtepomp")) service = "warmtepomp"
  const a = i.assessment || assessNews(i.title, i.summary)
  return {
    fingerprint: `nieuws:${i.url}`,
    origin,
    subject: i.title,
    summary: i.summary,
    // Concreet: wat er gebeurde en welke vraag van de woningeigenaar daarbij hoort (geen standaardzin)
    whyNow: `${origin === "trend" && i.reason ? `${i.reason} ` : ""}${src.publisher} publiceerde op ${nlDate(i.published)}: "${i.title}". ${a.question ? `De vraag die dit oproept: ${a.question}` : a.reasons[0] || ""}${a.proposal ? " Let op: het gaat (nog) om een voorstel." : ""}`,
    service, impact: i.impact, regions: i.regions,
    sources: [ref], ageDays: ageOf(i.published), reliability: src.reliability, keywords: [],
    question: a.question || undefined, kind: a.kind, assessment: a,
  }
}

// ── Kansen uit zoekdata ─────────────────────────────────────────────────────
// Per dienst en per soort vraag één voorstel, zodat de zoekwoorden echt bij elkaar horen.

export function searchDrafts(ctx: Ctx): Draft[] {
  const month = new Date().toISOString().slice(0, 7)
  const drafts: Draft[] = []
  const specific = (q: string) => ctx.services.some(s => (SERVICE_TERMS[s] || [s]).some(t => q.includes(t)))
  for (const service of [...ctx.services, SCAN_SERVICE]) {
    const all = topicKeywords(termsFor(service), ctx.queries, q => service === SCAN_SERVICE && specific(q))
      .filter(q => q.impressions >= 3 && (q.position === null || q.position > 7 || q.clicks === 0))
    const groups = new Map<SearchIntent, KeywordRef[]>()
    for (const q of all) groups.set(intentOf(q.query), [...(groups.get(intentOf(q.query)) || []), q])
    for (const [intent, qs] of groups) {
      const imp = sumImp(qs)
      if (imp < 30) continue
      const avgPos = qs.reduce((s, q) => s + (q.position || 0) * q.impressions, 0) / Math.max(1, imp)
      const clicks = qs.reduce((s, q) => s + q.clicks, 0)
      // Bestaande pagina eerst: een plaatspagina als de vraag vooral over één plaats gaat, anders de dienstpagina
      const byPlace = new Map<string, { p: Place; imp: number }>()
      qs.forEach(q => { const p = placeIn(q.query, ctx.places); if (p) byPlace.set(p.path, { p, imp: (byPlace.get(p.path)?.imp || 0) + q.impressions }) })
      const topPlace = [...byPlace.values()].sort((a, b) => b.imp - a.imp)[0]
      const localShare = topPlace ? topPlace.imp / imp : 0
      const servicePageExists = service !== SCAN_SERVICE && ctx.services.includes(service)
      let targetPage: string | null = null, adviceReason = ""
      if (topPlace && localShare >= 0.6) { targetPage = topPlace.p.path; adviceReason = `${Math.round(localShare * 100)}% van deze zoekvraag gaat over ${topPlace.p.name} en daar is al een pagina voor` }
      else if (servicePageExists) { targetPage = servicePage(service); adviceReason = `de dienstpagina staat al voor ${serviceLabel(service)} en kan een sectie over ${INTENT_LABEL[intent]} dragen` }
      const place = topPlace && localShare >= 0.6 ? topPlace.p.name : null
      if (!targetPage && byPlace.size >= 2) adviceReason = `De vragen komen uit meerdere plaatsen (${[...byPlace.values()].sort((a, b) => b.imp - a.imp).slice(0, 4).map(x => x.p.name).join(", ")}): één algemeen artikel, en op die plaatspagina's een korte alinea met een link ernaartoe.`
      const name = serviceLabel(service)
      const top = qs.slice(0, 3).map(q => `"${q.query}"`).join(", ")
      drafts.push({
        fingerprint: `zoek:${service}:${intent}:${month}`,
        origin: "zoekdata",
        subject: `${INTENT_LABEL[intent]} – ${name}`,
        summary: `${qs.length} informatieve ${qs.length === 1 ? "zoekvraag" : "zoekvragen"} over ${INTENT_LABEL[intent]} (${name}), samen ${imp.toLocaleString("nl-NL")} vertoningen in 28 dagen. Belangrijkste: ${top}.`,
        whyNow: `Mensen zoeken nu al naar ${INTENT_LABEL[intent]} rond ${name}: ${imp.toLocaleString("nl-NL")} vertoningen in 28 dagen, maar Gijs staat gemiddeld op positie ${avgPos.toFixed(1).replace(".", ",")} en krijgt ${clicks} ${clicks === 1 ? "klik" : "klikken"}. Er is vraag zonder goed antwoord op de site.`,
        service,
        impact: intent === "subsidie" ? "subsidie" : intent === "kosten" ? "kosten" : "advies",
        regions: [...new Set(qs.flatMap(q => regionsIn(q.query)).concat(place ? Object.entries(PROVINCES).filter(([prov]) => topPlace!.p.path.includes(`/${prov}/`)).map(([prov]) => prov) : []))],
        sources: [{ title: `Search Console: ${qs.length} zoekvragen over ${INTENT_LABEL[intent]} (${name})`, publisher: "Google Search Console", date: new Date().toISOString(), reliability: "eigen-data" }],
        ageDays: null, reliability: "eigen-data", keywords: qs,
        advice: targetPage ? "bijwerken" : "nieuw",
        targetPage, adviceReason,
        format: targetPage ? "Update bestaande pagina" : intent === "keuze" ? "Vergelijking" : "Uitgebreid kennisartikel",
        titleOverride: searchTitles(service, intent, qs.map(q => q.query).join(" "), place),
      })
    }
  }
  return drafts
}

// ── Seizoenskalender ────────────────────────────────────────────────────────
// Alleen het moment, geen feiten: bedragen en regels komen uit de briefing-bronnen.
// "terms" bepalen welke zoekvragen als bewijs voor dit seizoensonderwerp tellen.

const SEASONS: { key: string; months: number[]; service: string; subject: string; why: string; impact: Impact; terms: string[]; titles: { angle: Angle; title: string }[] }[] = [
  { key: "koud-huis", months: [9, 10, 11, 0], service: "spouwmuurisolatie", impact: "kosten", subject: "Koud huis in de winter", terms: ["spouwmuur", "tocht", "koud", "koude muur", "graden"],
    why: "De stookperiode begint. Huiseigenaren merken tocht, koude muren en een hoge rekening, en zoeken nu naar oplossingen.",
    titles: [{ angle: "probleemgericht", title: "Waarom blijft je huis koud ondanks een hoge energierekening?" }, { angle: "positief", title: "Warmer wonen deze winter: de isolatie die het meeste oplevert" }, { angle: "neutraal", title: "Isoleren voor de winter: waar begin je?" }] },
  { key: "vocht-schimmel", months: [10, 11, 0, 1], service: "vloerisolatie", impact: "advies", subject: "Vocht en schimmel na isoleren", terms: ["vocht", "schimmel", "condens", "ventil", "kruipruimte"],
    why: "In de natte wintermaanden zoeken mensen naar vocht- en schimmelproblemen, vaak na of rond isolatiewerk.",
    titles: [{ angle: "probleemgericht", title: "Deze isolatiefouten veroorzaken vocht en schimmel" }, { angle: "neutraal", title: "Isoleren zonder vochtproblemen: zo doe je het goed" }] },
  { key: "subsidie-jaarwissel", months: [10, 11], service: SCAN_SERVICE, impact: "subsidie", subject: "Subsidie rond de jaarwisseling", terms: ["subsidie", "isde", "warmtefonds"],
    why: "Rond de jaarwisseling veranderen subsidies en tarieven vaak. Mensen willen weten of ze moeten aanvragen vóór 1 januari of beter kunnen wachten.",
    titles: [{ angle: "probleemgericht", title: "Verduurzamen rond de jaarwisseling: nu doen of wachten?" }, { angle: "positief", title: "Subsidie voor je huis in het nieuwe jaar: zo pak je het aan" }] },
  { key: "zonnepanelen-voorjaar", months: [1, 2, 3], service: "zonnepanelen", impact: "kosten", subject: "Zonnepanelen in het voorjaar", terms: SERVICE_TERMS.zonnepanelen,
    why: "In het voorjaar stijgt de interesse in zonnepanelen; wie nu laat plaatsen, profiteert van de zonnigste maanden.",
    titles: [{ angle: "neutraal", title: "Zonnepanelen nemen dit voorjaar: wat leveren ze nog op?" }, { angle: "probleemgericht", title: "Waarom zonnepanelen alleen niet altijd genoeg zijn" }] },
  { key: "warmtepomp-najaar", months: [7, 8, 9], service: "warmtepomp", impact: "kosten", subject: "Warmtepomp voor de winter", terms: SERVICE_TERMS.warmtepomp,
    why: "Wie vóór de winter een warmtepomp wil, moet in de nazomer beslissen; installateurs raken in het najaar volgeboekt.",
    titles: [{ angle: "probleemgericht", title: "Is een warmtepomp nog wel rendabel?" }, { angle: "positief", title: "Voor de winter een warmtepomp: zo plan je het goed" }] },
]

export function seasonDrafts(ctx: Ctx): Draft[] {
  const now = new Date()
  const m = now.getMonth()
  return SEASONS.filter(s => s.months.includes(m) && (s.service === SCAN_SERVICE || ctx.services.includes(s.service))).map(s => ({
    fingerprint: `seizoen:${s.key}:${s.months[0] > m ? now.getFullYear() - 1 : now.getFullYear()}`,
    origin: "seizoen" as const,
    subject: s.subject, summary: s.why, whyNow: s.why,
    service: s.service, impact: s.impact, regions: [],
    sources: [{ title: "Seizoenskalender Gijs Intelligence", publisher: "Seizoenspatroon", date: now.toISOString(), reliability: "kalender" as const }],
    ageDays: null, reliability: "kalender" as const, titleOverride: s.titles,
    keywords: topicKeywords(s.terms, ctx.queries),
  }))
}

// Twee voorstellen die op grotendeels dezelfde zoekwoorden leunen, gaan met elkaar concurreren.
export function keywordOverlap(a: KeywordRef[], b: KeywordRef[]): number {
  if (!a.length) return 0
  const set = new Set(b.map(k => k.query))
  return a.filter(k => set.has(k.query)).length / a.length
}
