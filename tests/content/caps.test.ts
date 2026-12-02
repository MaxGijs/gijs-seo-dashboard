// P1.8: scoreplafonds. Zonder geldige directe zoekvraag hooguit 50; aangenomen commerciële aansluiting
// hooguit 8 punten; minder dan 10 directe vertoningen = te weinig bewijs (tenzij sterk nieuws).
import { test } from "node:test"
import assert from "node:assert/strict"
import { ASSUMED_SCAN_MAX, proofOf, scoreIdea, type ScoreInput } from "../../lib/content/model"
import { relevanceGate } from "../../lib/content/gate"

const base: ScoreInput = {
  origin: "zoekdata", ageDays: null, service: "warmtepomp", impact: "overig", kind: "B",
  concepts: ["warmtepomp"], demand: 400, keywordCount: 3, reliability: "eigen-data", capacity: "normaal", rejectedSimilar: 0,
}

test("zonder geldige directe zoekvraag: hooguit 50", () => {
  for (const demand of [0, 4, 9]) {
    const r = scoreIdea({ ...base, demand, keywordCount: demand ? 1 : 0, origin: "actualiteit", ageDays: 3, reliability: "overheid" })
    assert.ok(r.score <= 50, `score ${r.score} bij ${demand} vertoningen`)
    assert.ok(r.factors.some(f => f.startsWith("Maximaal 50")))
  }
  // met genoeg directe vraag geen plafond van 50
  assert.ok(!scoreIdea(base).factors.some(f => f.startsWith("Maximaal 50")))
})

test("aangenomen kans op een aanvraag telt hooguit 8 punten en is gelabeld als aanname", () => {
  const p = scoreIdea({ ...base, kind: "A" }).parts.find(x => x.label === "Kans op energiescanaanvraag")!
  assert.equal(p.basis, "aangenomen")
  assert.ok(p.points <= ASSUMED_SCAN_MAX)
  assert.match(p.why, /Aanname, niet gemeten/)
})

test("te weinig bewijs onder 10 directe vertoningen, behalve bij sterk nieuws", () => {
  assert.equal(proofOf({ ...base, demand: 12 }), "voldoende")
  assert.equal(proofOf({ ...base, demand: 5 }), "te-weinig")
  assert.equal(proofOf({ ...base, demand: 0, origin: "actualiteit", ageDays: 5, reliability: "overheid", kind: "E" }), "sterk-nieuws")
  assert.equal(proofOf({ ...base, demand: 0, origin: "actualiteit", ageDays: 5, reliability: "nieuws", kind: "E" }), "te-weinig")   // gewoon nieuws
  assert.equal(proofOf({ ...base, demand: 0, origin: "actualiteit", ageDays: 5, reliability: "overheid", kind: "nieuws" }), "te-weinig") // geen klantvraag
})

test("bron en titel niet gekoppeld: automatisch afgewezen", () => {
  const g = relevanceGate({ title: "Netbeheerder kondigt hogere nettarieven aan voor huishoudens" }, { title: "Wat kost spouwmuurisolatie?", kind: "C", fit: 20 })
  assert.equal(g.passed, false)
  assert.equal(g.checks.find(c => c.id === "koppeling")!.ok, false)
})
