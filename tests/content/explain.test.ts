import { test } from "node:test"
import assert from "node:assert/strict"
import { evaluate, type Scoped } from "../../lib/measureLogic"
import { explainReport, queryState, splitCertainty } from "../../lib/explain"

const q = (query: string, tracked: boolean, bi: number, bp: number | null, ai: number, ap: number | null) => ({ query, tracked, before: { impressions: bi, clicks: 0, position: bp }, after: { impressions: ai, clicks: 0, position: ap } })
const scoped: Scoped = {
  scope: "zoekwoord-pagina", pages: ["/regio/voorbeeld"], queries: ["dak stad", "folie stad"],
  beforeWindow: { start: "2026-11-10", end: "2026-11-23", days: 14 }, afterWindow: { start: "2026-11-25", end: "2026-12-08", days: 14 },
  before: { impressions: 130, clicks: 0, ctr: 0, position: 28, queries: 7 }, after: { impressions: 224, clicks: 0, ctr: 0, position: 26, queries: 21 },
  main: { label: 'Positie op "dak stad"', before: 16.6, after: 29.3 },
  perQuery: [q("dak stad", true, 22, 16.6, 48, 29.3), q("folie stad", true, 12, 19.7, 1, 92), q("leeg stad", true, 0, null, 0, null), q("isolatie stad", false, 37, 49, 39, 22.9)], weeklyAfter: [26, 25],
}
const crawl = (state: any, crawled: number, lastCrawl: string | null) => ({ state, crawled, total: 1, pages: [{ path: "/regio/voorbeeld", lastCrawl }] })
const report = evaluate({ day: 14, metric: "position", changedAt: "2026-11-24", scoped, crawl: crawl("verwerkt", 1, "2026-12-05"), otherChanges: [], context: [] })
const e = { changed_at: "2026-11-24", result_7d: { crawl: crawl("niet-verwerkt", 0, null) }, result_14d: { scoped, report, crawl: crawl("verwerkt", 1, "2026-12-05") } }

test("uitleg: vooruit, achteruit en wat niet meetelt staan apart, zonder dubbele regels", () => {
  const x = explainReport(e, report)
  assert.equal(report.result!.key, "wisselend")
  assert.ok(x.up.some(t => t.includes("224 keer")) && x.up.some(t => t.includes("isolatie stad")))
  assert.ok(x.down.some(t => t.includes("dak stad")))
  assert.ok(x.flat.some(t => t.includes("folie stad") && t.includes("telt niet mee")))
  const all = [...x.up, ...x.down, ...x.flat]
  assert.equal(new Set(all).size, all.length)
  assert.ok(!all.some(t => t.includes("448")), "geen omgerekende aantallen naast de getelde")
  assert.match(x.next[0], /25 dec/) ; assert.match(x.next[0], /28 dagen erna/)
})
test("uitleg: late crawl spreekt zichzelf niet tegen", () => {
  const x = explainReport(e, report)
  assert.match(x.measured.find(f => f.label === "Gezien door Google?")!.text, /laat/)
  assert.ok(!x.certainty.plus.some(t => t.startsWith("Google")))
  assert.ok(x.certainty.minus.some(t => t.startsWith("Google bekeek")))
})
test("zoekopdracht: te weinig vertoningen of nooit getoond is geen daling", () => {
  assert.equal(queryState(scoped.perQuery[1]), "te-weinig")
  assert.equal(queryState(scoped.perQuery[2]), "geen")
  assert.equal(queryState(scoped.perQuery[0], true), "lager")
})
test("zekerheid: voorlopig staat er één keer", () => {
  const c = splitCertainty(["voorlopig: pas 14 dagen gemeten", "voorlopig: de eindmeting volgt nog", "900 vertoningen vóór en 1200 erna, per 28 dagen"])
  assert.equal(c.minus.length, 1); assert.equal(c.plus.length, 1)
})

import { plainAdvice, plainHeadline } from "../../lib/explain"
test("kop en advies zijn hele zinnen zonder vaktaal", () => {
  assert.equal(plainHeadline(report), "Tussenstand na 14 dagen: wisselend beeld")
  assert.equal(plainHeadline({ ...report, result: { ...report.result!, key: "hoger" } }), "Tussenstand na 14 dagen: hoger in Google")
  assert.match(plainAdvice(report).text, /^Laat /)
  assert.match(plainAdvice({ ...report, extend: true, next: "Verder meten tot rond 18 jan. Pas niets aan." }).text, /^We meten door tot rond 18 jan/)
})

import { explainUpdate } from "../../lib/explain"
import { judgeUpdate } from "../../lib/content/update"
test("bijgewerkte pagina: groei van de site staat uitgelegd bij het gecorrigeerde aantal", () => {
  const snap = (i: number, c: number, p: number, days: number) => ({ window: { start: "2026-12-01", end: "2026-12-14", days }, page: { impressions: i, clicks: c, position: p }, queries: { impressions: 0, clicks: 0, position: null }, ga4: null })
  const m = { baseline: snap(238, 1, 9, 28), queries: [], points: { d14: { ...snap(470, 1, 7.2, 14), growth: 2.1, confounders: ["Provincie utrecht gelanceerd op 2026-11-09"] } } } as any
  const j = judgeUpdate(m), x = explainUpdate(m, j, { days: 28, date: "2026-12-31" })!
  assert.ok([...x.up, ...x.flat].some(t => t.includes("940") && t.includes("448")))
  assert.ok(x.certainty.minus.some(t => t.includes("Utrecht kwamen op 9 nov online")))
  assert.match(x.next[0], /31 dec/)
})
