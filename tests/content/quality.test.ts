// P2.10: kwaliteitsblok van de contentagent
import { test } from "node:test"
import assert from "node:assert/strict"
import { contentQuality } from "../../lib/content/quality"
import { reasonTag } from "../../lib/content/feedback"

const idea = (id: string, status: string, score: number, created: string, extra: Record<string, unknown> = {}) =>
  ({ id, title: `Kans ${id}`, status, origin: "zoekdata", created_at: `${created}T10:00:00Z`, score, score_override: null, score_history: [], feedback: [], decision_note: null, ...extra }) as any

test("acceptatie, afwijzing, redenen, herberekening en maandtrend", () => {
  const q = contentQuality([
    idea("a", "gepubliceerd", 70, "2026-11-03"),
    idea("b", "geaccepteerd", 60, "2026-11-10"),
    idea("c", "afgewezen", 40, "2026-11-12", { feedback: [{ tag: reasonTag("doelgroep"), at: "x" }] }),
    idea("d", "afgewezen", 30, "2026-12-01"),
    idea("e", "verlopen", 20, "2026-12-01"),
    idea("f", "nieuw", 50, "2026-12-02", { score_history: [{ model: "v3.1", score: 62, at: "x" }] }),
    idea("g", "samengevoegd", 99, "2026-12-02"),
  ], 2, "2026-12-02")
  assert.equal(q.total, 6)                       // samengevoegd telt niet
  assert.equal(q.accepted, 2); assert.equal(q.rejected, 2); assert.equal(q.archived, 1); assert.equal(q.open, 1)
  assert.equal(q.acceptRate, 0.5)
  assert.equal(q.avgScore.accepted, 65)
  assert.deepEqual(q.reasons.map(r => [r.code, r.n]), [["doelgroep", 1]])
  assert.equal(q.unexplained, 1)
  assert.deepEqual({ ideas: q.rescore.ideas, down: q.rescore.down, avg: q.rescore.avgChange }, { ideas: 1, down: 1, avg: -12 })
  assert.deepEqual(q.months.map(m => [m.month, m.proposed, m.accepted, m.rejected]), [["2026-11", 3, 2, 1], ["2026-12", 3, 0, 1]])
})

// P2.11: Clarity en CrUX zijn een toekomstige uitbreiding, geen urgente fout
import { readFileSync } from "node:fs"
import { join } from "node:path"
test("Clarity en CrUX staan onder 'Toekomstige uitbreiding' en tellen niet mee in de status", () => {
  const ds = readFileSync(join(__dirname, "..", "..", "components/views/DataStatusView.tsx"), "utf8")
  assert.match(ds, /Toekomstige uitbreiding — nog niet gekoppeld/)
  assert.match(ds, /data\.jobs\.filter\(j => !notLinked\(j\)\)\.map\(jobState\)/)
  assert.match(readFileSync(join(__dirname, "..", "..", "components/dashboard/CruxTrend.tsx"), "utf8"), /Toekomstige uitbreiding/)
})
