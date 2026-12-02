// P1.6: filters van het compacte Experimenten-overzicht
import { test } from "node:test"
import assert from "node:assert/strict"
import { unitFacts } from "../../lib/expFilters"

const exp = (o: Record<string, any>) => ({ id: "x", advice_key: "k", description: "", changed_at: "2026-11-01", baseline: {}, result_14d: null, result_28d: null, result_56d: null, outcome: null, query: null, page: "/a", created_at: "2026-11-01", kind: "experiment", ...o }) as any

test("afgerond, lopend en beïnvloed/ongeldig", () => {
  assert.ok(unitFacts([exp({ outcome: "succesvol" })], "2026-12-02").flags.has("afgerond"))
  const inv = unitFacts([exp({ outcome: "beinvloed" })], "2026-12-02").flags
  assert.ok(inv.has("beinvloed")); assert.ok(!inv.has("afgerond"))
  assert.ok(unitFacts([exp({ changed_at: "2026-11-28" })], "2026-12-02").flags.has("lopend"))
})

test("een meting die dagen te laat is, vraagt actie", () => {
  const f = unitFacts([exp({ changed_at: "2026-10-01" })], "2026-12-02")
  assert.ok(f.late)
  assert.ok(f.flags.has("actie"))
  const fresh = unitFacts([exp({ changed_at: "2026-11-30" })], "2026-12-02")
  assert.ok(!fresh.flags.has("actie"))
})
