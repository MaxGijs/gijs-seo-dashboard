// P0-acceptatie: strengere zoekwoordgroepen en normalisatie. Testdata (geen echte Search Console-cijfers).
import { test } from "node:test"
import assert from "node:assert/strict"
import { buildIdea, type Ctx } from "../../lib/content/build"

const kw = (query: string, impressions: number, position = 9) => ({ query, impressions, clicks: 0, position })

test("acceptatie: 'beste dakisolatie' wordt niet onderbouwd met glas-, plaats- en algemene isolatiezoekwoorden", () => {
  const ctx: Ctx = {
    services: ["dakisolatie", "isolatieglas", "vloerisolatie"], hasArticles: true,
    queries: [kw("glasisolatie", 94), kw("isolatiebedrijf steenwijk", 56), kw("isolatie olst", 52), kw("kruipluik isoleren", 9), kw("website laten maken isolatiespecialisten", 19), kw("woning isoleren met glas", 43), kw("beste dakisolatie", 29), kw("welke dakisolatie", 9), kw("dakisolatie laten plaatsen", 13)],
    prevQueries: new Map(), capacity: new Map(), places: new Map([["olst", { name: "Olst" } as any], ["steenwijk", { name: "Steenwijk" } as any]]), existing: [],
  }
  const b: any = buildIdea({ fingerprint: "t", origin: "zoekdata", subject: "Beste dakisolatie: wat is de beste keuze voor mijn woning?", question: "Beste dakisolatie: wat is de beste keuze voor mijn woning?", summary: "", whyNow: "", service: "dakisolatie", impact: "advies", regions: [], sources: [], ageDays: null, reliability: "eigen-data", keywords: [] }, ctx)
  assert.ok(!("issues" in b), JSON.stringify(b.issues))
  const direct = b.keywords.filter((k: any) => k.relevance === "direct").map((k: any) => k.query).sort()
  assert.deepEqual(direct, ["beste dakisolatie", "welke dakisolatie"])
  for (const q of ["glasisolatie", "isolatiebedrijf steenwijk", "isolatie olst", "kruipluik isoleren", "website laten maken isolatiespecialisten", "woning isoleren met glas"]) assert.ok(!b.keywords.some((k: any) => k.query === q), `${q} hoort niet bij de kans`)
  assert.equal(b.insight.mainQuery.query, "beste dakisolatie")
  assert.equal(b.insight.demandDirect, 38)
  const sh = b.insight.basisShare
  assert.equal(sh.gemeten + sh.afgeleid + sh.aangenomen >= 99, true)
})

// ── Normalisatie ────────────────────────────────────────────────────────────

import { canonicalQueries, mergeRows, normQuery } from "../../lib/queryNorm"

test("acceptatie: 'geïntegreerde' en 'geintegreerde zonnepanelen' vormen één zoekwoord", () => {
  assert.equal(normQuery("Geïntegreerde zonnepanelen"), normQuery("geintegreerde zonnepanelen"))
  const rows = [{ keys: ["geïntegreerde zonnepanelen"], impressions: 125, clicks: 0, ctr: 0, position: 77.3 }, { keys: ["geintegreerde zonnepanelen"], impressions: 118, clicks: 1, ctr: 0, position: 70.4 }]
  const canon = canonicalQueries(rows.map(r => ({ query: r.keys[0], impressions: r.impressions })), new Set())
  const m = mergeRows(rows, canon)
  assert.equal(m.length, 1)
  assert.equal(m[0].impressions, 243)
  assert.equal(m[0].keys[0], "geïntegreerde zonnepanelen")
  assert.deepEqual(canon.get("geintegreerde zonnepanelen")!.variants.sort(), ["geintegreerde zonnepanelen", "geïntegreerde zonnepanelen"])
})

test("normalisatie: meervoud, los/aaneen en hoofdletters; een bestaande beslissing houdt haar schrijfwijze", () => {
  assert.equal(normQuery("Zonnepaneel kosten"), normQuery("zonnepanelen kosten"))
  assert.equal(normQuery("warmtepompen"), normQuery("Warmtepomp"))
  assert.equal(normQuery("dak isolatie"), normQuery("dakisolatie"))
  assert.equal(normQuery("spouw-muur isolatie"), normQuery("spouwmuurisolatie"))
  assert.notEqual(normQuery("dakisolatie"), normQuery("vloerisolatie"))
  assert.notEqual(normQuery("isolatie arnhem"), normQuery("isolatie almelo"))
  const canon = canonicalQueries([{ query: "geïntegreerde zonnepanelen", impressions: 200 }, { query: "geintegreerde zonnepanelen", impressions: 50 }], new Set(["geintegreerde zonnepanelen"]))
  assert.equal(canon.get("geïntegreerde zonnepanelen")!.canonical, "geintegreerde zonnepanelen")
})
