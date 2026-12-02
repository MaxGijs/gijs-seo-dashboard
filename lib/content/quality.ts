// Kwaliteit van de contentagent: hoe vaak worden voorstellen geaccepteerd of afgewezen, waarom, met welke
// scores, wat veranderde er bij herberekenen, en hoe ontwikkelt dat zich per maand.
// Alleen uit de opgeslagen kansen; niets geschat.
import { effectiveScore, type ContentIdea } from "./model"
import { learnFromFeedback, REASONS, type ReasonCode } from "./feedback"

export const ACCEPTED = new Set(["geaccepteerd", "briefing", "concept", "review", "goedgekeurd", "gepubliceerd"])

type Q = Pick<ContentIdea, "id" | "title" | "status" | "origin" | "created_at" | "score" | "score_override" | "score_history" | "feedback" | "decision_note"> & Partial<Pick<ContentIdea, "summary" | "why_now" | "impact" | "regions">>

export interface QualityMonth { month: string; proposed: number; accepted: number; rejected: number; archived: number; avgScore: number | null }
export interface Quality {
  total: number
  accepted: number; rejected: number; archived: number; open: number
  acceptRate: number | null; rejectRate: number | null      // van de beoordeelde voorstellen (geaccepteerd + afgewezen)
  avgScore: { accepted: number | null; rejected: number | null; open: number | null }
  reasons: { code: ReasonCode; label: string; n: number }[]
  unexplained: number                                        // afgewezen zonder herkenbare oorzaak
  rescore: { ideas: number; up: number; down: number; avgChange: number | null; models: string[] }
  months: QualityMonth[]
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null)

export function contentQuality(ideas: Q[], monthsBack = 6, today = new Date().toISOString().slice(0, 10)): Quality {
  const real = ideas.filter(i => i.status !== "samengevoegd")
  const acc = real.filter(i => ACCEPTED.has(i.status)), rej = real.filter(i => i.status === "afgewezen")
  const arch = real.filter(i => i.status === "verlopen"), open = real.filter(i => i.status === "nieuw" || i.status === "later")
  const decided = acc.length + rej.length
  const learned = learnFromFeedback(real as any[])
  const reasons = [...learned.reasons].map(([code, r]) => ({ code, label: REASONS[code].label, n: r.n })).sort((a, b) => b.n - a.n)
  const explainedIds = new Set([...learned.reasons.values()].flatMap(r => r.quotes.map(q => q.id)))
  // Herberekeningen: verschil tussen de huidige score en de laatste eerdere score
  const rescored = real.filter(i => (i.score_history || []).length > 0)
  const changes = rescored.map(i => i.score - i.score_history![i.score_history!.length - 1].score)
  // Maandtrend (op aanmaakdatum)
  const months: QualityMonth[] = []
  const d = new Date(`${today.slice(0, 7)}-01T12:00:00Z`)
  for (let k = monthsBack - 1; k >= 0; k--) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - k, 1)).toISOString().slice(0, 7)
    const list = real.filter(i => (i.created_at || "").slice(0, 7) === m)
    months.push({
      month: m, proposed: list.length,
      accepted: list.filter(i => ACCEPTED.has(i.status)).length, rejected: list.filter(i => i.status === "afgewezen").length,
      archived: list.filter(i => i.status === "verlopen").length, avgScore: avg(list.map(i => effectiveScore(i))),
    })
  }
  return {
    total: real.length, accepted: acc.length, rejected: rej.length, archived: arch.length, open: open.length,
    acceptRate: decided ? acc.length / decided : null, rejectRate: decided ? rej.length / decided : null,
    avgScore: { accepted: avg(acc.map(i => effectiveScore(i))), rejected: avg(rej.map(i => effectiveScore(i))), open: avg(open.map(i => effectiveScore(i))) },
    reasons, unexplained: rej.filter(i => !explainedIds.has(i.id)).length,
    rescore: { ideas: rescored.length, up: changes.filter(c => c > 0).length, down: changes.filter(c => c < 0).length, avgChange: avg(changes), models: [...new Set(rescored.flatMap(i => i.score_history!.map(h => h.model)))] },
    months,
  }
}
