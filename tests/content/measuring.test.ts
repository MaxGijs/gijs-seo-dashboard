// Iets dat gemeten wordt, wordt pas na de meting een kans. Testdata, geen echte metingen.
import { test } from "node:test"
import assert from "node:assert/strict"
import { measuringPages, waitsFor } from "../../lib/content/measuring"

const TODAY = "2026-12-02"
const art = (path: string, published: string, evals: any = {}) => ({ id: path, title: path, published_url: `https://www.groeninjestraat.nl${path}`, published_at: published, advice: "nieuw", evals, origin: "zoekdata", success_plan: null })

test("gepubliceerd artikel wordt gemeten tot de eindmeting; daarna niet meer", () => {
  const m = measuringPages([art("/kennis/waarom-blijft-mijn-huis-koud", "2026-11-20")], [], TODAY)
  // Artikel uit zoekdata: doel SEO-groei, dus eindmeting na 56 dagen (+3 dagen Search Console)
  assert.equal(m.get("/kennis/waarom-blijft-mijn-huis-koud")?.until, "2027-01-17")
  const done = measuringPages([art("/kennis/oud", "2026-09-01", { d28: { impressions: 500, clicks: 9 } })], [], TODAY)
  assert.equal(done.size, 0)
})

test("bijgewerkte pagina wordt gemeten tot er een eindoordeel is", () => {
  const upd = { id: "u", title: "Condens", published_url: "https://www.groeninjestraat.nl/maatregelen/isolatieglas", published_at: "2026-11-25", advice: "bijwerken", evals: { update: { outcome: null, points: {} } } }
  assert.equal(measuringPages([upd], [], TODAY).get("/maatregelen/isolatieglas")?.until, "2026-12-26")
  assert.equal(measuringPages([{ ...upd, evals: { update: { outcome: "succesvol", points: {} } } }], [], TODAY).size, 0)
})

test("kans die een gemeten pagina bijwerkt of daar al beantwoord wordt, wacht; een nieuw verwant artikel niet", () => {
  const m = measuringPages([art("/kennis/waarom-blijft-mijn-huis-koud", "2026-11-20")], [], TODAY)
  const monitor = { advice: "niets", target_page: "/kennis/waarom-blijft-mijn-huis-koud", insight: { overlap: { matches: [{ level: "exact", path: "/kennis/waarom-blijft-mijn-huis-koud" }] } } }
  assert.equal(waitsFor(monitor, m)?.path, "/kennis/waarom-blijft-mijn-huis-koud")
  const nieuw = { advice: "nieuw", target_page: "/maatregelen/spouwmuurisolatie", insight: { overlap: { matches: [{ level: "verwant", path: "/kennis/waarom-blijft-mijn-huis-koud" }] } } }
  assert.equal(waitsFor(nieuw, m), null)
})
