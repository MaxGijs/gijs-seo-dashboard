// Bijgewerkte pagina: positie eerlijk beoordelen (mix-effect, te weinig vertoningen, verdwenen)
import { test } from "node:test"
import assert from "node:assert/strict"
import { judgeUpdate, positionCheck, compare } from "../../lib/content/update"

const snap = (pageImp: number, pageClicks: number, pagePos: number, qImp: number, qPos: number | null) =>
  ({ page: { impressions: pageImp, clicks: pageClicks, position: pagePos }, queries: { impressions: qImp, clicks: 0, position: qPos }, ga4: null })
const point = (days: number, s: any) => ({ ...s, days: 28, measured_at: "2026-12-20", window: { start: "", end: "", days }, growth: 1, confounders: [] })
const m = (base: any, p: any, queries = ["q1", "q2"]) => ({ baseline: base, points: { d28: point(28, p) }, queries }) as any

test("veel meer vertoningen en lagere gemiddelde positie: niet slechter (mix-effect)", () => {
  const j = judgeUpdate(m(snap(400, 10, 12, 100, 9), snap(900, 11, 14, 400, 14)))
  assert.equal(j.outcome, "succesvol")
  assert.equal(j.nuance, "meer zichtbaar, gemiddelde positie lager")
  assert.ok(j.reasons.some(r => /meer zoekopdrachten/.test(r)))
})

test("lagere positie zonder groei in vertoningen blijft slechter", () => {
  const j = judgeUpdate(m(snap(400, 10, 12, 100, 9), snap(400, 10, 14, 100, 14)))
  assert.equal(j.outcome, "niet_succesvol")
})

test("te weinig vertoningen op de zoekwoorden: positie telt niet mee", () => {
  const c = compare(snap(200, 1, 10.8, 4, 12.8) as any, point(28, snap(200, 6, 23, 0, null)) as any)
  assert.equal(positionCheck(c).verdict, null)
})

test("verdwenen voor zoekwoorden waar de pagina niet echt stond (positie 56): niet slechter", () => {
  const j = judgeUpdate(m(snap(454, 1, 45.6, 202, 56.1), snap(762, 0, 30.1, 0, null)))
  assert.notEqual(j.outcome, "niet_succesvol")
})

test("verdwenen terwijl de pagina in de top 20 stond: wel slechter", () => {
  const c = compare(snap(400, 5, 8, 120, 8) as any, point(28, snap(300, 4, 9, 0, null)) as any)
  assert.equal(positionCheck(c).verdict, "niet_succesvol")
})

import { evaluate } from "../../lib/measureLogic"

test("SEO, positie van de hele pagina: lager door veel meer vertoningen telt niet als slechter", () => {
  const tot = (impressions: number, position: number, clicks = 5) => ({ impressions, clicks, ctr: clicks / impressions, position, queries: 10 })
  const scoped = (bImp: number, aImp: number, aPos: number) => ({
    scope: "pagina", pages: ["/p"], queries: [], beforeWindow: { start: "", end: "" }, afterWindow: { start: "", end: "" },
    before: tot(bImp, 12), after: tot(aImp, aPos), main: { label: "Gemiddelde positie van de doelpagina", before: 12, after: aPos },
    perQuery: [], weeklyAfter: [aPos, aPos],
  }) as any
  const base = { day: 28, metric: "position" as const, changedAt: "2026-11-20", crawl: { state: "verwerkt", total: 1, crawled: 1 } as any, otherChanges: [], context: [] }
  const mix = evaluate({ ...base, scoped: scoped(400, 1000, 16) })
  assert.equal(mix.effect, "positief")
  assert.equal(mix.nuance, "meer zichtbaar, gemiddelde positie lager")
  assert.match(mix.headline, /Positief effect: meer zichtbaar, gemiddelde positie lager/)
  const worse = evaluate({ ...base, scoped: scoped(400, 420, 16) })
  assert.equal(worse.effect, "negatief")
})

test("weinig maar genoeg vertoningen en duidelijk beter (positie 56 → 20): geslaagd", () => {
  const j = judgeUpdate(m(snap(504, 0, 34.7, 19, 56.4), snap(746, 0, 27.2, 92, 20.4)))
  assert.equal(j.outcome, "succesvol")
  assert.equal(j.nuance, null)
})

test("pagina veel zichtbaarder zonder kans-zoekwoorddata: geslaagd met nuance", () => {
  const j = judgeUpdate(m(snap(238, 1, 6.7, 0, null), snap(940, 1, 8.2, 0, null)))
  assert.equal(j.outcome, "succesvol")
  assert.equal(j.nuance, "meer zichtbaar, gemiddelde positie lager")
  const k = judgeUpdate(m(snap(238, 1, 6.7, 0, null), snap(940, 1, 7.0, 0, null)))
  assert.equal(k.nuance, "veel meer zichtbaar")
})

test("genoeg data wordt geteld zonder groeicorrectie (site +150%)", () => {
  const base = snap(174, 0, 34.8, 46, 50.1)
  const p = { ...point(14, snap(162, 1, 28.1, 11, 16.2)), growth: 2.5 }
  const j = judgeUpdate({ baseline: base, points: { d14: p }, queries: ["a"] } as any)
  assert.equal(j.outcome, "succesvol")
})
