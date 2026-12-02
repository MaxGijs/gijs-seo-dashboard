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
