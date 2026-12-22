// Uitkomst en zekerheid van een meting (lib/effects.ts), voor bijgewerkte pagina's en SEO-metingen
import { test } from "node:test"
import assert from "node:assert/strict"
import { judgeUpdate, updateEvidence } from "../../lib/content/update"
import { classify, positionNote, learnOutcome, offTopicOf, sameQueries, sameVerdict, summarizeResults, type EffectFacts } from "../../lib/effects"
import { evaluate, withResult } from "../../lib/measureLogic"

const facts = (o: Partial<EffectFacts>): EffectFacts => ({
  enough: true, impBefore: 400, impAfter: 420, clicksBefore: 10, clicksAfter: 11, rawImpAfter: 420, rawClicksAfter: 11, countedClicks: 60,
  pagePosition: 14, same: null, control: { ratio: 1, pages: 40, scope: "/kennis" }, corrected: true, base: "hoog", baseReasons: [], provisional: false, ...o,
})
const same = (before: number, after: number, o = {}) => ({ n: 6, better: 0, worse: 0, before, after, impBefore: 200, impAfter: 200, lostShare: 0, ...o })
const key = (o: Partial<EffectFacts>) => classify(facts(o)).key

test("alleen meer vertoningen is geen winst: meer zichtbaar, telt niet mee in de lessen", () => {
  const r = classify(facts({ impAfter: 900, rawImpAfter: 900 }))
  assert.equal(r.key, "zichtbaar")
  assert.equal(learnOutcome(r), null)
})
test("elke uitkomst", () => {
  assert.equal(key({}), "gelijk")
  assert.equal(key({ clicksAfter: 20, rawClicksAfter: 20 }), "bezoekers")
  assert.equal(key({ clicksBefore: 20, clicksAfter: 10, rawClicksAfter: 10 }), "slechter")
  assert.equal(key({ same: same(14, 9) }), "hoger")
  assert.equal(key({ same: same(8, 12) }), "slechter")
  assert.equal(key({ leads: { before: 1, after: 4 } }), "aanvragen")
  assert.equal(key({ pagePosition: 6, rawImpAfter: 800, rawClicksAfter: 3, clicksBefore: 2, clicksAfter: 3 }), "gezien")
  assert.equal(key({ impAfter: 900, offTopic: { share: 0.8, impressions: 400, examples: ["huurwoning"] } }), "publiek")
  assert.equal(key({ impAfter: 900, clicksAfter: 20, rawClicksAfter: 20, shifted: { page: "/x", before: 300, after: 40 } }), "verschoven")
  assert.equal(key({ enough: false }), "geen-data")
})
test("lagere gemiddelde positie bij veel meer vertoningen telt niet als slechter; zonder groei wel", () => {
  const focus = { label: "Gemiddelde positie", before: 9, after: 14, impBefore: 100, impAfter: 400, single: false }
  assert.equal(key({ impAfter: 900, focus }), "zichtbaar")
  assert.equal(key({ focus }), "slechter")
  // Echt lager op dezelfde zoekopdrachten, maar veel vaker getoond en geen klikken verloren: wisselend, geen verlies
  assert.equal(key({ impAfter: 900, focus, same: same(8, 13) }), "wisselend")
})
test("minimaal 20 vertoningen vóór en erna voor de positie", () => {
  assert.equal(sameVerdict(same(50, 16, { impBefore: 19 })), null)
  assert.equal(sameVerdict(same(50, 16, { impAfter: 11 })), null)
  assert.equal(sameVerdict(same(50, 16, { impBefore: 20, impAfter: 20 })), "beter")
})
test("zelfde zoekopdrachten: nieuwe trekken het gemiddelde niet omlaag, verdwenen top 20 telt wel", () => {
  const q = (query: string, impressions: number, position: number) => ({ query, impressions, clicks: 0, position })
  const s = sameQueries([q("a", 100, 8), q("b", 50, 12)], [q("a", 120, 8), q("b", 60, 12), q("nieuw", 900, 60)])!
  assert.equal(s.before, s.after)
  assert.equal(sameVerdict(sameQueries([q("a", 100, 8), q("b", 20, 12)], [q("b", 40, 12)])), "slechter")
  assert.equal(sameVerdict(sameQueries([q("a", 100, 56)], [])), null)
})
test("verkeerd publiek: woorden van de pagina zelf en diensten zijn nooit fout", () => {
  const q = (query: string) => ({ query, impressions: 50, clicks: 0, position: 20 })
  const o = offTopicOf([], [q("condens ramen binnen"), q("voetbal uitslagen"), q("dakisolatie kosten")], "/kennis/condens-op-ramen", x => x.includes("dakisolatie"))!
  assert.deepEqual(o.examples, ["voetbal uitslagen"])
})
test("zekerheid: zonder vergelijkingsgroep of voorlopig nooit hoog, weinig klikken laag", () => {
  assert.equal(classify(facts({ same: same(14, 9) })).certainty, "hoog")
  assert.equal(classify(facts({ same: same(14, 9), control: null })).certainty, "redelijk")
  assert.equal(classify(facts({ same: same(14, 9), provisional: true })).certainty, "redelijk")
  assert.equal(classify(facts({ clicksBefore: 1, clicksAfter: 8, rawClicksAfter: 8, countedClicks: 9 })).certainty, "laag")
  assert.equal(learnOutcome({ key: "bezoekers", certainty: "laag" }), null)
  assert.equal(learnOutcome({ key: "hoger", certainty: "redelijk" }), "succesvol")
  assert.equal(learnOutcome({ key: "gezien", certainty: "hoog" }), null)
})
test("familie: uitkomst van de meerderheid, anders wisselend", () => {
  const r = (k: any) => ({ key: k, certainty: "redelijk" as const, reasons: [], certaintyReasons: [] })
  assert.equal(summarizeResults([r("hoger"), r("hoger"), r("slechter"), r("geen-data")]).key, "hoger")
  const m = summarizeResults([r("hoger"), r("slechter")])
  assert.equal(m.key, "gelijk"); assert.equal(m.mixed, true)
})

// ── Bijgewerkte pagina ──
const snap = (imp: number, clicks: number, position: number, qImp: number, qPos: number | null) => ({ page: { impressions: imp, clicks, position }, queries: { impressions: qImp, clicks: 0, position: qPos }, ga4: null })
const upd = (base: any, p: any, days: 14 | 28, o = {}) => ({ baseline: base, points: { [`d${days}`]: { ...p, days, measured_at: "", window: { start: "", end: "", days }, growth: 1, confounders: [], ...o } }, queries: ["q"] }) as any

test("bijgewerkte pagina: gecorrigeerd voor niet-aangepaste pagina's", () => {
  const detail = (ratio: number) => ({ detail: { same: null, shifted: null, offTopic: null, control: { ratio, pages: 40, scope: "/kennis" } } })
  assert.equal(judgeUpdate(upd(snap(400, 2, 14, 0, null), snap(900, 3, 15, 0, null), 28, detail(1))).result!.key, "zichtbaar")
  assert.equal(judgeUpdate(upd(snap(400, 2, 14, 0, null), snap(900, 3, 15, 0, null), 28, detail(2.2))).result!.key, "gelijk")
})
test("bijgewerkte pagina: smalle basis is geen winst en telt niet mee", () => {
  const condens = judgeUpdate(upd(snap(504, 0, 34.7, 19, 56.4), snap(373, 0, 27.2, 46, 20.4), 14))
  assert.notEqual(condens.outcome, "succesvol")
  const dak = judgeUpdate(upd(snap(174, 0, 34.8, 46, 50.1), snap(162, 1, 28.1, 11, 16.2), 14))
  assert.notEqual(dak.outcome, "succesvol")
  assert.notEqual(updateEvidence(judgeUpdate(upd(snap(238, 1, 6.7, 0, null), snap(940, 2, 12, 0, null), 28))), "telt mee")
})

// ── SEO-meting ──
const tot = (impressions: number, position: number, clicks = 5) => ({ impressions, clicks, ctr: clicks / impressions, position, queries: 10 })
const scoped = (b: number, a: number, pos: number) => ({ scope: "pagina", pages: ["/p"], queries: [], beforeWindow: { start: "", end: "" }, afterWindow: { start: "", end: "" }, before: tot(b, 12), after: tot(a, pos), main: { label: "Gemiddelde positie van de doelpagina", before: 12, after: pos }, perQuery: [], weeklyAfter: [pos, pos] }) as any
const base = { day: 28, metric: "position" as const, changedAt: "2026-11-20", crawl: { state: "verwerkt", total: 1, crawled: 1 } as any, otherChanges: [], context: [] }
test("SEO: meer vertoningen is neutraal, echte daling negatief", () => {
  const up = evaluate({ ...base, scoped: scoped(400, 1000, 16) })
  assert.equal(up.result!.key, "zichtbaar"); assert.equal(up.effect, "neutraal")
  assert.match(up.headline, /Meer zichtbaar/)
  const down = evaluate({ ...base, scoped: scoped(400, 420, 16) })
  assert.equal(down.result!.key, "slechter"); assert.equal(down.effect, "negatief")
})
test("SEO: oude meting zonder uitkomst wordt afgeleid uit de opgeslagen cijfers", () => {
  const { result, ...old } = evaluate({ ...base, scoped: scoped(400, 1000, 16) })
  const x = withResult({ ...old, effect: "positief", headline: "Positief effect." } as any)
  assert.equal(x.result!.key, "zichtbaar"); assert.equal(x.effect, "neutraal")
  assert.match(x.headline, /Meer zichtbaar/)
})

import { finalOutcome } from "../../lib/experiment"
import { nextCheckpoint, statusOf } from "../../lib/measureLogic"
test("meting met te weinig data op dag 28 loopt door tot dag 56", () => {
  const f = { kind: "meting" as const, verdict: null, enoughData: false, invalid: false, influenced: false }
  assert.equal(finalOutcome({ ...f, day: 28, extend: true }), null)
  assert.equal(finalOutcome({ ...f, day: 28, extend: false }), "gevolgd")
  assert.equal(finalOutcome({ ...f, day: 56, extend: true }), "gevolgd")
  const e = { changed_at: "2026-11-19", outcome: "gevolgd", result_14d: { report: {} }, result_28d: { v: 2, report: { extend: true } } }
  assert.equal(statusOf(e), "verlengd")
  assert.equal(nextCheckpoint(e, "2026-12-22")?.day, 56)
})

test("positie met te weinig vertoningen telt niet mee en dat staat erbij", () => {
  const r = classify({ enough: true, impBefore: 938, impAfter: 898, clicksBefore: 0, clicksAfter: 2, rawImpAfter: 898, rawClicksAfter: 2, countedClicks: 1, pagePosition: null, same: null, focus: { label: "Positie op \"isolatie\"", before: 11.8, after: 17.3, impBefore: 12, impAfter: 9, single: true }, leads: null, ctr: null, control: null, corrected: false, shifted: null, offTopic: null, base: "redelijk", baseReasons: [], provisional: true } as any)
  assert.equal(r.key, "gelijk")
  assert.match(positionNote(r), /telt niet mee: minder dan 20/)
})

const apeldoorn = (over: object = {}) => classify({ enough: true, impBefore: 260, impAfter: 448, clicksBefore: 0, clicksAfter: 0, rawImpAfter: 448, rawClicksAfter: 0, countedClicks: 0, pagePosition: 25.9, same: { n: 5, better: 2, worse: 2, before: 30.8, after: 34.4, impBefore: 111, impAfter: 160, lostShare: 0 }, focus: { label: "Positie op \"dakisolatie\"", before: 16.6, after: 29.3, impBefore: 22, impAfter: 48, single: true }, leads: null, ctr: null, control: null, corrected: false, shifted: null, offTopic: null, base: "redelijk", baseReasons: [], provisional: true, ...over } as any)
test("lager op het zoekwoord maar veel meer vertoningen is wisselend, geen verlies", () => {
  const r = apeldoorn()
  assert.equal(r.key, "wisselend")
  assert.equal(learnOutcome({ ...r, certainty: "hoog" }), null)
})
test("lager over de hele linie zonder extra vertoningen blijft verslechterd", () => {
  assert.equal(apeldoorn({ impAfter: 250, rawImpAfter: 250, same: { n: 5, better: 0, worse: 3, before: 20, after: 30, impBefore: 111, impAfter: 100, lostShare: 0 } }).key, "slechter")
  assert.equal(apeldoorn({ clicksBefore: 20, clicksAfter: 5, rawClicksAfter: 5 }).key, "slechter")
})
