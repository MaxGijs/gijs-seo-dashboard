// P1.9: leren op oorzaken in plaats van losse woorden; pas na twee vergelijkbare afwijzingen of bevestiging.
import { test } from "node:test"
import assert from "node:assert/strict"
import { CONCEPT_REASONS, feedbackEffects, feedbackLessons, learnFromFeedback, onlyApplicable, REASONS, reasonTag } from "../../lib/content/feedback"

const rejected = (id: string, title: string, tags: string[], note = "") => ({
  id, title, status: "afgewezen", origin: "actualiteit", impact: "overig",
  feedback: tags.map(tag => ({ tag, note, at: "2026-12-01" })), decision_note: null,
}) as any

test("de zeven oorzaken uit de opdracht zijn kiesbaar", () => {
  const labels = CONCEPT_REASONS.map(c => REASONS[c].label.toLowerCase())
  for (const want of ["verkeerde doelgroep", "geen probleem of aankoopvraag", "zakelijk of juridisch incident", "bron en content niet gekoppeld", "bestaande pagina", "voorstel, geen vastgesteld beleid", "onvoldoende zoekvraag"]) {
    assert.ok(labels.some(l => l.includes(want)), want)
  }
})

test("een gekozen oorzaak telt; één afwijzing is een voorstel, twee vergelijkbare zijn een les", () => {
  const one = learnFromFeedback([rejected("a", "Claim tegen zonnepanelenbedrijf", [reasonTag("bedrijfsnieuws")])])
  assert.equal(one.reasons.get("bedrijfsnieuws")?.n, 1)
  assert.equal(onlyApplicable(one, new Set()).reasons.size, 0)                                       // nog niet toegepast
  assert.equal(onlyApplicable(one, new Set(["feedback|reden|bedrijfsnieuws"])).reasons.size, 1)       // na bevestiging wel
  const lesson = feedbackLessons(one).find(l => l.key === "feedback|reden|bedrijfsnieuws")!
  assert.equal((lesson.effect as any).pending, true)
  const two = learnFromFeedback([
    rejected("a", "Claim tegen zonnepanelenbedrijf", [reasonTag("bedrijfsnieuws")]),
    rejected("b", "Faillissement warmtepompinstallateur", [reasonTag("bedrijfsnieuws")]),
  ])
  assert.equal(onlyApplicable(two, new Set()).reasons.size, 1)
})

test("losse woorden verlagen geen score meer", () => {
  const l = learnFromFeedback([
    rejected("a", "Miljoenenclaim tegen leverancier", ["opmerking"], "Miljoenenclaim is geen onderwerp voor ons."),
    rejected("b", "Nieuwe miljoenenclaim bij leverancier", ["opmerking"], "Weer een miljoenenclaim, niet relevant."),
  ])
  const eff = feedbackEffects(onlyApplicable(l, new Set()), { subject: "Miljoenenclaim tegen installateur", origin: "zoekdata", impact: "overig", regions: [], demand: 200, kind: "B" })
  assert.ok(!eff.matches.some(m => m.label.startsWith("onderwerp")))
  for (const ls of feedbackLessons(l).filter(x => x.key.startsWith("feedback|onderwerp|"))) assert.equal(ls.effect?.type, "info")
})

test("fout van het systeem (verkeerd bericht of verkeerde dienst) leert geen voorkeuren", () => {
  const l = learnFromFeedback([
    rejected("a", "Subsidie voor je huis", ["opmerking"], "De aanleiding is volledig verkeerd gekoppeld: het bericht gaat over een voetballer. De 2 vertoningen in Search Console zijn onvoldoende zoekvraag. De dashboardscore van 72/100 is onterecht."),
    rejected("b", "SpaceX mag satellieten lanceren", ["verkeerde dienst gekoppeld", "past niet bij Gijs"]),
  ])
  assert.equal(l.reasons.get("koppeling")?.n, 1)
  assert.equal(l.reasons.get("zoekvraag"), undefined)
  assert.equal(l.reasons.get("actualiteit"), undefined)
  assert.equal(l.topics.size, 0)
})

test("geen eigen zoekvraag: alleen bij kansen van dezelfde herkomst als de afwijzingen", () => {
  const l = onlyApplicable(learnFromFeedback([
    rejected("a", "Zonnepark bij Schiphol", ["opmerking"], "De 21 vertoningen in Search Console gaan over andere zoekvragen."),
    rejected("b", "Claim tegen handelaar", ["opmerking"], "De 6 vertoningen bewijzen geen belangstelling."),
  ]), new Set())
  const news = feedbackEffects(l, { subject: "Nieuw bericht", origin: "actualiteit", impact: "overig", regions: [], demand: 3, kind: "nieuws" })
  const evergreen = feedbackEffects(l, { subject: "Kun je een kruipruimte isoleren?", origin: "seizoen", impact: "overig", regions: [], demand: 3, kind: "A" })
  assert.ok(news.matches.some(m => m.label === "geen eigen zoekvraag"))
  assert.ok(!evergreen.matches.some(m => m.label === "geen eigen zoekvraag"))
})

test("'geen nieuwe regelgeving' is geen indelingsfout en geen feitelijke fout", () => {
  const l = learnFromFeedback([rejected("a", "Terugleverkosten", ["opmerking"], "Het nieuws bevat geen nieuwe regelgeving en maakt de bestaande informatie op de website niet onjuist.")])
  assert.ok(l.reasons.has("geenwijziging"))
  assert.ok(!l.reasons.has("indeling"))
  assert.ok(!l.reasons.has("onjuist"))
})

test("VvE en appartementseigenaren worden herkend als verkeerde doelgroep", () => {
  const l = learnFromFeedback([rejected("a", "VvE artikel over zonnepanelen?", ["past niet bij Gijs"], "Het onderwerp richt zich op appartementseigenaren en VvE's.")])
  assert.ok(l.reasons.has("doelgroep"))
})

import { computeLessons, measurementOutcome, METING_WEIGHT } from "../../lib/learning"

test("meting telt alleen mee met een betrouwbare eindmeting met genoeg data", () => {
  const rep = (o: any) => ({ final: true, effect: "positief", reliability: { level: "redelijk" }, influencedBy: [], ...o })
  assert.equal(measurementOutcome(rep({})), "succesvol")
  assert.equal(measurementOutcome(rep({ effect: "negatief" })), "niet_succesvol")
  assert.equal(measurementOutcome(rep({ effect: "neutraal" })), "onduidelijk")
  assert.equal(measurementOutcome(rep({ effect: "onvoldoende" })), null)
  assert.equal(measurementOutcome(rep({ reliability: { level: "laag" } })), null)
  assert.equal(measurementOutcome(rep({ influencedBy: ["titel aangepast"] })), null)
  assert.equal(measurementOutcome(rep({ final: false })), null)
})

test("een meting weegt half zo zwaar als een experiment", () => {
  const f = { action: "titel-meta" } as any
  const exp = computeLessons({ experiments: [{ outcome: "succesvol", features: f, label: "a" }], decisions: [], content: [] })
  const met = computeLessons({ experiments: [{ outcome: "succesvol", features: f, label: "a", weight: METING_WEIGHT }], decisions: [], content: [] })
  const fx = (l: any[]) => l.find(x => x.key === "meting|action=titel-meta")?.effect?.factor ?? 1
  assert.ok(fx(exp) > fx(met) && fx(met) >= 1)
})
