// P1.7: vaste volgorde. Technische blokkade > meetfout > bijna pagina 1 > groeiende content > nieuwe kans > weinig vraag.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { ideaTier, seoTier } from "../../lib/order"
import { sortByPriority } from "../../lib/taskset"

const t = (key: string, signal: any) => ({ key, signal: { priority: "middel", score: 1, metrics: {}, ...signal } }) as any

test("volgorde: blokkade, meetfout, bijna pagina 1, groei, nieuwe kans, weinig vraag", () => {
  const list = [
    t("weinig", { kind: "kans", priority: "hoog", score: 900, metrics: { position: 4, impressions: 3 } }),
    t("nieuw", { kind: "kans", priority: "hoog", score: 800, metrics: { position: 25, impressions: 400 } }),
    t("groei", { kind: "stijger", priority: "laag", metrics: { position: 30, impressions: 80 } }),
    t("bijna", { kind: "kans", priority: "laag", metrics: { position: 13, impressions: 120 } }),
    t("meetfout", { kind: "techniek", priority: "hoog", score: 10050, tech: { type: "datakwaliteit", pages: [], check: { id: "x" } } }),
    t("sitemap", { kind: "techniek", priority: "hoog", score: 20071, tech: { type: "sitemap-fout", pages: [] } }),
  ]
  assert.deepEqual([...list].sort(sortByPriority).map(x => x.key), ["sitemap", "meetfout", "bijna", "groei", "nieuw", "weinig"])
})

test("contentkansen: groei vóór nieuwe kans, te weinig bewijs achteraan", () => {
  assert.equal(ideaTier({ origin: "groei" }), 3)
  assert.equal(ideaTier({ origin: "zoekdata", insight: { proof: "voldoende" } }), 4)
  assert.equal(ideaTier({ origin: "actualiteit", insight: { proof: "te-weinig" } }), 5)
  assert.equal(seoTier({ kind: "eigen", metrics: {} }), 4)   // eigen taak zonder cijfers is geen "weinig vraag"
})

test("geen onbewezen claim over het vertrouwen van Google", () => {
  for (const f of ["lib/server/dashboard.ts", "lib/diagnosis.ts", "lib/signals.ts"]) {
    assert.doesNotMatch(readFileSync(join(__dirname, "..", "..", f), "utf8"), /vertrouwen (van Google|in de sitemap) daalt|kost crawlbudget en vertrouwen/i, f)
  }
})
