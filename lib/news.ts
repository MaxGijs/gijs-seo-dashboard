// Pop-up "Nieuwe meting binnen": per nieuwe meting een korte analyse en wat het systeem ervan leerde.
// Gedeelde typen (server bouwt, de pop-up toont).
import type { TrendUnit } from "./trend"

export interface NewsFigure {
  label: string
  before: number | null          // vergelijkingspunt (nulmeting, ervóór, succesgrens); null = geen vergelijking
  after: number
  unit: TrendUnit                // bepaalt groen/rood (positie: lager is beter)
  fmt: "num" | "pos" | "pct" | "sec"
  vs: string                     // waarmee vergeleken ("de nulmeting", "de 28 dagen ervóór", "de succesgrens")
}

export interface NewsLesson { title: string; conclusion: string; effect: string | null; pending: boolean }

export interface NewsItem {
  key: string                    // exp:<id>:<dag> | content:<id>:<dag> | update:<id>:<dag>
  keys: string[]                 // alle meetsleutels die dit bericht dekt (bij een familie: elk meetpunt)
  kind: "seo" | "artikel" | "pagina"
  kindLabel: string
  title: string
  sub: string | null             // zoekwoord, pagina of aantal meetpunten
  day: number
  measuredAt: string
  period: string | null          // meetperiode in woorden
  final: boolean                 // eindmeting (oordeel) of tussenmeting
  notable: boolean               // echte uitslag (eindoordeel, of een duidelijk positief/negatief signaal): alleen die komen in de pop-up
  verdict: { label: string; tone: "success" | "progress" | "mixed" | "error" | "neutral" | "warning" | "info"; certainty?: string }
  headline: string
  analysis: string[]
  figures: NewsFigure[]
  next: string | null
  learned: { text: string; lessons: NewsLesson[] }
  href: string
}

export interface NewsLogEntry { at: string; action: string; title: string; detail: string }
// unseen: alle nog niet geziene meetsleutels; notable: het deel daarvan met een echte uitslag (groene markering)
export interface News { items: NewsItem[]; log: NewsLogEntry[]; unseen: string[]; notable: string[] }
export const NEWS_SEEN_EVENT = "gic-news-seen"   // na "gezien": schermen werken hun markering bij

// Hoort een nog niet geziene meting bij dit experiment of deze contentkans?
export const hasNew = (unseen: Set<string>, prefix: "exp" | "content" | "update", id: string) => [...unseen].some(k => k.startsWith(`${prefix}:${id}:`))

export const LOG_ACTION: Record<string, string> = {
  nieuw: "Nieuwe les", bijgewerkt: "Les bijgewerkt", "weer-geldig": "Les geldt weer", vervallen: "Les vervallen",
}
export const NEWS_LESSONS_KEY = "__lessen__"
export const FIRST_USE_DAYS = 3     // eerste keer: alleen metingen van de laatste dagen, geen hele historie
export const WINDOW_DAYS = 30       // daarna: alles wat in de laatste 30 dagen binnenkwam en nog niet gezien is
