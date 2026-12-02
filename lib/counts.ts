// Centrale tellingen. Elk scherm (Dashboard, Vandaag, Mijn taken, SEO-kansen, Siteadvies, Pagina-audit,
// Datastatus en de zijbalk) telt met deze functies, zodat hetzelfde getal overal hetzelfde is.
// Een scherm mag minder tonen (bijv. alleen SEO), maar dan uit dezelfde telling en met een eigen label.
//
// Definities
// - Te beoordelen: SEO-adviezen in de kolom Te beoordelen (niet uitgesteld, niet al opgelost; herinneringen
//   niet) plus contentkansen met status "nieuw". Contentkansen die op een meting wachten ("later") niet.
// - Hoge prioriteit: dezelfde set, alleen prioriteit "hoog".
// - Sitemap-URL's: rijen in de pagina-inventaris met in_sitemap = true. Foutieve sitemap-URL's: daarvan de
//   URL's met een HTTP-status van 400 of hoger bij de laatste HTTP-controle.

type ReviewTask = { signal: { priority: string; reminder?: unknown } }
type ReviewIdea = { status: string; priority?: string | null }

export interface ReviewCounts {
  total: number; high: number
  seo: number; seoHigh: number
  content: number; contentHigh: number
  reminders: number
}

export interface ContentSummary { nieuw: number; hoog: number }
export function contentSummary(ideas: ReviewIdea[] | null | undefined): ContentSummary {
  const content = (ideas || []).filter(i => i.status === "nieuw")
  return { nieuw: content.length, hoog: content.filter(i => i.priority === "hoog").length }
}

export function reviewCountsFrom(toReview: ReviewTask[], content: ContentSummary): ReviewCounts {
  const seo = toReview.filter(t => !t.signal.reminder)
  const seoHigh = seo.filter(t => t.signal.priority === "hoog").length
  return {
    total: seo.length + content.nieuw, high: seoHigh + content.hoog,
    seo: seo.length, seoHigh, content: content.nieuw, contentHigh: content.hoog,
    reminders: toReview.length - seo.length,
  }
}

export const reviewCounts = (toReview: ReviewTask[], ideas: ReviewIdea[] | null | undefined) => reviewCountsFrom(toReview, contentSummary(ideas))

// Zijbalk: de API levert de contenttelling al samengevat (zelfde definitie, zie /api/content?count=1).
// Het getal bij Vandaag = hoge prioriteit + herinneringen die vandaag (of eerder) terugkomen.
export function sidebarCounts(toReview: ReviewTask[], content: ContentSummary) {
  const c = reviewCountsFrom(toReview, content)
  return { ...c, vandaag: c.high + c.reminders }
}

// Tekst bij een telling met hoge prioriteit: altijd dezelfde opbouw, zodat Vandaag en Mijn taken gelijk lezen
export const highNote = (c: ReviewCounts) =>
  `${c.high} hoge prioriteit${c.contentHigh && c.seoHigh ? ` (${c.seoHigh} SEO, ${c.contentHigh} content)` : c.contentHigh ? " (content)" : ""}`

type InvRow = { in_sitemap: boolean; http_status?: number | null }
export const isSitemapError = (r: InvRow) => r.in_sitemap && !!r.http_status && r.http_status >= 400

export interface SitemapCounts { total: number; inSitemap: number; outside: number; errors: number }
export function sitemapCounts(rows: InvRow[]): SitemapCounts {
  const inSitemap = rows.filter(r => r.in_sitemap).length
  return { total: rows.length, inSitemap, outside: rows.length - inSitemap, errors: rows.filter(isSitemapError).length }
}

// Bij een verschil tussen twee schermen: waarom dat mag (en waarom het geen fout is)
export const SITEMAP_DIFF = "Totaal = URL's uit de sitemap plus URL's die Google toont maar niet in de sitemap staan. Het verschil zijn die laatste."
export const REVIEW_DIFF = "SEO-kansen telt alleen SEO-adviezen; Vandaag en Mijn taken tellen SEO-adviezen en nieuwe contentkansen samen. Herinneringen en kansen die op een meting wachten tellen nergens mee."
