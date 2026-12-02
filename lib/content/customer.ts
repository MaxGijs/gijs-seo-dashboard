// Klantvraag-analyse (pure functies, getest). Geen AI en geen betaalde API: vaste, uitlegbare regels.
//
// Uitgangspunt: een contentkans begint bij wat een particuliere woningeigenaar wil weten of waar hij
// tegenaan loopt, niet bij nieuws. Deze module bepaalt:
// 1. de onderwerpen ("concepten") in een tekst: maatregelen (spouwmuur, warmtepomp, EMS …) en thema's
//    (vocht, kosten, subsidie, salderen …);
// 2. het soort klantvraag (A–F) en of iets eigenlijk een reparatievraag of geen klantvraag is;
// 3. per zoekwoord of het direct, indirect of niet relevant is voor een voorstel (alleen direct telt);
// 4. hoe kritisch een nieuwsbericht moet worden beoordeeld (afwijzen, bestaande pagina bijwerken, relevant);
// 5. of twee voorstellen dezelfde hoofdvraag beantwoorden (voor dubbele content).

// ── Concepten ───────────────────────────────────────────────────────────────

export type ConceptKind = "maatregel" | "thema"
export interface Concept { id: string; label: string; kind: ConceptKind; re: RegExp; family?: string; service?: string }

const ISO = "isolatie"
export const CONCEPTS: Concept[] = [
  // Maatregelen (koppelen aan een dienst van Gijs)
  { id: "warmtepomp", label: "warmtepomp", kind: "maatregel", re: /warmtepomp|lucht[- ]water|bodemwarmte|all[- ]electric|hybride (cv[- ]?)?(ketel|pomp)/, family: "warmte", service: "warmtepomp" },
  { id: "cv-ketel", label: "cv-ketel", kind: "maatregel", re: /cv[- ]?ketel|gasketel|hr[- ]ketel|\bketel\b/, family: "warmte", service: "ketel" },
  { id: "vloerverwarming", label: "vloerverwarming", kind: "maatregel", re: /vloerverwarming/, family: "warmte", service: "vloerverwarming" },
  { id: "zonnepanelen", label: "zonnepanelen", kind: "maatregel", re: /zonnepane|zonne-energie|omvormer|pv[- ]panel/, family: "stroom", service: "zonnepanelen" },
  { id: "thuisbatterij", label: "thuisbatterij", kind: "maatregel", re: /thuisbatterij|thuisaccu|thuisopslag|batterij (thuis|in huis)|\bbatterij\b/, family: "stroom", service: "thuisbatterij" },
  { id: "ems", label: "energiemanagementsysteem (EMS)", kind: "maatregel", re: /\bh?ems\b|energiemanagement|energie[- ]management/, family: "stroom" },
  { id: "slimme-apparaten", label: "slimme apparaten", kind: "maatregel", re: /slimme? (apparat|stekker|wasmachine|thermostaat|laadpaal|meter)|slim (laden|apparaat|sturen)|smart home|domotica/, family: "stroom" },
  { id: "spouwmuur", label: "spouwmuurisolatie", kind: "maatregel", re: /spouw/, family: ISO, service: "spouwmuurisolatie" },
  { id: "dak", label: "dakisolatie", kind: "maatregel", re: /dakisol|dak (isoleren|van binnen)|zolder(vloer)? isol|zolder isoleren/, family: ISO, service: "dakisolatie" },
  { id: "vloer", label: "vloerisolatie", kind: "maatregel", re: /vloerisol|vloer isoleren|bodemisol|isoleren zonder kruipruimte|kruipluik/, family: ISO, service: "vloerisolatie" },
  { id: "glas", label: "isolatieglas", kind: "maatregel", re: /isolatieglas|glasisolatie|glas isoleren|isoleren (met )?glas|isoleer glas|hr\+\+|hr\+\+\+|triple glas|dubbel glas|enkel ?glas|beglazing|glas vervangen|isolerende ramen/, family: ISO, service: "isolatieglas" },
  { id: "kozijnen", label: "kozijnen", kind: "maatregel", re: /kozijn/, family: ISO, service: "kozijnen" },
  { id: ISO, label: "isolatie (algemeen)", kind: "maatregel", re: /isolat|isoleren|isoleer/, family: ISO },
  // Thema's (de vraag of het probleem)
  { id: "kruipruimte", label: "kruipruimte", kind: "thema", re: /kruipruimte/, family: ISO },
  { id: "vocht", label: "vocht en schimmel", kind: "thema", re: /vocht|schimmel|condens|beslagen|water in (de |mijn )?kruipruimte|natte? (muur|kruipruimte)/ },
  { id: "koud", label: "koud huis en comfort", kind: "thema", re: /koud|niet warm|warmer|tocht|graden|afkoel|warmteverlies|koude voeten/ },
  { id: "kosten", label: "kosten en besparing", kind: "thema", re: /kost|prijs|bespa[ar]|terugverdien|rendabel|rendement|geld waard|scheelt (het|je)|opbrengst|wat levert/ },
  { id: "subsidie", label: "subsidie", kind: "thema", re: /subsidie|isde|warmtefonds/ },
  { id: "salderen", label: "salderen", kind: "thema", re: /salder/, family: "stroom" },
  { id: "nettarieven", label: "nettarieven", kind: "thema", re: /nettarie|netbeheerkost|dynamisch (net)?tarie|capaciteitstarie|terugleverkost|terugleververgoeding|netbeheerder.{0,40}tarie|tarie.{0,30}netbeheerder/, family: "stroom" },
  { id: "stroomnet", label: "stroomnet", kind: "thema", re: /stroomnet|netcongestie|vol (stroom)?net|aansluiting (te )?verzwar|zwaardere aansluiting|verzwaren van (de|je|mijn) aansluiting/, family: "stroom" },
  { id: "stroomuitval", label: "stroomuitval en noodstroom", kind: "thema", re: /stroomuitval|stroomstoring|stroom (uit)?valt|valt de stroom uit|uitval van (de )?stroom|stroom bij uitval|bij (een )?(stroom)?uitval|zonder stroom|black-?out|noodstroom|back-?up ?stroom|eilandmodus|noodsituatie|denk vooruit/, family: "stroom" },
  { id: "energiescan", label: "energiescan en advies", kind: "thema", re: /energiescan|energieadvies|maatwerkadvies|energielabel|waar (moet ik )?begin|eerst(e stap)?/ },
  { id: "geluid", label: "geluid", kind: "thema", re: /geluid|lawaai|herrie|decibel/ },
  { id: "ruimte", label: "woningtype en ruimte", kind: "thema", re: /rijtjeshuis|tussenwoning|hoekwoning|kleine tuin|weinig ruimte|appartement|buitenunit|zonder kruipruimte/ },
  { id: "oud-huis", label: "oudere woning", kind: "thema", re: /oude? (woning|huis)|jaren ?['’]?(20|30|50|60|70)|monument|vooroorlogs/ },
]
const BY_ID = new Map(CONCEPTS.map(c => [c.id, c]))
export const conceptLabel = (id: string) => BY_ID.get(id)?.label || id
const ISO_SPECIFIC = new Set(["spouwmuur", "dak", "vloer", "glas", "kozijnen"])
// Thema's die een andere zoekintentie aangeven als het voorstel er niet over gaat
const INTENT_THEMES = ["kosten", "subsidie"]

const norm = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
const BRAND = /gijs|groen in je straat|groeninjestraat/

// ── Betekenis: wordt het woord in dezelfde betekenis gebruikt? ─────────────
// "In isolatie zitten" (gevangenis), "sociale isolatie", "een batterij aan maatregelen" of "de ketel" in een
// keuken: hetzelfde woord, een ander onderwerp. Zo'n woord telt dan niet als onderwerp van Gijs.
// Een woord dat wél in de woningbetekenis voorkomt (isolatie van het dak, de spouw, de woning) blijft tellen.
const HOME_CONTEXT = /woning|\bhuis\b|huizen|huiseigena|\bdak\b|daken|\bmuur|muren|gevel|spouw|\bvloer|kruipruimte|\bglas\b|beglazing|\braam\b|ramen|kozijn|zolder|isolatiemateriaal|isolatiewaarde|r-waarde|rc-waarde|warmteverlies|energiezuinig|energielabel|stookkosten|energierekening|na-isolatie|isolatiebedrijf|isoleren van|verduurzam|warmtepomp|zonnepane|isde|subsidie|bouwbesluit|renovatie|verbouw/
const WRONG_SENSE: { concept: string; re: RegExp; why: string }[] = [
  { concept: ISO, re: /(in|uit|naar|uit de|in de) isolatie\b|isolatiecel|isoleercel|isolatieafdeling|isolatiekamer|eenzaam|sociale isolatie|geisoleerd (geraakt|leven|van de buitenwereld)|(politieke|diplomatieke|internationale) isolatie|quarantaine|gevangen|gedetineerd|executie|advocat|strafrecht|celstraf|\btbs\b|psychiatr|isolatie van (rusland|china|iran|het land)|\bpatient/, why: "\"isolatie\" in de betekenis van afzondering (gevangenis, ziekenhuis, politiek of sociaal), niet woningisolatie" },
  { concept: "thuisbatterij", re: /batterij (aan|van) (maatregelen|vragen|tests|onderzoeken)|artillerie|accu van (de|je) (auto|telefoon)|telefoonbatterij|autobatterij/, why: "\"batterij\" in een andere betekenis dan een thuisbatterij" },
  { concept: "cv-ketel", re: /theeketel|waterkoker|stoomketel|heksenketel|ketelmuziek|ketelbrug/, why: "\"ketel\" in een andere betekenis dan een cv-ketel" },
  { concept: "ems", re: /\beems\b|ambulance|emergency|spoedeisende/, why: "\"EMS\" in een andere betekenis dan een energiemanagementsysteem" },
]
// Woorden die in deze tekst in een andere betekenis staan (met reden)
export function wrongSense(text: string): { concept: string; why: string }[] {
  const t = norm(text)
  const raw = CONCEPTS.filter(c => c.re.test(t)).map(c => c.id)
  // Woningcontext zonder het woord zelf mee te tellen ("isolatie" is geen woningcontext op zich)
  const home = HOME_CONTEXT.test(t.replace(/isolat\w*|isoleren|isoleer\w*/g, " "))
  return WRONG_SENSE.filter(w => raw.includes(w.concept) && w.re.test(t) && !(w.concept === "thuisbatterij" && /thuisbatterij|thuisaccu/.test(t)) && !(w.concept === ISO && home && !/gevangen|executie|advocat|strafrecht|celstraf|gedetineerd|quarantaine|eenzaam|sociale isolatie/.test(t)))
    .map(w => ({ concept: w.concept, why: w.why }))
}

export function conceptsIn(text: string): string[] {
  const t = norm(text)
  let out = CONCEPTS.filter(c => c.re.test(t)).map(c => c.id)
  // Woorden in een andere betekenis tellen niet als onderwerp
  if (t.length > 40) { const wrong = wrongSense(t).map(w => w.concept); if (wrong.length) out = out.filter(id => !wrong.includes(id)) }
  // "isolatie" algemeen alleen als er geen specifieke isolatievorm staat
  return out.some(id => ISO_SPECIFIC.has(id)) ? out.filter(id => id !== ISO) : out
}
const kindOf = (ids: string[], kind: ConceptKind) => ids.filter(id => BY_ID.get(id)?.kind === kind)
const familiesOf = (ids: string[]) => new Set(ids.map(id => BY_ID.get(id)?.family).filter(Boolean) as string[])
// Isolatie (algemeen) past bij elke specifieke isolatievorm en andersom
const measureMatch = (a: string, b: string) => a === b || (a === ISO && ISO_SPECIFIC.has(b)) || (b === ISO && ISO_SPECIFIC.has(a))

// ── Soort klantvraag ────────────────────────────────────────────────────────

export type Category = "A" | "B" | "C" | "D" | "E" | "F"
export type Kind = Category | "reparatie" | "nieuws" | "buiten"
export const CATEGORY_META: Record<Kind, { label: string; short: string }> = {
  A: { label: "Herkenbaar woningprobleem", short: "Probleem" },
  B: { label: "Geschiktheid van een maatregel", short: "Geschiktheid" },
  C: { label: "Kosten, besparing en rendement", short: "Kosten" },
  D: { label: "Vergelijking of keuze", short: "Keuze" },
  E: { label: "Nieuwe regels, subsidies of ontwikkelingen", short: "Regels en subsidie" },
  F: { label: "Praktische uitvoering", short: "Uitvoering" },
  reparatie: { label: "Reparatievraag (geen verduurzamingsvraag)", short: "Reparatie" },
  nieuws: { label: "Nieuws zonder duidelijke klantvraag", short: "Alleen nieuws" },
  buiten: { label: "Buiten de dienstverlening van Gijs", short: "Buiten Gijs" },
}

const RE = {
  A: /waarom (blijft|is|wordt|heb|krijg|voelt|zijn)|koude? (huis|voeten|vloer|muur|muren|kamer)|(huis|woning|kamer) (wordt|blijft) (niet warm|koud)|niet warm|tocht|vocht|schimmel|condens|beslagen|afkoel|koelt snel|warmteverlies|stookkosten|hoge (energie)?rekening|water in (de |mijn )?kruipruimte|muffe? lucht/,
  B: /geschikt|(heb|heeft|hebben) (je|ik|we|u)? ?.{0,40}nodig|is (een|het|mijn) .{0,40}nodig|nodig (als|bij|voor|om)|(heeft|heb) .{0,30}\bzin\b|zin (als|bij|voor|met)|wat (heb|moet) (je|ik) (in huis|klaar)|past (dit|het)? ?bij|(kun|kan) (je|ik|een|mijn) .{0,40}(isoleren|isolatie|plaatsen|installeren|leggen|vervangen|in een|op een|zonder|met een|bij een)|is (mijn|een|het) .{0,30}(mogelijk|geschikt)|mag (ik|je)|zonder kruipruimte|in een (rijtjeshuis|oude woning|appartement)|rijtjeshuis|oude woning|van binnenuit|iets voor (een|mijn|ons)|(werkt|kan) .{0,30} (in|bij|op) (een|mijn) (appartement|rijtjeshuis|jaren 30|oud|plat dak)|in een appartement/,
  C: /kost|prijs|bespa[ar]|terugverdien|rendabel|rendement|geld waard|scheelt|opbrengst|wat levert/,
  D: /\bbeste\b|\bof\b.{2,40}\?|\bvs\.?\b|versus|verschil|vergelijk|welke (eerst|maatregel|kiezen|is beter|beste)|wat (eerst|is beter)|beste keuze|eerste stap|waar (moet ik )?begin/,
  E: /subsidie|isde|warmtefonds|salder|nettarie|regel|wet\b|wetgeving|verplicht|verbod|norm\b|vanaf 20\d\d|per 20\d\d|in 20\d\d|nieuwe|kabinet|ems\b|slimme/,
  F: /hoe (wordt|werkt|plaats|breng|gaat|lang duurt)|aanbreng|plaatsen|installeren|installatie|tijdens|stappenplan|stappen|wat gebeurt er|waar plaats|onderhoud|zelf (doen|isoleren)/,
}
// Storing of kapot: mensen zoeken een monteur, geen verduurzamingsadvies
const REPAIR = /storing|kapot|defect|reparatie|repareren|monteur|\blekt\b|\blekkage|doet het niet|bevroren|\bvorst(schade)?\b|uitgevallen|foutcode|\bdruk (te )?laag/
const REPAIR_OBJECT = /cv[- ]?ketel|ketel|leiding|radiator|boiler|warmtepomp|omvormer/

// Standaardvragen die het systeem zelf achter een nieuwskop zet: geen echte klantvraag
export const GENERIC_SUFFIX = /:\s*(moet je nu iets doen|wat betekent dit voor j(ou|e)( huis)?|wat kost het jou|dit verandert er|wat nu)\?$/i
const QUESTION_FORM = /\?\s*$|^(wat|hoe|waarom|wanneer|welke|welk|hoeveel|kan|kun|is|zijn|moet|heb|heeft|wordt|mag|waar|wil)\b/
const OUTAGE = /stroomstoring|stroomuitval|stroom (uit)?valt|valt de stroom uit|uitval van (de )?stroom/g
const PROBLEM_THEMES = ["vocht", "koud", "geluid", "kruipruimte", "stroomuitval"]
export function classify(text: string): { kind: Kind; all: Category[] } {
  const t = norm(text)
  const tr = t.replace(OUTAGE, " ")   // stroomuitval op het net is geen storing aan een installatie
  if (REPAIR.test(tr) && REPAIR_OBJECT.test(tr) && !/vervang|nieuwe|kiezen|overstap|in plaats van/.test(tr)) return { kind: "reparatie", all: [] }
  const all = (["A", "B", "C", "D", "E", "F"] as Category[]).filter(k => RE[k].test(t))
  // Volgorde = prioriteit: een probleem gaat voor geschiktheid, dat voor kosten, enzovoort
  if (all.length) return { kind: all[0], all }
  // Geen patroon, maar wel een echte vraag over een onderwerp van de woning: dan is het geen "nieuws".
  // Soort afleiden uit het onderwerp (probleem → A, kosten → C, regels → E, maatregel → B).
  const raw = text.trim()
  const c = conceptsIn(t)
  if (c.length && !GENERIC_SUFFIX.test(raw) && QUESTION_FORM.test(norm(raw))) {
    const k: Category = c.some(x => PROBLEM_THEMES.includes(x)) ? "A" : c.includes("kosten") ? "C" : c.some(x => ["subsidie", "salderen", "nettarieven"].includes(x)) ? "E" : "B"
    return { kind: k, all: [k] }
  }
  return { kind: "nieuws", all: [] }
}

// Is dit een echte klantvraag (niet een standaardzin van het systeem achter een nieuwskop)?
export const isCustomerQuestion = (title: string) => /\?\s*$/.test(title.trim()) && !GENERIC_SUFFIX.test(title.trim())

// ── Zoekwoordrelevantie ─────────────────────────────────────────────────────

export type Relevance = "direct" | "indirect" | "niet"
export interface Focus { concepts: string[]; aspects?: string[]; place?: boolean }

// ── Informatiebehoefte (wat wil de woningeigenaar precies weten?) ──────────
// Twee vragen over dezelfde maatregel zijn niet dezelfde vraag als de informatiebehoefte verschilt:
// "Wat kost spouwmuurisolatie?" (kosten) is iets anders dan "Hoeveel graden scheelt spouwmuurisolatie?" (effect).
export const ASPECTS: { id: string; label: string; re: RegExp }[] = [
  { id: "kosten", label: "kosten en prijs", re: /\bkost|prijs|tarief|goedkoo|\bduur\b|investering|per m2|per vierkante|\beuro\b/ },
  { id: "besparing", label: "besparing en terugverdientijd", re: /bespa|terugverdien|rendab|rendement|opbrengst|levert .{0,12}op|geld waard|\bloont|\blonen\b/ },
  { id: "effect", label: "effect op temperatuur en comfort", re: /hoeveel graden|graden (warmer|verschil|scheelt)|scheelt|warmer worden|comfortabeler|effect van|verschil (merk|voel)/ },
  { id: "symptoom", label: "probleem of symptoom in huis", re: /condens|\bijs\b|ijsbloem|beslagen|schimmel|vocht|tocht|blijft .{0,20}koud|(huis|woning|kamer|vloer|muur|muren|voeten) .{0,12}koud|koud (in|aan) (huis|de)|koude (vloer|muur|muren|voeten|woning)|\bnat(te)?\b|\blekt\b|warmteverlies|muffe?\b/ },
  { id: "geschikt", label: "geschiktheid voor de woning", re: /geschikt|past (dit|het|een)? ?bij|mogelijk (in|bij|zonder)|in een (rijtjeshuis|appartement|oud|jaren|hoekwoning|tussenwoning)|\bnodig\b|zin (als|bij|met)|zonder (kruipruimte|spouw|buitenunit)/ },
  { id: "vergelijking", label: "vergelijking of keuze", re: /\bbeste\b|^welke?\b|welke? (soort|materiaal|type|kies)|\bvs\b|versus|verschil tussen|of (een )?(volledig|all[- ]?electric|hybride|triple|hr\+\+|warmtepomp|cv)|welke (soort|is beter|kiezen)|beter dan|\bkiezen\b|\bkeuze\b|hybride of/ },
  { id: "werking", label: "uitleg en werking", re: /^(wat is|wat zijn)\b|hoe werkt|\bwerking\b|betekenis|wat betekent|uitleg/ },
  { id: "uitvoering", label: "uitvoering en installatie", re: /plaatsen|installatie|installeren|aanleggen|hoe lang duurt|stappenplan|laten (plaatsen|aanleggen|isoleren|installeren)|zelf (doen|isoleren|plaatsen)|aanbrengen|vergunning/ },
  { id: "regels", label: "regels en subsidie", re: /subsidie|\bisde\b|regeling|verplicht|\bwet\b|regels|salder/ },
  { id: "risico", label: "risico's en nadelen", re: /risico|nadeel|nadelen|gevaar|schade|problemen met|uf-schuim|asbest/ },
  { id: "onderhoud", label: "onderhoud en levensduur", re: /onderhoud|levensduur|gaat .{0,10}mee|schoonmaken/ },
]
// Zoekt een bedrijf of dienst, geen antwoord (commerciële of locatie-intentie)
export const PROVIDER = /bedrijf|bedrijven|installateur|aannemer|specialist|in de buurt|offerte|website|vacature|werken bij|monteur/
export const aspectsOf = (text: string) => { const t = norm(text); return ASPECTS.filter(a => a.re.test(t)).map(a => a.id) }
export const aspectLabel = (id: string) => ASPECTS.find(a => a.id === id)?.label || id

// De hoofdonderwerpen van een voorstel: uit de titel, aangevuld met het onderwerp als de titel weinig zegt
export function focusOf(title: string, subject?: string | null): Focus {
  const fromTitle = conceptsIn(title)
  const meaningful = fromTitle.filter(id => !INTENT_THEMES.includes(id))
  return { concepts: meaningful.length ? fromTitle : [...new Set([...fromTitle, ...conceptsIn(subject || "")])], aspects: aspectsOf(title) }
}

export function keywordRelevance(query: string, focus: Focus, isPlace?: (q: string) => boolean): { relevance: Relevance; why: string } {
  const q = norm(query)
  if (BRAND.test(q)) return { relevance: "niet", why: "Merknaam: zegt niets over vraag naar dit onderwerp." }
  const qc = conceptsIn(q), ic = focus.concepts
  if (!ic.length) return { relevance: "niet", why: "Het voorstel heeft geen herkenbaar onderwerp om zoekwoorden aan te koppelen." }
  if (!qc.length) return { relevance: "niet", why: "Geen onderwerp van het voorstel in dit zoekwoord." }
  // Iemand zoekt een bedrijf of een plaats: andere zoekintentie dan een antwoord op deze vraag
  if (PROVIDER.test(q)) return { relevance: "niet", why: "Zoekt een bedrijf of dienst (commerciële intentie), niet het antwoord op deze vraag." }
  if (!focus.place && isPlace?.(q)) return { relevance: "niet", why: "Plaatsgebonden zoekvraag: hoort bij de regiopagina, niet bij deze vraag." }
  const Mi = kindOf(ic, "maatregel"), Mq = kindOf(qc, "maatregel")
  const Ti = kindOf(ic, "thema").filter(t => !INTENT_THEMES.includes(t) || ic.includes(t)), Tq = kindOf(qc, "thema")
  const shared = qc.filter(c => ic.some(x => measureMatch(c, x)))
  const famShared = [...familiesOf(qc)].some(f => familiesOf(ic).has(f))
  const measureOk = !Mi.length ? true : Mq.some(m => Mi.some(x => measureMatch(m, x)))
  const measureConflict = Mi.length > 0 && Mq.length > 0 && !measureOk
  // Een andere dienst (dakisolatie bij een vraag over isolatieglas) is niet relevant; alleen een verwant thema is context
  // Andere dienst = beide noemen een maatregel die Gijs als eigen dienst levert, en die verschillen
  const svc = (ids: string[]) => ids.map(id => BY_ID.get(id)?.service).filter(Boolean) as string[]
  const specificConflict = svc(Mi).length > 0 && svc(Mq).length > 0 && !svc(Mq).some(x => svc(Mi).includes(x))
  if (!shared.length) return famShared && !specificConflict
    ? { relevance: "indirect", why: `Verwant onderwerp (${qc.map(conceptLabel).join(", ")}), maar niet de vraag van dit voorstel.` }
    : { relevance: "niet", why: `Gaat over ${qc.map(conceptLabel).join(", ")}, niet over ${ic.map(conceptLabel).join(", ")}.` }
  if (measureConflict) return famShared && !specificConflict
    ? { relevance: "indirect", why: `Andere maatregel (${Mq.map(conceptLabel).join(", ")}) binnen hetzelfde onderwerp.` }
    : { relevance: "niet", why: `Andere dienst: ${Mq.map(conceptLabel).join(", ")} in plaats van ${Mi.map(conceptLabel).join(", ")}.` }
  // Voorstel over een specifieke maatregel, zoekwoord alleen over "isolatie" in het algemeen: verwant, niet dezelfde vraag
  const specificMi = Mi.filter(m => m !== ISO)
  if (specificMi.length && !Mq.some(m => specificMi.includes(m)) && Mq.includes(ISO)) return { relevance: "indirect", why: `Algemeen over isolatie, niet specifiek over ${specificMi.map(conceptLabel).join(", ")}.` }
  // Voorstel over een maatregel, zoekwoord over het probleem in het algemeen (zonder maatregel): verwant
  if (specificMi.length && !Mq.length) return { relevance: "indirect", why: `Gaat over ${kindOf(qc, "thema").map(conceptLabel).join(", ") || "het onderwerp"} in het algemeen, niet over ${specificMi.map(conceptLabel).join(", ")}.` }
  // Voorstel over een probleem zonder maatregel, zoekwoord over één specifieke oplossing: verwant, niet dezelfde vraag
  if (!Mi.length && Mq.length && Ti.length) return { relevance: "indirect", why: `Gaat over een specifieke oplossing (${Mq.map(conceptLabel).join(", ")}); het voorstel gaat over het probleem zelf.` }
  // Thema's van het voorstel moeten terugkomen (bv. vocht bij "vochtige kruipruimte")
  // (of dezelfde informatiebehoefte: "ijs op dubbel glas" is hetzelfde symptoom als condens op het glas)
  const themeOk = !Ti.length || Tq.some(t => Ti.includes(t)) || aspectsOf(q).some(x => (focus.aspects || []).includes(x) && x === "symptoom")
  if (!themeOk) return { relevance: "indirect", why: `Zelfde maatregel, andere vraag (${Tq.length ? Tq.map(conceptLabel).join(", ") : "algemeen"}).` }
  // Kosten of subsidie in het zoekwoord, terwijl het voorstel daar niet over gaat: andere zoekintentie
  const otherIntent = Tq.filter(t => INTENT_THEMES.includes(t) && !ic.includes(t))
  if (otherIntent.length) return { relevance: "indirect", why: `Andere zoekintentie: ${otherIntent.map(conceptLabel).join(" en ")}.` }
  // Informatiebehoefte: zelfde onderwerp is niet genoeg, het zoekwoord moet dezelfde vraag stellen
  const ia = focus.aspects || [], qa = aspectsOf(q)
  if (ia.length && qa.length && !qa.some(a => ia.includes(a))) return { relevance: "indirect", why: `Zelfde onderwerp, andere informatiebehoefte: ${qa.map(aspectLabel).join(", ")} in plaats van ${ia.map(aspectLabel).join(", ")}.` }
  // Kaal zoekwoord ("warmtepomp rijtjeshuis") bij een specifieke vraag: zegt niet dat mensen precies dit willen weten.
  // Bij een uitleg-vraag ("wat is …") telt het algemene zoekwoord wel.
  if (ia.length && !ia.includes("werking") && !qa.length) return { relevance: "indirect", why: `Algemeen zoekwoord over ${shared.map(conceptLabel).join(", ")}; zegt niet dat mensen precies dit willen weten (${ia.map(aspectLabel).join(", ")}).` }
  return { relevance: "direct", why: `Zelfde vraag: ${shared.map(conceptLabel).join(", ")}${qa.length ? `, ${qa.filter(a => ia.includes(a)).map(aspectLabel).join(", ") || qa.map(aspectLabel).join(", ")}` : ""}.` }
}

export interface RatedKeyword { query: string; impressions: number; clicks: number; position: number | null; relevance?: Relevance; why?: string }
// Alle zoekwoorden beoordelen. Direct telt mee, indirect is context. Niet relevant wordt alleen bewaard als het
// zoekwoord er wel op lijkt (zelfde onderwerp of woord), zodat zichtbaar is waaróm het niet meetelt.
export function rateKeywords(queries: { query: string; impressions: number; clicks: number; position: number | null }[], focus: Focus, isPlace?: (q: string) => boolean, max = { direct: 25, indirect: 10, niet: 8 }): RatedKeyword[] {
  const out: RatedKeyword[] = []
  for (const k of queries) {
    const r = keywordRelevance(k.query, focus, isPlace)
    // Niet relevant: niet bewaren, niet tonen en nergens laten meetellen
    if (r.relevance !== "niet") out.push({ ...k, relevance: r.relevance, why: r.why })
  }
  const by = (rel: Relevance) => out.filter(k => k.relevance === rel).sort((a, b) => b.impressions - a.impressions)
  return [...by("direct").slice(0, max.direct), ...by("indirect").slice(0, max.indirect)]
}
// Alleen direct relevante zoekwoorden tellen mee (zonder beoordeling = oud model, telde alles)
export const isDirect = (k: { relevance?: string }) => !k.relevance || k.relevance === "direct"
export const directOnly = <T extends { relevance?: string }>(kw: T[]) => kw.filter(isDirect)
export const sumImpressions = (kw: { impressions: number }[]) => kw.reduce((s, k) => s + (k.impressions || 0), 0)

// ── Nieuws kritisch beoordelen ──────────────────────────────────────────────

export type NewsDecision = "relevant" | "bijwerken" | "afwijzen"
export interface NewsAssessment { decision: NewsDecision; reasons: string[]; kind: Kind; question: string | null; proposal: boolean; temporary: boolean; warning: boolean }

// Grootschalige projecten en infrastructuur: geen keuze of probleem van een particuliere woningeigenaar
const LARGE_SCALE = /zonnepark|zonneweide|windpark|windturbine|zonnecentrale|schiphol|vliegveld|luchthaven|piloten|verblind|energiecentrale|kerncentrale|waterstoffabriek|datacenter|hoogspanning|netbeheerder (investeert|legt aan)|energiebedrijf (boekt|maakt winst)|kwartaalcijfers|beurskoers/
const HOUSEHOLD = /woning|huis\b|huizen|huiseigena|woningeigena|thuis|particulier|consument|bewoner|huishoud/
const WARNING = /oplicht|misleid|\bnep\b|fraude|klachten|waarschuw|valse|onjuiste (terugverdien|belofte)|te mooi om waar/
const PROPOSAL = /voorstel|wetsvoorstel|kabinet wil|wil het kabinet|plan(nen)? (van|om)|overweegt|ambtelijk|consultatie|mogelijk (vanaf|per|in)|wordt onderzocht|verkenning|nog niet besloten/
const TEMPORARY = /vandaag|vanavond|morgen|deze week|dit weekend|storing|weerbericht|ijzel|sneeuw(val)?|hittegolf|file|tijdelijk/
const BUSINESS = /faillis|failliet|curator|claim|rechtszaak|aangeklaagd|overname|overgenomen|aandeelhouder|beursgang|reorganisatie|ontslagen|jaarcijfers/

// Concrete klantvraag bij een nieuwsbericht (alleen als het nieuws een keuze of gevolg voor de eigenaar heeft)
export function newsQuestion(text: string, kind: Kind, concepts: string[]): string | null {
  const m = kindOf(concepts, "maatregel").filter(c => c !== ISO)
  const what = m.length ? conceptLabel(m[0]) : concepts.includes(ISO) ? "isolatie" : null
  if (WARNING.test(norm(text)) && what) return `Waar moet ik op letten als ik ${what === "thuisbatterij" ? "een thuisbatterij" : what === "warmtepomp" ? "een warmtepomp" : what} wil kopen?`
  if (concepts.includes("stroomuitval")) return m.includes("thuisbatterij") || /batterij/.test(norm(text)) ? "Heb je een thuisbatterij nodig als de stroom uitvalt?" : what ? `Wat doet ${["warmtepomp", "thuisbatterij"].includes(m[0]) ? "een " : ""}${what} als de stroom uitvalt?` : "Wat kun je als woningeigenaar doen bij stroomuitval?"
  if (concepts.includes("salderen")) return `Wat betekent het einde van salderen voor mij${concepts.includes("thuisbatterij") ? " en heeft een thuisbatterij dan zin" : concepts.includes("slimme-apparaten") ? " en helpen slimme apparaten" : ""}?`
  if (concepts.includes("nettarieven")) return "Wordt mijn energierekening hoger door de nieuwe nettarieven, en wat kan ik doen?"
  if (concepts.includes("subsidie") && what) return `Welke subsidie krijg ik voor ${["warmtepomp", "thuisbatterij", "cv-ketel"].includes(m[0]) ? "een " : ""}${what} en wat verandert er?`
  if (concepts.includes("subsidie")) return "Op welke subsidie heb ik recht als ik mijn huis verduurzaam, en wat verandert er?"
  if (concepts.includes("stroomnet") && /aansluiting (te )?verzwar|zwaardere aansluiting|verzwaren van/.test(norm(text))) return `Moet ik mijn stroomaansluiting verzwaren${what ? ` voor ${["warmtepomp", "thuisbatterij"].includes(m[0]) ? "een " : ""}${what}` : ""}?`
  if (concepts.includes("stroomnet")) return what ? `Kan ik nog ${["warmtepomp", "thuisbatterij"].includes(m[0]) ? "een " : ""}${what} nemen als het stroomnet vol is?` : "Kan ik nog verduurzamen als het stroomnet vol is?"
  if (kind === "E" && what) return `Wat verandert er voor mijn ${what} en moet ik nu iets doen?`
  if (kind === "C" && what) return `Wat kost ${what} nu en wat levert het op?`
  return null
}

export function assessNews(title: string, summary: string, existingAnswer?: string | null): NewsAssessment {
  const text = `${title} ${summary || ""}`
  const t = norm(text), head = norm(title)
  const concepts = conceptsIn(text)
  const { kind: k0 } = classify(text)
  const reasons: string[] = []
  const proposal = PROPOSAL.test(t)
  const temporary = TEMPORARY.test(head)
  const warning = WARNING.test(t)
  const base = { proposal, temporary, warning }
  if (k0 === "reparatie") return { ...base, decision: "afwijzen", kind: "reparatie", question: null, reasons: ["Reparatievraag: wie een storing of kapotte installatie heeft, zoekt directe reparatie, geen verduurzamingsadvies."] }
  if (LARGE_SCALE.test(t) && !HOUSEHOLD.test(head)) return { ...base, decision: "afwijzen", kind: "buiten", question: null, reasons: ["Gaat over een grootschalig project of infrastructuur, niet over een keuze of probleem van een particuliere woningeigenaar."] }
  if (BUSINESS.test(t) && !warning) return { ...base, decision: "afwijzen", kind: "buiten", question: null, reasons: ["Bedrijfsnieuws (faillissement, claim, overname): geen vraag van een woningeigenaar die Gijs kan beantwoorden."] }
  // Misleiding bij verduurzamen in het algemeen: hoort als waarschuwing bij bestaande uitleg, niet als los artikel
  if (warning && !concepts.length && /verduurzam/.test(t) && HOUSEHOLD.test(t))
    return { ...base, decision: "bijwerken", kind: "D", question: "Waar moet ik op letten als ik mijn huis wil verduurzamen?", reasons: ["Waarschuwing over misleiding bij verduurzamen: voeg een korte waarschuwing toe aan bestaande uitleg (bijvoorbeeld de energiescanpagina), geen los nieuwsartikel."] }
  if (!concepts.length) return { ...base, decision: "afwijzen", kind: "buiten", question: null, reasons: ["Geen isolatie, installatie of verduurzaming van een woning in het bericht."] }
  // Algemeen beleidsnieuws (begroting, kabinetsinvesteringen) zonder maatregel of gevolg voor huishoudens
  if (/prinsjesdag|miljoenennota|begroting|kabinet investeert|investeringen/.test(head) && !HOUSEHOLD.test(t) && !kindOf(concepts, "maatregel").length)
    return { ...base, decision: "afwijzen", kind: "nieuws", question: null, reasons: ["Algemeen beleidsnieuws zonder maatregel of concreet gevolg voor de woningeigenaar."] }
  const k1: Kind = k0 === "nieuws" && concepts.some(c => ["subsidie", "salderen", "nettarieven", "stroomnet"].includes(c)) ? "E" : k0
  // Een kop die zelf een klantvraag is, is de hoofdvraag; anders afleiden uit het bericht
  const question = (isCustomerQuestion(title) ? title.trim() : null) || newsQuestion(text, k1, concepts)
  // De soort volgt de hoofdvraag (niet losse woorden als "nieuwe" in het bericht)
  const kq = question ? classify(question).kind : null
  const kind: Kind = kq && !["nieuws", "reparatie", "buiten"].includes(kq) ? kq : k1
  if (warning && question) {
    reasons.push("Waarschuwing of misleiding rond een dienst van Gijs: hoort als waarschuwing op de bestaande dienstpagina, niet als los nieuwsartikel.")
    return { ...base, decision: "bijwerken", kind: "D", question, reasons }
  }
  if (existingAnswer) {
    reasons.push(`Er is al een pagina die deze vraag beantwoordt (${existingAnswer}): bijwerken in plaats van een nieuw artikel.`)
    return { ...base, decision: "bijwerken", kind, question, reasons }
  }
  if (!question) return { ...base, decision: "afwijzen", kind: "nieuws", question: null, reasons: ["Nieuws zonder concrete klantvraag: het bericht noemt een onderwerp van Gijs, maar geen keuze of gevolg voor de woningeigenaar."] }
  if (proposal) reasons.push("Het gaat (nog) om een voorstel of plan, geen vastgesteld besluit.")
  if (temporary) reasons.push("Tijdelijk nieuws: alleen zinvol als er een blijvende vraag achter zit.")
  reasons.push(`Klantvraag: ${question}`)
  return { ...base, decision: "relevant", kind, question, reasons }
}

// ── Klantvraag, aansluiting en hoofdvraag ───────────────────────────────────

const SOLUTIONS: Record<string, string[]> = {
  koud: ["spouwmuurisolatie", "vloerisolatie", "dakisolatie", "isolatieglas"],
  vocht: ["vloerisolatie (met bodemafsluiting)", "ventilatie-advies"],
  kruipruimte: ["vloerisolatie", "bodemafsluiting"],
  kosten: ["isolatie", "warmtepomp", "zonnepanelen"],
}

export function questionOf(title: string, kind: Kind, concepts: string[]): string {
  const t = title.trim()
  if (/\?$/.test(t)) return t.replace(/:\s*(moet je nu iets doen|wat betekent dit voor j(ou|e)( huis)?|wat kost het jou|dit verandert er)\?$/i, "?")
  return newsQuestion(t, kind, concepts) || `${t.replace(/[.:]+$/, "")}: wat moet ik als woningeigenaar weten?`
}

// Welke dienst van Gijs past, en waarom (concreet, geen standaardzin)
export function fitOf(kind: Kind, concepts: string[], service: string | null, serviceName: (s: string | null) => string): { points: number; text: string } {
  if (kind === "reparatie") return { points: 0, text: "Reparatie valt buiten de dienstverlening van Gijs (Gijs adviseert en begeleidt verduurzaming, geen storingsdienst)." }
  if (kind === "buiten") return { points: 0, text: "Valt buiten de dienstverlening van Gijs." }
  const measures = kindOf(concepts, "maatregel").filter(c => BY_ID.get(c)?.service)
  if (measures.length && service && service !== "energiescan") return { points: 20, text: `${serviceName(service)}: Gijs adviseert onafhankelijk en begeleidt de uitvoering.` }
  if (concepts.includes("ems") || concepts.includes("slimme-apparaten")) return { points: 12, text: "Raakt zonnepanelen en thuisbatterij; Gijs levert geen EMS of slimme apparaten zelf, wel advies over de samenhang." }
  const sol = [...new Set(concepts.flatMap(c => SOLUTIONS[c] || []))]
  if (sol.length && ["A", "B", "D"].includes(kind)) return { points: 16, text: `De oorzaak verschilt per woning: de energiescan bepaalt welke oplossing past (${sol.slice(0, 4).join(", ")}).` }
  if (concepts.length) return { points: 10, text: "Algemeen verduurzamingsonderwerp; past bij de energiescan als startpunt." }
  return { points: 0, text: "Geen dienst van Gijs herkend." }
}

// Kans op een relevante energiescanaanvraag (aanname, geen conversiedata per onderwerp)
export function scanChance(kind: Kind, concepts: string[]): { points: number; text: string } {
  switch (kind) {
    case "A": return { points: 13, text: "Een probleem in huis met een oorzaak die per woning verschilt: een energiescan is de logische volgende stap." }
    case "B": return { points: 13, text: "Of een maatregel past, hangt af van de woning: precies wat de energiescan vaststelt." }
    case "D": return { points: concepts.includes("energiescan") ? 12 : 10, text: "Iemand staat voor een keuze; advies op maat helpt kiezen." }
    case "C": return { points: 9, text: "Kostenvragen komen van mensen die overwegen te investeren; de besparing hangt af van de woning." }
    case "F": return { points: 7, text: "Praktische vraag van iemand die al verder is; minder vaak een scanaanvraag, wel een uitvoeringsvraag." }
    case "E": return { points: kindOf(concepts, "maatregel").length ? 6 : 4, text: "Regels en subsidies wekken interesse; alleen met een concrete keuze leidt dat tot een aanvraag." }
    case "nieuws": return { points: 2, text: "Geen klantvraag: een scanaanvraag ligt niet voor de hand." }
    default: return { points: 0, text: "Geen aansluiting op een energiescan." }
  }
}

// Zelfde hoofdvraag? Gedeelde algemene termen (zonnepanelen, warmtepomp) zijn niet genoeg.
export function sameMainQuestion(a: { title: string; subject?: string | null }, b: { title: string; subject?: string | null }): { same: boolean; related: boolean; why: string; differentGoal?: boolean } {
  const plainQ = (t: string) => norm(t).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()
  if (plainQ(a.title) && plainQ(a.title) === plainQ(b.title)) return { same: true, related: true, why: "Zelfde vraag." }
  const ca = focusOf(a.title, a.subject).concepts, cb = focusOf(b.title, b.subject).concepts
  const ka = classify(a.title).kind, kb = classify(b.title).kind
  // Een ander doel bij dezelfde maatregel is een andere hoofdvraag: thuisbatterij voor rendement ≠ voor noodstroom
  const ta = kindOf(ca, "thema"), tb = kindOf(cb, "thema")
  if (ta.length && tb.length && !ta.some(x => tb.includes(x))) {
    const shared = ca.filter(c => cb.includes(c))
    return { same: false, related: shared.length > 0, why: `${shared.length ? `Zelfde maatregel (${shared.map(conceptLabel).join(", ")}), maar` : "Ander onderwerp en"} een ander doel: ${ta.map(conceptLabel).join(", ")} tegenover ${tb.map(conceptLabel).join(", ")}.`, differentGoal: true }
  }
  const inter = ca.filter(c => cb.includes(c)), uni = new Set([...ca, ...cb])
  const j = uni.size ? inter.length / uni.size : 0
  // Brede maatregelen alleen zijn geen gedeelde hoofdvraag; een gedeeld thema (subsidie, vocht, EMS) wel
  const specific = inter.filter(c => !["zonnepanelen", "warmtepomp", ISO].includes(c))
  // Gedeeld thema (subsidie, vocht, EMS) is zelf de hoofdvraag; bij alleen gedeelde maatregelen moet ook het soort vraag gelijk zijn
  const sharedTheme = specific.some(c => BY_ID.get(c)?.kind === "thema" || c === "ems" || c === "slimme-apparaten")
  if (j >= 0.6 && specific.length && (sharedTheme || ka === kb || ka === "nieuws" || kb === "nieuws")) return { same: true, related: true, why: `Zelfde hoofdvraag: ${inter.map(conceptLabel).join(", ")}${ka === kb ? ` (${CATEGORY_META[ka].short.toLowerCase()})` : ""}.` }
  const related = inter.length > 0 || [...familiesOf(ca)].some(f => familiesOf(cb).has(f))
  return { same: false, related, why: related ? `Verwant (${[...new Set([...inter, ...[...familiesOf(ca)].filter(f => familiesOf(cb).has(f))])].map(conceptLabel).join(", ")}), maar een andere hoofdvraag.` : "Ander onderwerp." }
}

// Aanvullende vragen bij een groeiend kennisartikel (onderzoeksrichting, geen bewezen zoekvraag)
export const FOLLOW_UPS: Record<string, string[]> = {
  koud: ["Waarom blijft mijn vloer koud?", "Waarom heb ik koude voeten ondanks verwarming?", "Hoe voorkom ik tocht bij ramen en deuren?", "Mijn woning koelt snel af, wat kan ik eraan doen?"],
  kruipruimte: ["Wat als er water in mijn kruipruimte staat?", "Kun je isoleren zonder kruipruimte?", "Hoe ventileer ik mijn kruipruimte na isoleren?"],
  vocht: ["Hoe voorkom ik vochtproblemen na isolatie?", "Waarom ontstaat condens op mijn ramen?"],
  nettarieven: ["Wat kan ik doen om minder netkosten te betalen?", "Heeft een thuisbatterij zin met dynamische nettarieven?"],
  salderen: ["Thuisbatterij of meer zonnestroom zelf gebruiken?", "Wat levert zonnestroom nog op zonder salderen?"],
  warmtepomp: ["Hybride of volledig elektrische warmtepomp?", "Waar plaats je een warmtepomp in een kleine tuin?"],
  spouwmuur: ["Is mijn spouwmuur geschikt voor isolatie?", "Hoe wordt spouwmuurisolatie aangebracht?"],
  glas: ["HR++ of triple glas?", "Is triple glas het geld waard?"],
  subsidie: ["Welke maatregel moet ik als eerste uitvoeren?"],
}
