// Vaste volgorde van wat je eerst doet, overal gelijk (Dashboard, Vandaag, Mijn taken, Siteadvies):
//   1. technische blokkade (bijv. foutieve URL's in de sitemap)
//   2. meetfout (iets wordt niet of verkeerd gemeten)
//   3. bijna pagina 1 (positie 11–20 met echte vraag)
//   4. groeiende content
//   5. nieuwe kans
//   6. weinig vraag (minder dan 10 vertoningen)
// Binnen een niveau: prioriteit, dan score.

export type Tier = 0 | 1 | 2 | 3 | 4 | 5
export const TIER_LABEL: Record<Tier, string> = {
  0: "Technische blokkade", 1: "Meetfout", 2: "Bijna pagina 1", 3: "Groeiende content", 4: "Nieuwe kans", 5: "Weinig vraag",
}
export const FEW_IMPRESSIONS = 10

type SeoLike = { kind: string; metrics?: { position?: number | null; impressions?: number | null }; tech?: { check?: unknown } | null }
type IdeaLike = { origin?: string | null; insight?: { proof?: string } | null }

export function seoTier(s: SeoLike): Tier {
  if (s.kind === "techniek") return s.tech?.check ? 1 : 0
  const imp = s.metrics?.impressions, p = s.metrics?.position
  if (typeof p === "number" && p > 10 && p <= 20 && (imp ?? 0) >= FEW_IMPRESSIONS) return 2
  if (s.kind === "stijger" || s.kind === "trend-stijgend") return 3
  if (typeof imp === "number" && imp < FEW_IMPRESSIONS) return 5
  return 4
}

export function ideaTier(i: IdeaLike): Tier {
  if (i.origin === "groei") return 3
  if (i.insight?.proof === "te-weinig") return 5
  return 4
}
