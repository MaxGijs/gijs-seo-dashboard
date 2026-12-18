// Overzicht van pagina's die nu gemeten worden
import { test } from "node:test"
import assert from "node:assert/strict"
import { measuredPages } from "../../lib/measuredPages"

const today = "2026-12-18"
const exp = (o: Record<string, any>) => ({
  id: "e1", advice_key: "k1", description: "Title aangepast", kind: "meting", changed_at: "2026-12-05", outcome: null,
  page: "/regio/overijssel/deventer", changed_pages: ["/regio/overijssel/deventer"], target_pages: [], query: "isolatie deventer", target_queries: [],
  baseline: {}, result_7d: null, result_14d: null, result_28d: null, result_56d: null, ...o,
}) as any

test("lopende SEO-meting, bijgewerkte pagina en nieuw artikel; afgerond en validatie niet", () => {
  const tries = [{ route: "inhoud", page: "/kennis/vloerisolatie", date: "2026-12-10", key: "c1", description: "Sectie toegevoegd", outcome: null }] as any
  const ideas = [{ id: "a1", title: "Nieuw artikel", status: "gepubliceerd", advice: "nieuw", published_url: "https://www.groeninjestraat.nl/kennis/nieuw", published_at: "2026-12-01", evals: {}, origin: "zoekdata", success_plan: null }] as any
  const rows = measuredPages([exp({}), exp({ id: "e2", kind: "validatie", page: "/x", changed_pages: ["/x"] }), exp({ id: "e3", changed_at: "2026-09-01", outcome: "gevolgd", result_28d: { measuredAt: "2026-10-01" }, page: "/oud", changed_pages: ["/oud"] })], tries, ideas, today)
  const pages = rows.map(r => r.page).sort()
  assert.deepEqual(pages, ["/kennis/nieuw", "/kennis/vloerisolatie", "/regio/overijssel/deventer"])
  const dev = rows.find(r => r.page === "/regio/overijssel/deventer")!
  assert.equal(dev.items[0].kind, "seo")
  assert.ok(dev.blockedUntil)
  assert.equal(rows.find(r => r.page === "/kennis/nieuw")!.blockedUntil, null)
})
