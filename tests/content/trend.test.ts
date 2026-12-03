// Groen/rood bij cijfers op Experimenten: beter of slechter dan het vergelijkingspunt
import { test } from "node:test"
import assert from "node:assert/strict"
import { trend, versusGoal } from "../../lib/trend"

test("meer klikken of vertoningen is beter, een lagere positie ook", () => {
  assert.equal(trend(100, 130), "beter")
  assert.equal(trend(100, 70), "slechter")
  assert.equal(trend(12.4, 8.1, "positie"), "beter")      // van plek 12 naar 8
  assert.equal(trend(5, 9, "positie"), "slechter")
})

test("verschillen binnen de meetruis blijven neutraal", () => {
  assert.equal(trend(1000, 1020), "gelijk")                 // 2%
  assert.equal(trend(3, 3), "gelijk")
  assert.equal(trend(8.0, 8.05, "positie"), "gelijk")
  assert.equal(trend(null, 5), null)
})

test("doelcijfer t.o.v. de succesgrens", () => {
  assert.equal(versusGoal(60, 50), "beter")
  assert.equal(versusGoal(40, 50), "slechter")
  assert.equal(versusGoal(40, null), null)
})
