// Tests voor de klantvraag-analyse: classificatie, nieuwsfilter, zoekwoordrelevantie en dubbele content.
// Draaien: npm run test:content
import { test } from "node:test"
import assert from "node:assert/strict"
import { assessNews, classify, focusOf, keywordRelevance, rateKeywords, sameMainQuestion } from "../../lib/content/customer"

test("nieuws: Schiphol-zonnepark wordt afgewezen", () => {
  const a = assessNews("Zonnepark bij Schiphol dat piloten verblindde weer in gebruik", "Het zonnepark naast de Polderbaan dat piloten verblindde, ligt er weer.")
  assert.equal(a.decision, "afwijzen"); assert.equal(a.kind, "buiten")
})
test("nieuws: cv-storing door vorst is een reparatievraag", () => {
  assert.equal(assessNews("Vorst legt druk op cv-markt", "Door de vorst zijn veel cv-ketels kapot; monteurs hebben het druk.").kind, "reparatie")
  assert.equal(assessNews("Lege accu's en kapotte cv-ketels", "De kou zorgt voor storingen.").decision, "afwijzen")
})
test("nieuws: ISDE-wijziging is relevant met een concrete klantvraag", () => {
  const a = assessNews("ISDE 2027: subsidie voor isolatieglas en spouwmuurisolatie omlaag", "Vanaf 1 januari krijgen huiseigenaren minder subsidie voor isolatieglas.")
  assert.equal(a.decision, "relevant"); assert.equal(a.kind, "E"); assert.match(a.question || "", /subsidie/)
})
test("nieuws: misleidende thuisbatterij-verkoop wordt 'bestaande pagina bijwerken'", () => {
  assert.equal(assessNews("Misleidende terugverdientijden bij thuisbatterijen", "Consumentenbond waarschuwt voor verkopers die onjuiste terugverdientijden noemen.").decision, "bijwerken")
})
test("nieuws: een voorstel wordt als voorstel herkend", () => {
  assert.equal(assessNews("Kabinet wil ISDE-subsidie inkomensafhankelijk maken", "Een ambtelijk voorstel om de warmtepompsubsidie vanaf 2028 inkomensafhankelijk te maken.").proposal, true)
})
test("nieuws: zonder klantvraag geen kans", () => {
  const a = assessNews("Animo voor zonnepanelen groeit", "Steeds meer Nederlanders hebben zonnepanelen.")
  assert.equal(a.decision, "afwijzen"); assert.equal(a.kind, "nieuws")
})
test("klantvragen: de zes soorten", () => {
  assert.ok(["A", "B"].includes(classify("Kun je een vochtige kruipruimte zomaar isoleren?").kind))
  assert.equal(classify("Waarom blijft je huis koud en wat kun je eraan doen?").kind, "A")
  assert.equal(classify("Kan een warmtepomp in een rijtjeshuis?").kind, "B")
  assert.equal(classify("Wat bespaar je met vloerisolatie?").kind, "C")
  assert.equal(classify("HR++ of triple glas?").kind, "D")
  assert.equal(classify("ISDE-subsidie 2027").kind, "E")
  assert.equal(classify("Hoe wordt spouwmuurisolatie aangebracht?").kind, "F")
})
test("zoekwoorden: geen warmtepompbesparing als bewijs voor EMS", () => {
  const ems = focusOf("Wat is een EMS en wanneer heb je het thuis nodig?")
  assert.equal(keywordRelevance("besparing hybride warmtepomp", ems).relevance, "niet")
  assert.equal(keywordRelevance("wat is een ems systeem", ems).relevance, "direct")
  assert.equal(keywordRelevance("thuisbatterij kopen", ems).relevance, "indirect")
})
test("zoekwoorden: geen isolatiezoekwoorden bij slimme apparaten", () => {
  const slim = focusOf("Wat betekenen slimme apparaten voor jou als het salderen stopt?")
  for (const q of ["subsidie isolatie arnhem", "hoeveel graden scheelt spouwmuurisolatie", "beste dakisolatie", "isolatie subsidie overijssel"]) assert.equal(keywordRelevance(q, slim).relevance, "niet", q)
  assert.equal(keywordRelevance("salderen stopt slimme apparaten", slim).relevance, "direct")
})
test("zoekwoorden: koud huis en vochtige kruipruimte", () => {
  const koud = focusOf("Waarom blijft je huis koud en wat kun je eraan doen?")
  assert.equal(keywordRelevance("waarom is mijn huis zo koud", koud).relevance, "direct")
  assert.equal(keywordRelevance("hoeveel graden scheelt spouwmuurisolatie", koud).relevance, "indirect")
  const kr = focusOf("Kun je een vochtige kruipruimte zomaar isoleren?")
  assert.equal(keywordRelevance("vochtige kruipruimte isoleren", kr).relevance, "direct")
  assert.equal(keywordRelevance("kruipruimte isoleren kosten", kr).relevance, "indirect")
})
test("zoekwoorden: andere intentie, plaatsnaam, zonnepark", () => {
  const wp = focusOf("Subsidie voor een warmtepomp: dit kun je krijgen")
  assert.equal(keywordRelevance("hybride warmtepomp subsidie", wp).relevance, "direct")
  assert.equal(keywordRelevance("besparing hybride warmtepomp", wp).relevance, "indirect")
  // Locatie-intentie is niet relevant voor een algemene vraag (hoort bij de regiopagina)
  assert.equal(keywordRelevance("subsidie warmtepomp zwolle", wp, q => /zwolle/.test(q)).relevance, "niet")
  assert.equal(keywordRelevance("subsidie zonnepanelen deventer", focusOf("Zonnepark bij Schiphol dat piloten verblindde")).relevance, "niet")
})
test("zoekwoorden: direct eerst, niet-relevante vallen weg", () => {
  const r = rateKeywords([{ query: "besparing hybride warmtepomp", impressions: 114, clicks: 0, position: 9 }, { query: "ems thuisbatterij", impressions: 12, clicks: 0, position: 14 }, { query: "thuisbatterij kopen", impressions: 30, clicks: 1, position: 20 }], focusOf("Wat is een EMS en wanneer heb je het thuis nodig?"))
  assert.deepEqual(r.map(k => [k.query, k.relevance]), [["ems thuisbatterij", "direct"], ["thuisbatterij kopen", "indirect"]])
})
test("dubbel: EMS en slimme apparaten zijn verwant maar verschillend", () => {
  const d = sameMainQuestion({ title: "Slimme apparaten in huis: hoe kun je energie besparen?" }, { title: "Wat is een EMS en wanneer heb je het thuis nodig?" })
  assert.equal(d.same, false); assert.equal(d.related, true)
})
test("dubbel: bestaand subsidieartikel herkend, gedeeld 'warmtepomp' is niet genoeg", () => {
  assert.equal(sameMainQuestion({ title: "Subsidie voor een warmtepomp: dit kun je krijgen" }, { title: "Slimme warmtepomp subsidie vanaf 2027: wat nu?" }).same, true)
  assert.equal(sameMainQuestion({ title: "Wat kost een warmtepomp?" }, { title: "Waar plaats je een warmtepomp in een kleine tuin?" }).same, false)
})
