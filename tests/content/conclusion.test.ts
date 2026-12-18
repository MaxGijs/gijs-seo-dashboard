// Conclusie na de eindmeting van een artikel
import { test } from "node:test"
import assert from "node:assert/strict"
import { articleConclusion } from "../../lib/content/conclusion"

const ev = (impressions: number, clicks: number, position: number, ga4: any = null) => ({ impressions, clicks, ctr: 0, position, measured_at: "2026-12-17", window: "", ga4 })
const ga = (views: number, cta: number | null, requests: number | null = null, measurement = "controle") => ({ views, users: views, engagementSec: 1, landingSessions: views, requests, ctaClicks: cta, measurement })

test("geen conclusie zolang de eindmeting er niet is", () => {
  assert.equal(articleConclusion({ published_at: "2026-11-18", success_plan: null, evals: { d7: ev(133, 1, 6.3), d14: ev(289, 1, 6.6) } } as any, null), null)
})

test("vaak gezien op pagina 1, weinig klikken: title en meta description", () => {
  const c = articleConclusion({ published_at: "2026-11-18", success_plan: null, evals: { d7: ev(133, 1, 6.3, ga(0, 0)), d14: ev(289, 1, 6.6, ga(0, 0)), d28: ev(752, 3, 7, ga(1, 0)) } } as any, null)!
  assert.equal(c.day, 28)
  assert.match(c.meaning, /pagina 1/)
  assert.match(c.next, /title en meta description/)
  assert.ok(c.facts.some(f => /groeit nog: 463/.test(f)))
  assert.ok(c.facts.some(f => /niet betrouwbaar gemeten/.test(f)))
})

test("aanvragen gaan voor alles", () => {
  const c = articleConclusion({ published_at: "2026-11-18", success_plan: null, evals: { d14: ev(100, 2, 9), d28: ev(300, 5, 8, ga(60, 2, 1, "ok")) } } as any, null)!
  assert.match(c.meaning, /aanvragen/)
})

test("weinig zichtbaar na 56 dagen", () => {
  const c = articleConclusion({ published_at: "2026-10-01", success_plan: null, evals: { d28: ev(40, 0, 25), d56: ev(60, 0, 30) } } as any, null)!
  assert.equal(c.day, 56)
  assert.match(c.meaning, /nauwelijks zichtbaar/)
})

test("zonder doel: vergelijking met de eigen artikelen (vanaf 3)", () => {
  const other = (id: string, imp: number, clicks: number) => ({ id, status: "gepubliceerd", advice: "nieuw", evals: { d28: ev(imp, clicks, 9) } })
  const all = [other("a", 300, 5), other("b", 400, 6), other("c", 350, 4)] as any
  const c = articleConclusion({ id: "x", published_at: "2026-11-18", success_plan: null, evals: { d14: ev(289, 1, 6.6), d28: ev(752, 3, 7) } } as any, null, all)!
  assert.ok(c.facts.some(f => /3 andere artikelen na 28 dagen: meer vertoningen \(752 tegen meestal 350\) en minder klikken/.test(f)))
})
