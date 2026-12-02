// Tests voor de klantvraaggestuurde contentkansen-engine (model v3): scoremodel, zoekwoordrelevantie in
// buildIdea, klantvragen uit Search Console, groeiende artikelen, samenvoegen en afwijzingen.
// De zoekdata hieronder is verzonnen testdata (geen echte Search Console-cijfers).
// Draaien: npm run test:content
import { test } from "node:test"
import assert from "node:assert/strict"
import { buildIdea, existingAnswer, newsDraft, type Ctx, type Draft } from "../../lib/content/build"
import { blockedBy, growthDrafts, isGrowing, questionDrafts } from "../../lib/content/questions"
import { similarity } from "../../lib/content/merge"
import { assessNews } from "../../lib/content/customer"
import { scoreIdea, SCORE_MODEL } from "../../lib/content/model"

const kw = (query: string, impressions: number, position = 9) => ({ query, impressions, clicks: 0, position })
const SERVICES = ["warmtepomp", "zonnepanelen", "thuisbatterij", "spouwmuurisolatie", "vloerisolatie", "isolatieglas", "dakisolatie", "energiescan"]
function ctxWith(extra: Partial<Ctx> = {}): Ctx {
  return {
    services: SERVICES, hasArticles: true,
    queries: [
      kw("besparing hybride warmtepomp", 120), kw("isolatie subsidie 2027", 200), kw("slimme apparaten salderen", 40),
      kw("energiemanagementsysteem kopen", 35), kw("ems thuisbatterij", 22), kw("kruipruimte vochtig isoleren", 60),
      kw("vochtige kruipruimte", 45), kw("huis blijft koud", 80), kw("waarom blijft mijn huis koud", 70), kw("vloer koud ondanks verwarming", 25),
    ],
    prevQueries: new Map([["huis blijft koud", 20], ["waarom blijft mijn huis koud", 10]]),
    capacity: new Map(), places: new Map(), existing: [],
    ...extra,
  }
}
const draft = (subject: string, extra: Partial<Draft> = {}): Draft => ({
  fingerprint: subject, origin: "handmatig", subject, summary: "", whyNow: "", service: null, impact: "advies", regions: [], sources: [],
  ageDays: null, reliability: "medewerker", keywords: [], ...extra,
})
const build = (d: Draft, ctx = ctxWith()) => { const b: any = buildIdea(d, ctx); assert.ok(!("issues" in b), JSON.stringify(b.issues)); return b }
const part = (b: any, label: string) => b.score_parts.find((p: any) => p.label === label)
const directQs = (b: any) => b.keywords.filter((k: any) => k.relevance === "direct").map((k: any) => k.query)

// ── Validatiecases uit de opdracht ──────────────────────────────────────────

test("validatie 1: Schiphol-zonnepark wordt afgewezen en krijgt geen kans", () => {
  const a = assessNews("Zonnepark bij Schiphol dat piloten verblindde weer in gebruik", "Het zonnepark naast de Polderbaan ligt er weer.")
  assert.equal(a.decision, "afwijzen")
})

test("validatie 2: cv-ketel kapot door vorst is een reparatievraag en scoort laag", () => {
  const a = assessNews("Vorst legt druk op cv-markt", "Door de vorst zijn veel cv-ketels kapot; monteurs hebben het druk.")
  assert.equal(a.kind, "reparatie")
  const b = build(draft("Vorst legt druk op cv-markt", { kind: "reparatie" }))
  assert.ok(b.score <= 30, `score ${b.score}`)
})

test("validatie 3: vochtige kruipruimte is een relevant woningprobleem met gemeten zoekvraag", () => {
  const b = build(draft("Kun je een vochtige kruipruimte zomaar isoleren?"))
  assert.equal(b.insight.kind, "A")
  assert.deepEqual(directQs(b).sort(), ["kruipruimte vochtig isoleren", "vochtige kruipruimte"])
  assert.ok(b.score >= 65, `score ${b.score}`)
  assert.equal(part(b, "Zoekvraag (gemeten)").basis, "gemeten")
})

test("validatie 4: een groeiend artikel over een koud huis is een onderzoeksrichting, geen bewezen kans", () => {
  const ctx = ctxWith({ queries: ctxWith().queries.filter(q => !/vloer/.test(q.query)) })
  const g = growthDrafts([{ id: "k1", title: "Waarom blijft je huis koud en wat kun je eraan doen?", path: "/kennis/waarom-blijft-mijn-huis-koud", imp7: 120, prev7: 40, days: 14, queries: [kw("waarom blijft mijn huis koud", 70)] }], ctx)
  assert.equal(g.drafts.length, 1)
  const b = build(g.drafts[0], ctx)
  assert.equal(b.origin, "groei")
  assert.ok(b.score <= 60, `score ${b.score}`)
  assert.equal(b.advice, "bijwerken")
  assert.ok(b.insight.uncertainty.some((u: string) => /vroeg signaal/.test(u)))
  assert.notEqual(part(b, "Groeipotentieel").basis, "gemeten")
})

test("validatie 5: EMS en slimme apparaten zijn verwant maar blijven aparte kansen", () => {
  const ems = build(draft("Wat is een energiemanagementsysteem (EMS) en heb je het nodig?"))
  const slim = build(draft("Wat betekenen slimme apparaten voor jou als het salderen stopt?"))
  const lite = (id: string, b: any) => ({ id, title: b.title, status: "nieuw", service: "thuisbatterij", impact: "advies", keywords: b.keywords, sources: [], regions: [], related_pages: [], why_now: "", summary: "", score: b.score, priority: b.priority, target_page: null, advice: "nieuw", insight: b.insight } as any)
  assert.equal(similarity(lite("a", ems), lite("b", slim)), null)
})

test("validatie 6: geen isolatiezoekwoorden bij slimme apparaten", () => {
  const b = build(draft("Wat betekenen slimme apparaten voor jou als het salderen stopt?"))
  assert.ok(!directQs(b).some((q: string) => /isol/.test(q)), directQs(b).join(", "))
  assert.ok(!b.keywords.some((k: any) => /isol/.test(k.query) && k.relevance === "direct"))
})

test("validatie 7: warmtepompbesparing telt niet als bewijs voor EMS", () => {
  const b = build(draft("Wat is een energiemanagementsysteem (EMS) en heb je het nodig?"))
  assert.ok(!directQs(b).includes("besparing hybride warmtepomp"))
  assert.equal(b.insight.demandDirect, 35 + 22)
})

test("validatie 8: bestaand subsidieartikel wordt herkend: bijwerken in plaats van nieuw", () => {
  const ctx = ctxWith({ existing: [{ id: "p1", fingerprint: "x", origin: "actualiteit", status: "gepubliceerd", service: null, sources: [], created_at: "2026-10-01", title: "Subsidie voor je huis in het nieuwe jaar: zo pak je het aan", published_url: "https://www.groeninjestraat.nl/kennis/isde-subsidie-2027-wijzigingen" } as any] })
  assert.equal(existingAnswer("Isolatieglas en spouwmuurisolatie: minder ISDE-subsidie vanaf 2027", ctx)?.level, "thema")
  const b = build(draft("Isolatieglas en spouwmuurisolatie: minder ISDE-subsidie vanaf 2027"), ctx)
  assert.equal(b.advice, "bijwerken")
  assert.equal(b.target_page, "/kennis/isde-subsidie-2027-wijzigingen")
  assert.match(b.insight.existing, /Deels/)
})

test("validatie 9: nieuw onderwerp zonder Search Console-data wordt beoordeeld zonder verzonnen cijfers", () => {
  const b = build(draft("Is een warmtepompboiler iets voor een appartement?"), ctxWith({ queries: [], prevQueries: new Map() }))
  assert.equal(b.insight.demandDirect, 0)
  assert.equal(part(b, "Zoekvraag (gemeten)").points, 0)
  assert.equal(b.reach_value, "Onbekend (niet gemeten)")
  assert.ok(b.insight.uncertainty.some((u: string) => /Geen gemeten zoekvraag/.test(u)))
  assert.ok(!b.insight.evidence.some((e: string) => /^Gemeten: \d/.test(e)))
})

// ── Scoremodel ──────────────────────────────────────────────────────────────

test("scoremodel v3: onderdelen tellen op tot 100 en hebben elk een basis", () => {
  const b = build(draft("Kun je een vochtige kruipruimte zomaar isoleren?"))
  assert.equal(b.score_model, SCORE_MODEL)
  const parts = b.score_parts.filter((p: any) => p.label !== "Correctie")
  assert.equal(parts.reduce((s: number, p: any) => s + p.max, 0), 100)
  assert.ok(parts.every((p: any) => ["gemeten", "afgeleid", "aangenomen"].includes(p.basis)))
  assert.equal(part(b, "Klantprobleem of informatiebehoefte").max, 25)
  assert.equal(part(b, "Aansluiting op Gijs").max, 20)
  assert.equal(part(b, "Zoekvraag (gemeten)").max + part(b, "Groeipotentieel").max, 20)
  assert.equal(part(b, "Kans op energiescanaanvraag").max, 15)
})

test("scoremodel v3: beperkingen (nieuws ≤ 40, voorstel ≤ 60, buiten Gijs ≤ 30)", () => {
  const base = { origin: "actualiteit" as const, ageDays: 2, service: null, impact: "regelgeving" as const, concepts: ["subsidie"], demand: 900, keywordCount: 5, indirectDemand: 0, growth: { prev: 100, cur: 900 }, potential: [], coverage: "geen" as const, reliability: "overheid" as const, capacity: "normaal" as const, rejectedSimilar: 0, feedback: { reasons: [], actWeight: 1 } }
  assert.ok(scoreIdea({ ...base, kind: "nieuws" } as any).score <= 40)
  assert.ok(scoreIdea({ ...base, kind: "E", proposal: true } as any).score <= 60)
  assert.ok(scoreIdea({ ...base, kind: "buiten", concepts: [] } as any).score <= 30)
})

test("scoremodel v3: gemeten groei alleen bij echte meting, anders 'aangenomen'", () => {
  const g = build(draft("Waarom blijft mijn huis koud?"))
  assert.equal(part(g, "Groeipotentieel").basis, "gemeten")
  const n = build(draft("Waarom blijft mijn huis koud?"), ctxWith({ prevQueries: new Map() }))
  assert.notEqual(part(n, "Groeipotentieel").basis, "gemeten")
})

test("indirecte zoekwoorden tellen niet mee in de zoekvraag", () => {
  const b = build(draft("Kun je een vochtige kruipruimte zomaar isoleren?"))
  const direct = b.keywords.filter((k: any) => k.relevance === "direct").reduce((s: number, k: any) => s + k.impressions, 0)
  assert.equal(b.insight.demandDirect, direct)
  assert.equal(part(b, "Zoekvraag (gemeten)").value ?? direct, direct)
})

// ── Klantvragen-engine ──────────────────────────────────────────────────────

test("klantvragen: varianten van dezelfde vraag worden één kans", () => {
  const { drafts } = questionDrafts(ctxWith(), { now: new Date("2026-11-30") })
  const kruip = drafts.filter(d => /kruipruimte/i.test(d.question || ""))
  assert.equal(kruip.length, 1)
  const qs = kruip[0].keywords.filter(k => k.relevance === "direct").map(k => k.query).sort()
  assert.deepEqual(qs, ["kruipruimte vochtig isoleren", "vochtige kruipruimte"])
  const koud = drafts.filter(d => /koud/i.test(d.question || ""))
  assert.equal(koud.length, 1)
  assert.equal(koud[0].question, "Waarom blijft mijn huis koud?")
})

test("klantvragen: een gepubliceerde of afgewezen kans met dezelfde vraag wordt niet opnieuw voorgesteld", () => {
  const existing = [{ id: "r1", fingerprint: "x", origin: "zoekdata", status: "afgewezen", service: null, sources: [], created_at: "2026-11-01", title: "Waarom blijft mijn huis koud?" } as any]
  const { drafts, skipped } = questionDrafts(ctxWith({ existing }), { now: new Date("2026-11-30") })
  assert.ok(!drafts.some(d => /koud/i.test(d.question || "")))
  assert.ok(skipped.some(s => /eerder afgewezen/.test(s)))
  assert.ok(blockedBy("Waarom blijft mijn huis koud?", existing, new Date("2026-11-30").getTime()))
})

test("klantvragen: een oude afwijzing (> 4 maanden) blokkeert niet meer", () => {
  const existing = [{ id: "r1", title: "Waarom blijft mijn huis koud?", status: "afgewezen", created_at: "2026-01-01" } as any]
  assert.equal(blockedBy("Waarom blijft mijn huis koud?", existing, new Date("2026-11-30").getTime()), null)
})

test("groeiend artikel: drempel en vroege signalen", () => {
  assert.equal(isGrowing({ imp7: 120, prev7: 40 }), true)
  assert.equal(isGrowing({ imp7: 30, prev7: 0 }), false)
  assert.equal(isGrowing({ imp7: 100, prev7: 90 }), false)
})

// ── Nieuws in de pijplijn ───────────────────────────────────────────────────

test("nieuws: waarschuwing over thuisbatterijen wordt 'bestaande pagina bijwerken'", () => {
  const item = { sourceId: "x", url: "https://example.org/a", title: "Misleidende terugverdientijden bij thuisbatterijen", summary: "De Consumentenbond waarschuwt voor verkopers die onjuiste terugverdientijden noemen.", published: "2026-11-25T08:00:00Z", firstSeen: false, services: ["thuisbatterij"], impact: "advies" as const, regions: [] }
  const d = newsDraft({ ...item, assessment: assessNews(item.title, item.summary) }, { publisher: "Consumentenbond", reliability: "voorlichting" }, ctxWith())
  const b = build(d)
  assert.equal(b.advice, "bijwerken")
  assert.match(b.target_page || "", /thuisbatterij/)
})

// ── Afwijzingen verbeteren het systeem ──────────────────────────────────────

test("afwijzing 'geen klantprobleem' verlaagt nieuwe nieuwskansen zonder klantvraag", async () => {
  const { learnFromFeedback, feedbackEffects } = await import("../../lib/content/feedback")
  const l = learnFromFeedback([{ id: "r1", title: "Animo voor zonnepanelen groeit", status: "afgewezen", origin: "actualiteit", feedback: [{ tag: "anders", note: "Puur nieuws, geen klantvraag van de woningeigenaar.", at: "2026-11-01" }] } as any])
  const hit = feedbackEffects(l, { subject: "Steeds meer warmtepompen verkocht", origin: "actualiteit", impact: "overig", regions: [], demand: 0, kind: "nieuws" })
  assert.ok(hit.matches.some(m => /klantprobleem/.test(m.label)))
  const miss = feedbackEffects(l, { subject: "Waarom blijft mijn huis koud?", origin: "zoekdata", impact: "advies", regions: [], demand: 150, kind: "A" })
  assert.ok(!miss.matches.some(m => /klantprobleem/.test(m.label)))
})

// ── Regressies uit de droogloop op het opgeslagen nieuws ────────────────────

test("nieuws: 'elektrische' is geen lekkage (geen reparatievraag)", () => {
  const a = assessNews("Dit huis krijgt net zoveel stroom als een caravan", "Met een warmtepomp en een elektrische auto krijg je vaak het advies om de stroomaansluiting te verzwaren. Is dat nodig?")
  assert.notEqual(a.kind, "reparatie")
  assert.equal(a.decision, "relevant")
  assert.match(a.question || "", /aansluiting verzwaren/)
})
test("nieuws: hogere tarieven van de netbeheerder zijn een nettarievenvraag", () => {
  const a = assessNews("Netbeheerder verhoogt tarieven", "De tarieven van de netbeheerder gaan volgend jaar omhoog; huishoudens betalen meer.")
  assert.equal(a.decision, "relevant"); assert.match(a.question || "", /nettarieven/)
})
test("nieuws: misleiding bij verduurzamen wordt een waarschuwing op een bestaande pagina", () => {
  assert.equal(assessNews("Huiseigenaren misleid over verduurzaming", "Consumenten worden misleid als ze hun huis willen verduurzamen.").decision, "bijwerken")
})
test("nieuws: algemeen begrotingsnieuws zonder gevolg voor de woningeigenaar wordt afgewezen", () => {
  assert.equal(assessNews("Prinsjesdag: investeringen in klimaat en energie", "Het kabinet investeert in een duurzame economie en de aanpak van netcongestie.").decision, "afwijzen")
})

// ── Hoofdvraag gaat voor nieuwsbron en dienstwoorden ────────────────────────

import { classify, sameMainQuestion } from "../../lib/content/customer"

test("een expliciete vraag over stroomuitval is geen 'nieuws zonder klantvraag'", () => {
  const k = classify("Heb je een thuisbatterij nodig als de stroom uitvalt?").kind
  assert.ok(!["nieuws", "reparatie"].includes(k), k)
  assert.notEqual(classify("Wat doe je bij een stroomstoring?").kind, "reparatie")
  const b = build(draft("Heb je een thuisbatterij nodig als de stroom uitvalt?"))
  assert.notEqual(b.insight.kind, "nieuws")
  assert.ok(b.score > 40, `score ${b.score}`)   // niet afgetopt als nieuws
})

test("de hoofdvraag in de titel gaat voor de indeling van het nieuwsbericht", () => {
  const b = build(draft("Nieuwe Denk vooruit-campagne om je voor te bereiden op een noodsituatie", {
    origin: "actualiteit", ageDays: 3, reliability: "overheid", summary: "De overheid vraagt mensen zich voor te bereiden op 72 uur zonder stroom.",
    titleOverride: [{ angle: "neutraal", title: "Heb je een thuisbatterij nodig als de stroom uitvalt?" }],
    assessment: { decision: "relevant", kind: "nieuws", question: null, reasons: [], proposal: false, temporary: false, warning: false } as any,
  }))
  assert.notEqual(b.insight.kind, "nieuws")
  assert.equal(b.insight.question, "Heb je een thuisbatterij nodig als de stroom uitvalt?")
})

test("standaardzinnen achter een nieuwskop maken er geen klantvraag van", () => {
  assert.equal(classify("Animo voor thuisbatterijen groeit: wat betekent dit voor jou?").kind, "nieuws")
  const b = build(draft("Vorst legt druk op cv-markt", { kind: undefined, assessment: { decision: "afwijzen", kind: "reparatie", question: null, reasons: [], proposal: false, temporary: false, warning: false } as any, titleOverride: [{ angle: "neutraal", title: "Vorst legt druk op cv-markt: wat betekent dit voor jou?" }] }))
  assert.equal(b.insight.kind, "reparatie")
})

test("thuisbatterij voor rendement en voor noodstroom zijn geen duplicaten", () => {
  const m = sameMainQuestion({ title: "Is een thuisbatterij rendabel na het einde van salderen?" }, { title: "Heb je een thuisbatterij nodig als de stroom uitvalt?" })
  assert.equal(m.same, false)
  assert.equal(m.differentGoal, true)
  const L = (id: string, title: string) => ({ id, title, status: "nieuw", service: "thuisbatterij", impact: "advies", keywords: [{ query: "thuisbatterij", impressions: 90, clicks: 0, position: 8, relevance: "direct" }, { query: "thuisbatterij kopen", impressions: 40, clicks: 0, position: 9, relevance: "direct" }], sources: [], regions: [], related_pages: [], why_now: "", summary: "", score: 60, priority: "middel", target_page: null, advice: "nieuw" } as any)
  assert.equal(similarity(L("a", "Is een thuisbatterij rendabel na het einde van salderen?"), L("b", "Heb je een thuisbatterij nodig als de stroom uitvalt?")), null)
  // Wel dezelfde vraag anders geformuleerd
  assert.equal(sameMainQuestion({ title: "Wat doet een thuisbatterij bij stroomuitval?" }, { title: "Heb je een thuisbatterij nodig als de stroom uitvalt?" }).same, true)
})

test("'nieuws zonder klantvraag' alleen als er echt geen vraag of keuze is", () => {
  assert.equal(classify("Verkoop warmtepompen bereikt record").kind, "nieuws")
  assert.notEqual(classify("Is een warmtepomp nodig in een nieuwbouwhuis?").kind, "nieuws")
  assert.notEqual(classify("Werkt een thuisbatterij zonder zonnepanelen?").kind, "nieuws")
})

// ── Samenvoegen en groeiende artikelen: geen tegenstrijdige onderbouwing ─────

import { combine, rescoreDemand } from "../../lib/content/merge"
import { consistencyIssues } from "../../lib/content/model"

test("samenvoegen: score en zoekvraag passen bij de samengevoegde zoekwoorden", () => {
  const a = build(draft("Hybride of volledig elektrische warmtepomp?"), ctxWith({ queries: [kw("hybride of volledig elektrische warmtepomp", 60), kw("hybride warmtepomp of all electric", 30), kw("besparing hybride warmtepomp", 100)] }))
  const other = { id: "o", title: "Hybride warmtepomp kiezen", keywords: [{ query: "hybride of all electric warmtepomp", impressions: 25, clicks: 0, position: 12, relevance: "direct" }], score: 95, priority: "hoog", sources: [], regions: [], related_pages: [], why_now: "", summary: "", target_page: null } as any
  const m = combine({ ...a, score_parts: a.score_parts }, null, [other])
  assert.ok(m.score <= a.score + 14, "neemt niet de hogere score van de andere kans over")
  assert.notEqual(m.score, 95)
  assert.deepEqual(consistencyIssues({ ...a, ...m, original: a.original } as any), [])
})

test("samenvoegen zonder scoreonderdelen (oude back-up) wist de onderdelen niet", () => {
  assert.equal(rescoreDemand({ score: 70 } as any, []).parts, undefined)
})

test("groeiende artikelen: dezelfde vervolgvraag maar één keer per scan", () => {
  const ctx = ctxWith({ queries: [kw("hybride of volledig elektrische warmtepomp", 40)] })
  const arts = ["/kennis/a", "/kennis/b", "/kennis/c"].map((path, i) => ({ id: `w${i}`, title: ["Cv-ketel vervangen: gas of warmtepomp?", "Warmtepomp in een rijtjeshuis", "Slimme warmtepomp en subsidie"][i], path, imp7: 120, prev7: 40, days: 14, queries: [] }))
  const qs = growthDrafts(arts, ctx).drafts.map(d => d.question)
  assert.equal(new Set(qs).size, qs.length, qs.join(" | "))
})

// ── Soort content ───────────────────────────────────────────────────────────

import { contentTypeLabel, contentTypeOf, typesForMeasure } from "../../lib/content/contentType"

test("soort content: vastgelegd, anders afgeleid uit het advies; overig met omschrijving", () => {
  assert.equal(contentTypeOf({ advice: "bijwerken" }), "pagina")
  assert.equal(contentTypeOf({ advice: "nieuw" }), "artikel")
  assert.equal(contentTypeOf({ advice: "nieuw", content_type: "overig" }), "overig")
  assert.equal(contentTypeLabel({ content_type: "overig", content_type_note: "FAQ-blok" }), "Overig: FAQ-blok")
  assert.equal(contentTypeLabel({ content_type: "pagina" }), "Aangepaste pagina")
  assert.deepEqual(typesForMeasure(true), ["pagina", "overig"])
  assert.deepEqual(typesForMeasure(false), ["artikel", "overig"])
})

// ── Meetdata na publicatie ──────────────────────────────────────────────────

import { dueDate } from "../../lib/content/plan"
import { pointWindow, updateMeasureDate } from "../../lib/content/update"

test("artikel op 1 december: eerste meting op 8 december (7 dagen), daarna zodra de cijfers compleet zijn", () => {
  assert.equal(dueDate("2026-12-01", "d7"), "2026-12-08")
  assert.equal(dueDate("2026-12-01", "d14"), "2026-12-17")   // 1 t/m 14 dec compleet + 3 dagen Search Console
  assert.equal(dueDate("2026-12-01", "d28"), "2026-12-31")
})

test("aangepaste pagina op 1 december: signalering op 8 december met de dagen erna", () => {
  assert.equal(updateMeasureDate("2026-12-01", 7), "2026-12-08")
  assert.deepEqual(pointWindow("2026-12-01", 7), { start: "2026-12-02", end: "2026-12-07", days: 6 })
  assert.equal(updateMeasureDate("2026-12-01", 14), "2026-12-18")
})

// ── Dashboard: pagina's op plek 1 ───────────────────────────────────────────

import { pagesOnTop, top1MinImpressions } from "../../lib/dashboard"

test("pagina's op plek 1: alleen met genoeg vertoningen, geen merknaam, per pagina geteld", () => {
  assert.equal(top1MinImpressions(28), 20)
  assert.equal(top1MinImpressions(7), 5)
  assert.equal(top1MinImpressions(90), 64)
  const rows = [
    { keys: ["https://www.groeninjestraat.nl/kennis/a", "vochtige kruipruimte isoleren"], impressions: 40, clicks: 5, position: 1.2 },
    { keys: ["https://www.groeninjestraat.nl/kennis/a", "kruipruimte vochtig"], impressions: 25, clicks: 2, position: 1.4 },
    { keys: ["https://www.groeninjestraat.nl/kennis/b", "zeldzaam zoekwoord"], impressions: 2, clicks: 0, position: 1 },      // te weinig vertoningen
    { keys: ["https://www.groeninjestraat.nl/", "groen in je straat"], impressions: 300, clicks: 80, position: 1 },             // merknaam
    { keys: ["https://www.groeninjestraat.nl/maatregelen/dakisolatie", "dakisolatie"], impressions: 90, clicks: 1, position: 6.3 }, // pagina 1, niet plek 1
    { keys: ["https://www.groeninjestraat.nl/kennis/c/", "condens dubbel glas"], impressions: 30, clicks: 3, position: 1.5 },     // afgerond 2
  ]
  const r = pagesOnTop(rows, 20, q => /groen in je straat|gijs/.test(q))
  assert.deepEqual(r.pages.map(p => p.path), ["/kennis/a"])
  assert.equal(r.queries, 2)
  assert.equal(r.page1Pages, 3)   // /kennis/a, /maatregelen/dakisolatie, /kennis/c
})
