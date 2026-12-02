// Harde relevantiecontrole: pas als alle punten kloppen, wordt een bericht of zoekvraag een contentkans.
// Overeenkomstige woorden zijn niet genoeg: het woord moet in dezelfde betekenis staan, het onderwerp moet
// bij een dienst van Gijs horen, de doelgroep moet de particuliere woningeigenaar zijn, de voorgestelde titel
// moet uit de bron volgen en er moet een echte vraag, keuze of beslissing zijn.

import { conceptLabel, conceptsIn, CONCEPTS, wrongSense, type Kind } from "./customer"

export interface GateCheck { id: "betekenis" | "onderwerp" | "doelgroep" | "dienst" | "koppeling" | "vraag"; label: string; ok: boolean; why: string }
export interface Gate { passed: boolean; checks: GateCheck[]; reason: string | null }

const HOUSEHOLD = /woning|\bhuis\b|huizen|huiseigena|woningeigena|thuis|particulier|consument|bewoner|huishoud|huurder|eigen huis|je dak|jouw/
const BUSINESS_ONLY = /bedrijfsleven|\bmkb\b|zakelijke klanten|kantoren|industrie|glastuinbouw|boeren|agrarisch|datacenter|ziekenhuizen|scholen|gemeentehuis|zonnepark|windpark|netbeheerder investeert/
const ENERGY_THEMES = new Set(["kruipruimte", "vocht", "koud", "subsidie", "salderen", "nettarieven", "stroomnet", "stroomuitval", "energiescan", "geluid"])
const MEASURES = new Set(CONCEPTS.filter(c => c.kind === "maatregel").map(c => c.id))

export function relevanceGate(src: { title: string; summary?: string | null }, proposal: { title: string; question?: string | null; kind: Kind; fit: number }, opts: { fromSearch?: boolean } = {}): Gate {
  const text = `${src.title} ${src.summary || ""}`
  const checks: GateCheck[] = []
  const wrong = wrongSense(text)
  const sc = conceptsIn(text)
  const topics = sc.filter(c => MEASURES.has(c) || ENERGY_THEMES.has(c))
  // 1. Betekenis
  checks.push(wrong.length && !topics.length
    ? { id: "betekenis", label: "Betekenis", ok: false, why: `${wrong.map(w => w.why).join("; ")}.` }
    : { id: "betekenis", label: "Betekenis", ok: true, why: wrong.length ? `Let op: ${wrong.map(w => w.why).join("; ")}; wel ook ${topics.map(conceptLabel).join(", ")} in de woningbetekenis.` : "Woorden staan in de betekenis van woningverduurzaming en energie." })
  // 2. Onderwerp
  checks.push(topics.length
    ? { id: "onderwerp", label: "Onderwerp", ok: true, why: `De bron gaat over ${topics.map(conceptLabel).join(", ")}.` }
    : { id: "onderwerp", label: "Onderwerp", ok: false, why: "De bron gaat niet over woningverduurzaming, energie, isolatie of een dienst van Gijs." })
  // 3. Doelgroep
  const household = opts.fromSearch || HOUSEHOLD.test(text.toLowerCase()) || topics.some(t => MEASURES.has(t))
  const business = BUSINESS_ONLY.test(text.toLowerCase()) && !HOUSEHOLD.test(text.toLowerCase())
  checks.push(household && !business
    ? { id: "doelgroep", label: "Doelgroep", ok: true, why: opts.fromSearch ? "Zoekvraag van bezoekers van groeninjestraat.nl." : "Gaat over (de woning van) particulieren." }
    : { id: "doelgroep", label: "Doelgroep", ok: false, why: business ? "Gaat over bedrijven, instellingen of grootschalige projecten, niet over particuliere woningeigenaren." : "Geen aanwijzing dat het particuliere woningeigenaren raakt." })
  // 4. Dienst / commerciële aansluiting
  checks.push(proposal.fit > 0
    ? { id: "dienst", label: "Aansluiting op Gijs", ok: true, why: "Past bij een dienst of het advies van Gijs." }
    : { id: "dienst", label: "Aansluiting op Gijs", ok: false, why: "Geen aansluiting op een dienst of het advies van Gijs." })
  // 5. Bron ↔ voorgestelde titel: wat de titel belooft, moet in de bron staan
  const pc = conceptsIn(`${proposal.title} ${proposal.question || ""}`).filter(c => MEASURES.has(c) || ENERGY_THEMES.has(c))
  const missing = pc.filter(c => !sc.includes(c) && !(c === "isolatie" && sc.some(x => ["spouwmuur", "dak", "vloer", "glas", "kozijnen"].includes(x))) && !(["spouwmuur", "dak", "vloer", "glas", "kozijnen"].includes(c) && sc.includes("isolatie")))
  checks.push(pc.length && missing.length === pc.length
    ? { id: "koppeling", label: "Bron en titel", ok: false, why: `De voorgestelde titel gaat over ${missing.map(conceptLabel).join(", ")}, maar de bron niet.` }
    : !pc.length && topics.length && !opts.fromSearch
      ? { id: "koppeling", label: "Bron en titel", ok: false, why: "De voorgestelde titel noemt geen onderwerp uit de bron." }
      : { id: "koppeling", label: "Bron en titel", ok: true, why: missing.length ? `Titel en bron delen ${pc.filter(c => !missing.includes(c)).map(conceptLabel).join(", ")}; ${missing.map(conceptLabel).join(", ")} staat niet in de bron.` : "De titel volgt uit de bron." })
  // 6. Concrete informatiebehoefte
  const isQuestion = ["A", "B", "C", "D", "E", "F"].includes(proposal.kind)
  checks.push(isQuestion
    ? { id: "vraag", label: "Klantvraag", ok: true, why: "Er is een concreet probleem, keuze of beslissing voor de woningeigenaar." }
    : { id: "vraag", label: "Klantvraag", ok: false, why: proposal.kind === "reparatie" ? "Reparatievraag, geen verduurzamingsvraag." : "Geen concrete vraag, keuze of beslissing voor de woningeigenaar." })
  const failed = checks.filter(c => !c.ok)
  return { passed: !failed.length, checks, reason: failed.length ? failed.map(c => `${c.label}: ${c.why}`).join(" ") : null }
}
