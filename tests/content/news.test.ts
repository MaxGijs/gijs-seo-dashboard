// Pop-up "Nieuwe meting binnen": welke metingen, welke analyse en wat er geleerd is
import { test } from "node:test"
import assert from "node:assert/strict"
import { contentItems, seoItems } from "../../lib/server/news"

const rep = (o: Record<string, any> = {}) => ({
  day: 14, provisional: true, final: false, extend: false, effect: "positief", status: "vroeg", advice: "afwachten",
  reliability: { level: "redelijk", reasons: [] }, result: { key: "bezoekers", certainty: "redelijk", reasons: ["Klikken: 10 → 15 per 28 dagen."], certaintyReasons: [] }, rows: [{ key: "clicks", label: "Klikken", before: 10, after: 15, abs: 5, pct: 50, better: true, unit: "aantal" }],
  points: [], why: ["Meer klikken bij gelijke vertoningen."], missing: [], extendReasons: [], influencedBy: [], observed: "Klikken stegen.", contribution: "", causal: "",
  ranking: null, headline: "Na 14 dagen meer klikken.", explanation: "Voorlopig beeld.", next: "Wacht de eindmeting af.", period: "1 t/m 14 december", ...o,
})
const exp = (o: Record<string, any>) => ({ id: "e1", advice_key: "k", description: "Titel herschreven", kind: "experiment", query: "dakisolatie", page: "/dak", changed_at: "2026-11-20", outcome: null, family_id: null, family_title: null, ...o })

test("tussenmeting: analyse wel, geleerd nog niets (met datum eindmeting)", () => {
  const [it] = seoItems([exp({ result_14d: { measuredAt: "2026-12-07", report: rep() } })], [], "2026-12-01")
  assert.equal(it.key, "exp:e1:14")
  assert.equal(it.final, false)
  assert.equal(it.headline, "Na 14 dagen meer klikken.")
  assert.equal(it.figures[0].before, 10)
  assert.match(it.learned.text, /Nog niets geleerd/)
  assert.match(it.learned.text, /21 december/)          // 20 nov + 28 + 3 dagen
})

test("eindmeting: uitkomst en de les waarin het meetelt", () => {
  const lessons = [{ key: "meting|action=snippet", source: "meting", title: "Titels herschrijven werken tot nu toe goed", conclusion: "2 geslaagd.", effect: { text: "Krijgt voorrang (×1,1)." }, status: "actief", evidence: { examples: ['"dakisolatie": Titel herschreven'] } }]
  const [it] = seoItems([exp({ outcome: "succesvol", result_28d: { measuredAt: "2026-12-07", report: rep({ day: 28, final: true, provisional: false }) } })], lessons as any, "2026-12-01")
  assert.equal(it.final, true)
  assert.equal(it.verdict.label, "Meer bezoekers")
  assert.equal(it.verdict.tone, "success")
  assert.equal(it.verdict.certainty, "zekerheid redelijk")
  assert.equal(it.learned.lessons[0].title, "Titels herschrijven werken tot nu toe goed")
})

test("metingen tellen pas na de eindmeting half mee; families zijn één bericht", () => {
  const items = seoItems([
    exp({ id: "a", kind: "meting", family_id: "f", family_title: "Interne links", result_14d: { measuredAt: "2026-12-07", report: rep() } }),
    exp({ id: "b", kind: "meting", family_id: "f", family_title: "Interne links", result_14d: { measuredAt: "2026-12-07", report: rep() } }),
  ], [], "2026-12-01")
  assert.equal(items.length, 1)
  assert.match(items[0].sub!, /2 pagina's/)
  assert.match(items[0].learned.text, /Nog niets geleerd/)
  assert.match(items[0].learned.text, /voor de helft mee/)
  const v = seoItems([exp({ kind: "validatie", result_14d: { measuredAt: "2026-12-07", report: rep() } })], [], "2026-12-01")
  assert.match(v[0].learned.text, /telt bewust niet mee/)
})

test("oude metingen (voor de periode) komen niet in de pop-up", () => {
  assert.equal(seoItems([exp({ result_14d: { measuredAt: "2026-11-01", report: rep() } })], [], "2026-12-01").length, 0)
})

test("nieuw artikel na 7 dagen: cijfers en wachten op het oordeel", () => {
  const idea = { id: "c1", title: "Kruipruimte isoleren", status: "gepubliceerd", advice: "nieuw", service: "vloer", origin: "zoekdata", published_at: "2026-11-26", success_plan: { goal: "bereik", threshold: null },
    evals: { d7: { impressions: 200, clicks: 7, ctr: 0.035, position: 5.3, measured_at: "2026-12-03T05:31:00Z", window: "2026-11-26 – 2026-12-02", ga4: { views: 1 } } } }
  const [it] = contentItems([idea], [], "2026-12-01", "2026-12-04")
  assert.equal(it.key, "content:c1:7")
  assert.equal(it.final, false)
  assert.ok(it.figures.some(f => f.label === "Klikken uit Google" && f.after === 7))
  assert.match(it.period!, /26 november t\/m 2 december/)
  assert.match(it.learned.text, /Nog niets geleerd/)
})

test("een familie dekt alle meetpunten, zodat elke rij groen gemarkeerd wordt", () => {
  const [it] = seoItems([
    exp({ id: "a", kind: "experiment", family_id: "f", family_title: "Titels", result_14d: { measuredAt: "2026-12-07", report: rep() } }),
    exp({ id: "b", kind: "experiment", family_id: "f", family_title: "Titels", result_14d: { measuredAt: "2026-12-07", report: rep() } }),
  ], [], "2026-12-01")
  assert.deepEqual(it.keys.sort(), ["exp:a:14", "exp:b:14"])
})

test("de crawlcontrole na 7 dagen van een meting komt niet als pop-up", () => {
  assert.equal(seoItems([exp({ kind: "meting", result_7d: { measuredAt: "2026-12-07", summary: "3 van 3 gecrawld" } })], [], "2026-12-01").length, 0)
  assert.equal(seoItems([exp({ result_7d: { measuredAt: "2026-12-07", summary: "3 van 3 gecrawld" } })], [], "2026-12-01").length, 1)
})

test("alleen echte uitslagen komen in de pop-up (notable); 'nog te vroeg' en neutraal niet", () => {
  assert.equal(seoItems([exp({ result_14d: { measuredAt: "2026-12-07", report: rep() } })], [], "2026-12-01")[0].notable, true)
  assert.equal(seoItems([exp({ result_14d: { measuredAt: "2026-12-07", report: rep({ effect: "neutraal", result: { key: "gelijk", certainty: "redelijk", reasons: [], certaintyReasons: [] } }) } })], [], "2026-12-01")[0].notable, false)
  assert.equal(seoItems([exp({ result_7d: { measuredAt: "2026-12-07", summary: "gecrawld" } })], [], "2026-12-01")[0].notable, false)
  const idea = { id: "c1", title: "Kruipruimte isoleren", status: "gepubliceerd", advice: "nieuw", service: "vloer", origin: "zoekdata", published_at: "2026-11-26", success_plan: { goal: "bereik", threshold: null },
    evals: { d7: { impressions: 200, clicks: 7, ctr: 0.035, position: 5.3, measured_at: "2026-12-03T05:31:00Z", window: "2026-11-26 – 2026-12-02", ga4: { views: 1 } } } }
  assert.equal(contentItems([idea], [], "2026-12-01", "2026-12-04")[0].notable, false)
})

test("meer zichtbaar komt wel in de pop-up maar telt niet mee bij het leren", () => {
  const [it] = seoItems([exp({ outcome: "onduidelijk", result_28d: { measuredAt: "2026-12-07", report: rep({ day: 28, final: true, provisional: false, effect: "neutraal", result: { key: "zichtbaar", certainty: "redelijk", reasons: [], certaintyReasons: [] } }) } })], [], "2026-12-01")
  assert.equal(it.notable, true)
  assert.equal(it.verdict.tone, "progress")
  assert.match(it.learned.text, /telt niet mee/)
})
