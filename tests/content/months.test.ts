// Clicks per maand: optellen per kalendermaand, onvolledige eerste maand weg, lopende maand gemarkeerd
import { test } from "node:test"
import assert from "node:assert/strict"
import { monthLabel, monthTick, perMonth } from "../../lib/months"

const day = (d: string, clicks: number) => ({ keys: [d], clicks, impressions: clicks * 10, ctr: 0, position: 0 })

test("telt per maand op, laat een halve eerste maand weg en markeert de lopende maand", () => {
  const rows = [day("2026-10-20", 5), day("2026-10-31", 5), day("2026-11-01", 3), day("2026-11-30", 4), day("2026-12-01", 2), day("2026-12-15", 1)]
  const m = perMonth(rows)
  assert.deepEqual(m.map(x => [x.key, x.clicks]), [["2026-11", 7], ["2026-12", 3]])
  assert.equal(m[0].partial, false)
  assert.equal(m[1].partial, true)
  assert.match(monthLabel(m[1]), /december 2026 \(t\/m 15e, loopt nog\)/)
  assert.equal(monthTick("2027-01"), "jan '27")
})
