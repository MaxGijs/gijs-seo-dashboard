// Harde relevantiecontrole: woorden in dezelfde betekenis, onderwerp, doelgroep, dienst, bron↔titel, klantvraag.
import { test } from "node:test"
import assert from "node:assert/strict"
import { relevanceGate } from "../../lib/content/gate"
import { conceptsIn, wrongSense } from "../../lib/content/customer"
import { buildIdea, type Ctx } from "../../lib/content/build"

const PIKE = { title: "Christa Pike sinds mislukte executie onterecht in isolatie, zeggen advocaten", summary: "De advocaten van Christa Pike vinden dat ze contact moet kunnen krijgen met andere vrouwen in een gevangenis in Tennessee. Ze zit sinds de mislukte executiepoging onrechtmatig in isolatie." }

test("acceptatie: strafrechtelijke 'isolatie' is geen woningisolatie en wordt afgewezen", () => {
  assert.deepEqual(conceptsIn(`${PIKE.title} ${PIKE.summary}`), [])
  assert.match(wrongSense(`${PIKE.title} ${PIKE.summary}`)[0].why, /afzondering/)
  const g = relevanceGate(PIKE, { title: "Waar moet ik op letten als ik isolatie wil kopen?", kind: "B", fit: 15 })
  assert.equal(g.passed, false)
  assert.equal(g.checks.find(c => c.id === "betekenis")!.ok, false)
  assert.equal(g.checks.find(c => c.id === "onderwerp")!.ok, false)
})

test("acceptatie: het NOS-bericht wordt in buildIdea niet opgeslagen (met reden)", () => {
  const ctx: Ctx = { services: ["spouwmuurisolatie", "dakisolatie"], hasArticles: true, queries: [], capacity: new Map(), places: new Map(), existing: [] }
  const b: any = buildIdea({ fingerprint: "nieuws:x", origin: "actualiteit", subject: PIKE.title, summary: PIKE.summary, whyNow: "", service: null, impact: "overig", regions: [], sources: [{ title: PIKE.title, publisher: "NOS", date: "2026-12-01", reliability: "nieuws" } as any], ageDays: 1, reliability: "nieuws", keywords: [], titleOverride: [{ angle: "neutraal", title: "Waar moet ik op letten als ik isolatie wil kopen?" }] }, ctx)
  assert.ok("issues" in b)
  assert.match(b.issues[0], /Relevantiecontrole/)
})

test("isolatie in de woningbetekenis blijft relevant", () => {
  const g = relevanceGate({ title: "Steeds meer huiseigenaren laten hun spouwmuur isoleren", summary: "Door de hoge energierekening kiezen huiseigenaren vaker voor spouwmuurisolatie." }, { title: "Wat kost spouwmuurisolatie en wat levert het op?", kind: "C", fit: 20 })
  assert.equal(g.passed, true, g.reason || "")
})

test("bron en titel niet gekoppeld: afwijzen", () => {
  const g = relevanceGate({ title: "Netbeheerder verhoogt tarieven voor huishoudens", summary: "Huishoudens betalen volgend jaar meer nettarieven." }, { title: "Welke dakisolatie past bij mijn huis?", kind: "B", fit: 20 })
  assert.equal(g.passed, false)
  assert.equal(g.checks.find(c => c.id === "koppeling")!.ok, false)
})

test("doelgroep: zakelijk of grootschalig nieuws haalt de controle niet", () => {
  const g = relevanceGate({ title: "Glastuinbouw investeert in warmtepompen voor kassen", summary: "Telers in de glastuinbouw schakelen over op grote warmtepompen." }, { title: "Is een warmtepomp iets voor mijn huis?", kind: "B", fit: 20 })
  assert.equal(g.checks.find(c => c.id === "doelgroep")!.ok, false)
})

test("sociale isolatie en ketel/batterij in een andere betekenis tellen niet", () => {
  assert.deepEqual(conceptsIn("Ouderen raken in isolatie door eenzaamheid tijdens de winter, waarschuwt de GGD in een nieuw rapport."), [])
  assert.ok(!conceptsIn("Het kabinet kondigt een batterij aan maatregelen aan tegen de woningnood en hoge huren in steden.").includes("thuisbatterij"))
})
