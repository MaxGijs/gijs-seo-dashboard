// P0.5: dezelfde telling moet op elke pagina hetzelfde getal geven. Deze tests falen zodra een scherm
// weer zelf gaat tellen, of zodra twee schermen voor dezelfde situatie een ander getal opleveren.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { contentSummary, isSitemapError, reviewCounts, reviewCountsFrom, sidebarCounts, sitemapCounts } from "../../lib/counts"
import { eventRole, MEASUREMENT_STATE, PRIMARY_LEAD } from "../../lib/dashboard"
import { siteState } from "../../lib/siteadvice"

const root = join(__dirname, "..", "..")
const src = (p: string) => readFileSync(join(root, p), "utf8")

const seo = (priority: string, reminder = false) => ({ signal: { priority, reminder: reminder || undefined } })
const toReview = [seo("hoog"), seo("hoog"), seo("middel"), seo("laag"), seo("hoog", true)]
const ideas = [
  { status: "nieuw", priority: "hoog" }, { status: "nieuw", priority: "hoog" }, { status: "nieuw", priority: "middel" },
  { status: "later", priority: "hoog" },        // wacht op meting: telt niet mee
  { status: "geaccepteerd", priority: "hoog" }, // al beoordeeld
]

test("hoge prioriteit: Vandaag, Mijn taken en de zijbalk geven hetzelfde getal", () => {
  const today = reviewCounts(toReview, ideas)                          // Vandaag en Mijn taken (volledige lijst)
  const sidebar = sidebarCounts(toReview, contentSummary(ideas))        // zijbalk (samenvatting uit de API)
  assert.equal(today.high, 4)
  assert.equal(today.total, 7)
  assert.equal(sidebar.high, today.high)
  assert.equal(sidebar.total, today.total)
  assert.equal(sidebar.vandaag, today.high + today.reminders)
  // SEO-kansen toont het SEO-deel van dezelfde telling
  const seoOnly = reviewCounts(toReview, null)
  assert.equal(seoOnly.seoHigh, today.seoHigh)
  assert.equal(today.seoHigh + today.contentHigh, today.high)
})

test("de contenttelling van de API (/api/content?count=1) is dezelfde functie", () => {
  const fromApi = reviewCounts([], ideas)
  assert.deepEqual({ nieuw: fromApi.content, hoog: fromApi.contentHigh }, contentSummary(ideas))
  assert.deepEqual(reviewCountsFrom(toReview, contentSummary(ideas)), reviewCounts(toReview, ideas))
  assert.match(src("app/api/content/route.ts"), /reviewCounts\(/)
})

test("geen scherm telt hoge prioriteit of te beoordelen nog zelf", () => {
  const views = ["components/v2/TodayV2.tsx", "components/shell/Sidebar.tsx", "components/views/TasksView.tsx", "components/views/SeoKansenView.tsx"]
  for (const v of views) {
    const s = src(v)
    assert.match(s, /from "@\/lib\/counts"/, `${v} gebruikt de centrale telling niet`)
    assert.doesNotMatch(s, /priority === "hoog"[^\n]*\)\.length/, `${v} telt hoge prioriteit zelf`)
    assert.doesNotMatch(s, /prio === "hoog"\)\.length/, `${v} telt hoge prioriteit zelf`)
  }
})

test("sitemap: Dashboard, Datastatus, SEO-kansen en Siteadvies tellen dezelfde URL's", () => {
  const inv = [
    { in_sitemap: true, http_status: 200, imp_28d: 0, imp_prev_28d: 0, clicks_28d: 0, path: "/a", index_verdict: null },
    { in_sitemap: true, http_status: 404, imp_28d: 0, imp_prev_28d: 0, clicks_28d: 0, path: "/b", index_verdict: null },
    { in_sitemap: true, http_status: 410, imp_28d: 0, imp_prev_28d: 0, clicks_28d: 0, path: "/c", index_verdict: null },
    { in_sitemap: false, http_status: 404, imp_28d: 0, imp_prev_28d: 0, clicks_28d: 0, path: "/d", index_verdict: null },
    { in_sitemap: true, http_status: null, imp_28d: 0, imp_prev_28d: 0, clicks_28d: 0, path: "/e", index_verdict: null },
  ]
  const c = sitemapCounts(inv)
  assert.deepEqual(c, { total: 5, inSitemap: 4, outside: 1, errors: 2 })
  assert.equal(siteState({ inventory: inv as any }).pages, c.inSitemap)   // Siteadvies
  assert.equal(inv.filter(isSitemapError).length, c.errors)              // SEO-kansen (signals)
  // Database-tellingen gebruiken exact dezelfde filter: in_sitemap = true en status ≥ 400
  const sameFilter = /\.eq\("in_sitemap", true\)\.gte\("http_status", 400\)/
  assert.match(src("app/api/datastatus/route.ts"), sameFilter)
  assert.match(src("lib/server/dashboard.ts"), sameFilter)
  assert.match(src("lib/signals.ts"), /filter\(isSitemapError\)/)
})

test("aanvragen: alleen lead_created telt, de rest nooit", () => {
  assert.equal(PRIMARY_LEAD, "lead_created")
  for (const status of ["ok", "controleren", "geen-event", "fout"] as const) {
    assert.doesNotMatch(eventRole("energy_scan_requested", status), /^Ja/)
    assert.doesNotMatch(eventRole("phone_clicked", status), /^Ja/)
    assert.doesNotMatch(eventRole("woningscan_completed", status), /^Ja/)
  }
  assert.match(eventRole("lead_created", "ok"), /^Ja/)
  assert.match(eventRole("lead_created", "controleren"), /Voorlopig/)
  assert.equal(MEASUREMENT_STATE.ok.final, true)
  assert.equal(MEASUREMENT_STATE.controleren.final, false)
  assert.match(MEASUREMENT_STATE.controleren.label, /mogelijke aanvragen — meting wordt gecontroleerd/i)
  // Datastatus toont hetzelfde getal als het dashboard (zelfde API), niet langer alle key events
  const ds = src("components/views/DataStatusView.tsx")
  assert.match(ds, /\/api\/dashboard\?period=28/)
  assert.doesNotMatch(ds, /keyEvents/)
})
