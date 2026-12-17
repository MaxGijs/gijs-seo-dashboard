// Verschil met de vorige contentmeting
import { test } from "node:test"
import assert from "node:assert/strict"
import { stepDelta } from "../../lib/content/delta"

test("gelijk blijft ±0, meer is +n", () => {
  assert.deepEqual(stepDelta(2, 2), { d: 0, text: "±0", better: null })
  assert.deepEqual(stepDelta(3, 2), { d: 1, text: "+1", better: true })
  assert.equal(stepDelta(1, 3)!.text, "−2")
  assert.equal(stepDelta(1, 3)!.better, false)
})

test("positie: lager is beter; zonder vorige meting geen verschil", () => {
  const p = stepDelta(8.7, 10.2, "position")!
  assert.equal(p.better, true)
  assert.match(p.text, /^−1,5$/)
  assert.equal(stepDelta(5, null), null)
})
