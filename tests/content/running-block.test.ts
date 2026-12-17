// Geen nieuwe SEO-kans op een pagina of zoekwoord dat nog gemeten wordt
import { test } from "node:test"
import assert from "node:assert/strict"
import { blockingRun, blockText } from "../../lib/running"

const today = "2026-12-17"
const exp = (o: Record<string, any>) => ({
  id: "e1", advice_key: "k1", description: "Title aangepast", kind: "experiment", changed_at: "2026-12-05", outcome: null,
  page: "/regio/overijssel/deventer", changed_pages: ["/regio/overijssel/deventer"], target_pages: [], query: "isolatie deventer", target_queries: [],
  baseline: {}, result_7d: null, result_14d: null, result_28d: null, result_56d: null, ...o,
}) as any
const task = (signal: Record<string, any>) => ({ key: "nieuw", signal, merged: [] }) as any

test("zelfde pagina met lopende meting: blokkeren", () => {
  const hit = blockingRun(task({ page: "/regio/overijssel/deventer" }), [exp({})], today)
  assert.ok(hit)
  assert.match(blockText(hit!), /loopt al een meting/)
})

test("andere pagina in dezelfde plaats: niet blokkeren (alleen waarschuwen bij plannen)", () => {
  assert.equal(blockingRun(task({ page: "/regio/overijssel/deventer/dakisolatie" }), [exp({})], today), null)
})

test("afgeronde meting blokkeert niet", () => {
  assert.equal(blockingRun(task({ page: "/regio/overijssel/deventer" }), [exp({ changed_at: "2026-09-01", outcome: "succesvol", result_28d: { measuredAt: "2026-10-01" } })], today), null)
})

test("bijgewerkte contentpagina die nog gemeten wordt, blokkeert ook", () => {
  const tries = [{ route: "inhoud", page: "/kennis/vloerisolatie", date: "2026-12-10", key: "c1", description: "Sectie toegevoegd", outcome: null }] as any
  assert.ok(blockingRun(task({ page: "/kennis/vloerisolatie" }), [], today, tries))
})
