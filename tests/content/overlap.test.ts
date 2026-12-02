// Overlapcontrole: herkent GIC bestaande content voordat een nieuw artikel wordt voorgesteld?
// De pagina's hieronder zijn testdata: kopjes zoals op groeninjestraat.nl, de tekst eronder is verzonnen opvultekst.
// Draaien: npm run test:content
import { test } from "node:test"
import assert from "node:assert/strict"
import { checkOverlap, type SitePage } from "../../lib/content/overlap"
import { parsePage } from "../../lib/content/pageParse"
import { buildIdea, type Ctx, type Draft } from "../../lib/content/build"
import { keywordRelevance, focusOf } from "../../lib/content/customer"
import { blockedBy } from "../../lib/content/questions"

const words = (n: number, topic: string) => Array.from({ length: n }, (_, i) => (i % 12 === 0 ? topic : ["de", "woning", "warmte", "glas", "binnen", "buiten", "lucht", "kamer", "temperatuur", "verschil", "muur", "advies"][i % 12])).join(" ")
const sec = (level: 1 | 2 | 3, heading: string, n: number, topic = "isolatie") => ({ level, heading, text: n ? words(n, topic) : "", words: n })

const GLAS: SitePage = {
  path: "/maatregelen/isolatieglas", title: "Isolatieglas laten plaatsen | Gijs", h1: "Isolatieglas laten plaatsen in je bestaande kozijnen", type: "maatregel",
  sections: [
    sec(1, "Isolatieglas laten plaatsen in je bestaande kozijnen", 40),
    sec(2, "Welke soorten isolatieglas zijn er?", 90),
    sec(2, "HR++ of triple glas: wat is het verschil?", 110),
    sec(2, "Condens of ijs op je ramen: wat zegt het over je glas?", 140, "condens"),
    sec(3, "Aan de buitenkant", 50, "condens"),
  ],
}
const KOUD: SitePage = {
  path: "/kennis/waarom-blijft-mijn-huis-koud", title: "Waarom blijft je huis koud? | Gijs", h1: "Waarom blijft je huis koud en wat kun je eraan doen?", type: "artikel",
  sections: [
    sec(1, "Waarom blijft je huis koud en wat kun je eraan doen?", 60, "koud"),
    sec(2, "Waarom voelt je huis koud aan bij 20 graden?", 120, "koud"),
    sec(2, "Waar komt de kou in jouw woning vandaan?", 150, "tocht"),
    sec(2, "Hoeveel graden scheelt spouwmuurisolatie?", 130, "spouwmuurisolatie"),
    sec(2, "Verduurzamen kost geld, maar wat kost niets doen?", 90, "kosten"),
  ],
}
const PAGES = [GLAS, KOUD]

// ── Verplichte regressietests ───────────────────────────────────────────────

test("regressie 1: condens of ijs op dubbel glas staat al op /maatregelen/isolatieglas", () => {
  for (const q of ["Wanneer dubbel glas ijs?", "Condens of ijs op dubbel glas: wat betekent het?"]) {
    const o = checkOverlap(q, PAGES)
    assert.ok(["exact", "semantisch"].includes(o.level), `${q}: ${o.level}`)
    assert.equal(o.matches[0].path, "/maatregelen/isolatieglas")
    assert.equal(o.matches[0].heading, "Condens of ijs op je ramen: wat zegt het over je glas?")
    assert.equal(o.matches[0].sufficient, true)
    assert.equal(o.action, "monitoren")
    assert.equal(o.newArticle, "nee")
    assert.ok(o.matches[0].passage && GLAS.sections![3].text.startsWith(o.matches[0].passage.replace(/ …$/, "")), "passage is letterlijk van de pagina")
  }
})

test("regressie 2: 'Hoeveel graden scheelt spouwmuurisolatie?' is een exacte tussenkop in het koud-huis-artikel", () => {
  const o = checkOverlap("Hoeveel graden scheelt spouwmuurisolatie?", PAGES)
  assert.equal(o.level, "exact")
  assert.equal(o.matches[0].path, "/kennis/waarom-blijft-mijn-huis-koud")
  assert.equal(o.matches[0].heading, "Hoeveel graden scheelt spouwmuurisolatie?")
  assert.equal(o.action, "monitoren")
  assert.equal(o.newArticle, "nee")
})

// ── Scoreberekening: relevantie van de vraag ≠ noodzaak van nieuwe content ──

const kw = (query: string, impressions: number, position = 9) => ({ query, impressions, clicks: 0, position })
const ctx = (extra: Partial<Ctx> = {}): Ctx => ({
  services: ["warmtepomp", "spouwmuurisolatie", "isolatieglas", "vloerisolatie", "dakisolatie", "energiescan"], hasArticles: true,
  queries: [kw("hoeveel graden scheelt spouwmuurisolatie", 41), kw("koud in huis", 20), kw("wanneer dubbel glas ijs", 19), kw("welk dubbel glas ijs", 12), kw("isolatiebedrijf olst", 41), kw("isolatie olst", 52), kw("glasisolatie", 94), kw("spouwmuurisolatie", 235)],
  prevQueries: new Map(), capacity: new Map(), places: new Map(), existing: [], pages: PAGES, ...extra,
})
const draft = (subject: string, extra: Partial<Draft> = {}): Draft => ({ fingerprint: subject, origin: "zoekdata", subject, question: subject, summary: "", whyNow: "", service: null, impact: "advies", regions: [], sources: [], ageDays: null, reliability: "eigen-data", keywords: [], ...extra })
const build = (d: Draft, c = ctx()) => { const b: any = buildIdea(d, c); assert.ok(!("issues" in b), JSON.stringify(b.issues)); return b }
const part = (b: any, label: string) => b.score_parts.find((p: any) => p.label === label)

test("score: al beantwoorde vraag krijgt geen hoge score voor een nieuw artikel, maar blijft relevant", () => {
  const b = build(draft("Hoeveel graden scheelt spouwmuurisolatie?"))
  assert.ok(b.score <= 40, `score ${b.score}`)
  assert.equal(part(b, "Unieke inhoudelijke meerwaarde").points, 0)
  assert.equal(b.advice, "niets")
  assert.equal(b.target_page, "/kennis/waarom-blijft-mijn-huis-koud")
  assert.equal(b.insight.overlap.action, "monitoren")
  assert.ok(b.insight.relevance.points >= 40, `relevantie ${b.insight.relevance.points}`)   // de vraag zelf is wel relevant
  assert.equal(b.priority, "laag")
})

test("score: zonder overlap blijft een waardevolle kans hoog (niet onterecht tegengehouden)", () => {
  const b = build(draft("Kun je een vloer isoleren als je geen kruipruimte hebt?"), ctx({ queries: [kw("vloer isoleren zonder kruipruimte", 80), kw("vloerisolatie zonder kruipruimte", 60)] }))
  assert.equal(b.insight.overlap.action, "nieuw")
  assert.equal(part(b, "Unieke inhoudelijke meerwaarde").points, 10)
  assert.ok(b.score >= 60, `score ${b.score}`)
})

// ── Scenario's ──────────────────────────────────────────────────────────────

test("andere titel, zelfde antwoord: ijs op dubbel glas", () => {
  const o = checkOverlap("IJs op de buitenkant van dubbel glas: is dat erg?", PAGES)
  assert.ok(["exact", "semantisch"].includes(o.level), o.level)
  assert.equal(o.matches[0].path, "/maatregelen/isolatieglas")
})

test("twee artikelen over dezelfde dienst, verschillende vragen: kosten ≠ graden", () => {
  const o = checkOverlap("Wat kost spouwmuurisolatie?", PAGES)
  assert.ok(!["exact", "semantisch"].includes(o.level), o.level)
  assert.notEqual(o.newArticle, "nee")
})

test("maatregelpagina behandelt de vraag voldoende: HR++ of triple glas", () => {
  const o = checkOverlap("Wat is het verschil tussen HR++ en triple glas?", PAGES)
  assert.ok(["exact", "semantisch"].includes(o.level), o.level)
  assert.equal(o.matches[0].heading, "HR++ of triple glas: wat is het verschil?")
  assert.equal(o.action, "monitoren")
})

test("bestaande pagina verwijst er alleen zijdelings naar: niet tegenhouden", () => {
  const o = checkOverlap("Wat kost vloerisolatie per vierkante meter?", PAGES)
  assert.ok(["nieuw", "nieuw-overwegen", "sectie-toevoegen"].includes(o.action), o.action)
  assert.notEqual(o.newArticle, "nee", "geen nieuw artikel geblokkeerd op een zijdelingse vermelding op een andere pagina")
})

test("vraag staat er, maar het antwoord is kort: optimaliseren; met diepgang en vraag: uitzondering met uitleg", () => {
  const kort: SitePage = { ...GLAS, sections: GLAS.sections!.map(s => s.heading.startsWith("Condens") ? { ...s, text: "Condens zegt iets over je glas.", words: 6 } : s) }
  const o = checkOverlap("Wanneer dubbel glas ijs?", [kort, KOUD])
  assert.equal(o.action, "optimaliseren")
  assert.equal(o.matches[0].sufficient, false)
  const u = checkOverlap("Wanneer dubbel glas ijs?", [kort, KOUD], [], { demand: 250, kind: "A" })
  assert.equal(u.action, "nieuw-overwegen")
  assert.match(u.exception || "", /kort .* maatregelpagina/)
})

test("twee eigen pagina's met dezelfde vraag: SEO-overlap onderzoeken", () => {
  const dubbel: SitePage = { path: "/kennis/spouwmuurisolatie-effect", title: "Spouwmuurisolatie", h1: "Spouwmuurisolatie: wat levert het op?", type: "artikel", sections: [sec(2, "Hoeveel graden scheelt spouwmuurisolatie?", 100, "spouwmuurisolatie")] }
  const o = checkOverlap("Hoeveel graden scheelt spouwmuurisolatie?", [...PAGES, dubbel])
  assert.equal(o.action, "consolideren")
  assert.equal(o.newArticle, "nee")
})

test("klantvraag die per e-mail binnenkomt met weinig vertoningen: wel een kans, zonder verzonnen cijfers", () => {
  const b = build(draft("Mag ik als huurder zelf spouwmuurisolatie laten aanbrengen?", { origin: "handmatig", reliability: "medewerker", potential: ["komt regelmatig binnen per e-mail (volgens de medewerker)"] }), ctx({ queries: [] }))
  assert.equal(b.insight.overlap.action !== "monitoren", true)
  assert.equal(b.insight.demandDirect, 0)
  assert.ok(b.score >= 45, `score ${b.score}`)
  assert.ok(b.insight.uncertainty.some((u: string) => /Geen gemeten zoekvraag/.test(u)))
})

test("feedback 'Staat al op de site' bij uitstellen of afwijzen telt mee, ook met een andere titel", () => {
  const rejected = [{ id: "r1", title: "Wanneer dubbel glas ijs en hoe werkt isolatieglas?", status: "later", created_at: new Date().toISOString(), insight: { question: "Wanneer dubbel glas ijs?" }, decision_note: "Staat al op de site: /maatregelen/isolatieglas. Alleen monitoren." }]
  const o = checkOverlap("Wanneer dubbel glas ijs?", [], rejected as any)
  assert.equal(o.ideas[0].path, "/maatregelen/isolatieglas")
  assert.equal(o.action, "monitoren")
  assert.ok(blockedBy("Wanneer krijgt dubbel glas ijs?", rejected as any), "zelfde vraag met andere titel komt niet terug")
})

// ── Zoekintentie ────────────────────────────────────────────────────────────

test("zoekwoorden: bedrijf, plaats en algemene termen tellen niet als direct", () => {
  const glas = focusOf("Condens of ijs op dubbel glas: wat betekent het?")
  assert.equal(keywordRelevance("isolatiebedrijf olst", glas).relevance, "niet")
  assert.equal(keywordRelevance("isolatie olst", glas, q => /olst/.test(q)).relevance, "niet")
  assert.equal(keywordRelevance("wanneer dubbel glas ijs", glas).relevance, "direct")
  const graden = focusOf("Hoeveel graden scheelt spouwmuurisolatie?")
  assert.notEqual(keywordRelevance("koud in huis", graden).relevance, "direct")
  assert.equal(keywordRelevance("hoeveel graden scheelt spouwmuur isolatie", graden).relevance, "direct")
  assert.notEqual(keywordRelevance("wat kost spouwmuurisolatie", graden).relevance, "direct")
  const hybride = focusOf("Hybride of volledig elektrische warmtepomp?")
  assert.notEqual(keywordRelevance("warmtepomp rijtjeshuis", hybride).relevance, "direct")
  assert.equal(keywordRelevance("hybride of all electric warmtepomp", hybride).relevance, "direct")
})

// ── Inventaris van een pagina ───────────────────────────────────────────────

test("pagina lezen: H1, H2/H3 met de tekst eronder en datums", () => {
  const html = `<html><head><title>Test | Gijs</title><meta property="article:published_time" content="2026-11-20T08:00:00Z"><script type="application/ld+json">{"dateModified":"2026-11-28"}</script></head>
  <body><header><nav>Menu Home Kennis</nav></header><main><h1>Waarom blijft je huis koud?</h1><p>Intro over kou.</p>
  <h2>Hoeveel graden scheelt spouwmuurisolatie?</h2><p>Een gevulde spouw scheelt vaak een paar graden aan de binnenkant van de muur.</p>
  <h3>Bij een oude woning</h3><p>Extra uitleg.</p><h2>Wat kost niets doen?</h2><p>Kosten &amp; baten.</p></main><footer>Voettekst</footer></body></html>`
  const p = parsePage(html)
  assert.equal(p.h1, "Waarom blijft je huis koud?")
  assert.equal(p.published, "2026-11-20")
  assert.equal(p.modified, "2026-11-28")
  const h2 = p.sections.find(s => s.heading === "Hoeveel graden scheelt spouwmuurisolatie?")!
  assert.equal(h2.level, 2)
  assert.match(h2.text, /^Een gevulde spouw scheelt vaak een paar graden/)
  assert.match(h2.text, /Bij een oude woning\. Extra uitleg/)   // H3 hoort bij de H2
  assert.equal(p.sections.find(s => s.heading === "Wat kost niets doen?")!.text, "Kosten & baten.")
  assert.ok(!p.sections.some(s => /Menu|Voettekst/.test(s.text)))
})
