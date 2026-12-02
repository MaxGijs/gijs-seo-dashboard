// Contentkansen samenvoegen tot één artikel (pure functies, getest).
//
// Twee of meer ideeën die over hetzelfde gaan, worden één kans: de hoofdkans krijgt de zoekwoorden,
// bronnen, regio's en aanleidingen van de andere, zodat één artikel meerdere vragen beantwoordt.
// De andere krijgen status "samengevoegd" en wijzen naar de hoofdkans. Niets gaat verloren:
// de hoofdkans bewaart zijn oorspronkelijke velden (merge_backup), zodat Splitsen alles terugzet.
// Samenvoegen telt niet als afwijzing.

import type { ContentIdea, IdeaStatus, KeywordRef, SourceRef } from "./model"
import { demandPoints } from "./model"
import { sameMainQuestion } from "./customer"

// Alleen ideeën waar nog niet aan geschreven is
export const MERGEABLE: IdeaStatus[] = ["nieuw", "later", "geaccepteerd", "briefing"]
export const canMerge = (i: Pick<ContentIdea, "status">) => MERGEABLE.includes(i.status)

export type MergeFields = Pick<ContentIdea, "title" | "keywords" | "sources" | "regions" | "related_pages" | "why_now" | "summary" | "score" | "priority"> & { score_parts?: ContentIdea["score_parts"] }
type Lite = Pick<ContentIdea, "id" | "title" | "status" | "service" | "impact" | "keywords" | "sources" | "regions" | "related_pages" | "why_now" | "summary" | "score" | "priority" | "target_page" | "advice"> & { merge_backup?: any; merged_into?: string | null; insight?: { question?: string } | null }

const PRIO = { hoog: 0, middel: 1, laag: 2 } as const
const firstSentence = (t: string | null | undefined) => { const s = (t || "").replace(/\s+/g, " ").trim(); const i = s.search(/[.!?](\s|$)/); return (i > 20 ? s.slice(0, i + 1) : s.slice(0, 160)).trim() }

export function backupOf(i: Lite): MergeFields {
  return { title: i.title, keywords: i.keywords || [], sources: i.sources || [], regions: i.regions || [], related_pages: i.related_pages || [], why_now: i.why_now, summary: i.summary, score: i.score, priority: i.priority, score_parts: (i as any).score_parts }
}

// Velden van de hoofdkans na samenvoegen: het origineel plus wat de andere toevoegen
export function combine(base: MergeFields, mainTarget: string | null, others: Lite[], title?: string | null): MergeFields {
  const kw = new Map<string, KeywordRef>()
  for (const k of [...(base.keywords || []), ...others.flatMap(o => o.keywords || [])]) {
    const key = k.query.toLowerCase().trim(); const cur = kw.get(key)
    if (!cur || (k.impressions || 0) > (cur.impressions || 0)) kw.set(key, k)
  }
  const src = new Map<string, SourceRef>()
  for (const s of [...(base.sources || []), ...others.flatMap(o => o.sources || [])]) { const key = (s.url || `${s.publisher}|${s.title}`).toLowerCase(); if (!src.has(key)) src.set(key, s) }
  const pages = [...new Set([...(base.related_pages || []), ...others.flatMap(o => [...(o.related_pages || []), ...(o.target_page ? [o.target_page] : [])])])].filter(p => p && p !== mainTarget)
  const also = others.map(o => `"${o.title}"${o.why_now ? ` (${firstSentence(o.why_now)})` : ""}`)
  const prio = [base.priority, ...others.map(o => o.priority)].filter((p): p is NonNullable<typeof p> => !!p).sort((a, b) => PRIO[a] - PRIO[b])[0] || base.priority
  const keywords = [...kw.values()].sort((a, b) => (b.impressions || 0) - (a.impressions || 0)).slice(0, 60)
  const scored = rescoreDemand(base, keywords)
  return {
    title: (title || "").trim().slice(0, 200) || base.title,
    keywords,
    sources: [...src.values()].slice(0, 40),
    regions: [...new Set([...(base.regions || []), ...others.flatMap(o => o.regions || [])])].slice(0, 12),
    related_pages: pages.slice(0, 30),
    why_now: `${base.why_now || ""}${others.length ? `\n\nSamengevoegd: dit artikel beantwoordt ook ${also.join("; ")}.` : ""}`.trim(),
    summary: `${base.summary || ""}${others.length ? `\n\nOok in dit artikel: ${others.map(o => o.title).join("; ")}.` : ""}`.trim(),
    score: scored.score,
    ...(scored.parts ? { score_parts: scored.parts } : {}),
    priority: prio,
  }
}

// Na samenvoegen hoort de score bij de samengevoegde zoekwoorden: alleen het onderdeel zoekvraag wordt opnieuw
// berekend (met dezelfde formule als het scoremodel); de andere onderdelen blijven die van de hoofdkans. Nooit
// de hoogste score van een samengevoegde kans overnemen: die hoort bij andere onderdelen.
export function rescoreDemand(base: Pick<MergeFields, "score" | "score_parts">, keywords: KeywordRef[]): { score: number; parts: ContentIdea["score_parts"] | undefined } {
  if (!base.score_parts?.length) return { score: base.score || 0, parts: base.score_parts }
  const parts = base.score_parts.map(p => ({ ...p }))
  const i = parts.findIndex(p => p.label === "Zoekvraag (gemeten)")
  if (i < 0) return { score: base.score || 0, parts }   // oud model: wordt bij de volgende scan opnieuw opgebouwd
  const direct = keywords.filter(k => !k.relevance || k.relevance === "direct")
  const demand = direct.reduce((s, k) => s + (k.impressions || 0), 0)
  const indirect = keywords.filter(k => k.relevance === "indirect").reduce((s, k) => s + (k.impressions || 0), 0)
  const old = parts[i].points
  const pts = demandPoints(demand)
  parts[i] = { ...parts[i], points: pts, value: demand, why: demand ? `${demand.toLocaleString("nl-NL")} vertoningen in 28 dagen op ${direct.length} direct relevante ${direct.length === 1 ? "zoekwoord" : "zoekwoorden"} (na samenvoegen).${indirect ? ` ${indirect.toLocaleString("nl-NL")} vertoningen op verwante zoekwoorden tellen niet mee (alleen context).` : ""}` : "Geen gemeten zoekvraag op direct relevante zoekwoorden." }
  const sum = parts.reduce((s, p) => s + p.points, 0)
  return { score: Math.max(0, Math.min(100, sum, (base.score || 0) - old + pts)), parts }
}

// Lijkt een ander idee hierop? Voor voorstellen in het idee en bij het kiezen.
const STOP = new Set(["voor", "met", "een", "het", "de", "van", "wat", "hoe", "je", "jouw", "nu", "dit", "kun", "moet", "zo", "in", "op", "en", "of", "bij", "naar", "over", "aan", "te", "is", "nog", "wel", "niet", "doen", "krijgen", "kost", "regels", "nieuwe", "2026", "2027"])
const words = (t: string) => new Set(t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter(w => w.length > 3 && !STOP.has(w)))
// Uitgangspunt is de hoofdvraag van de lezer, niet een gedeeld woord of dienst: "EMS" en "slimme apparaten
// na salderen" zijn verwant maar beantwoorden een andere vraag en blijven dus apart. Alleen direct relevante
// zoekwoorden tellen als overlap (indirecte zijn context).
const qOf = (i: Lite) => i.insight?.question || i.title
const directQ = (i: Lite) => new Set((i.keywords || []).filter(k => !k.relevance || k.relevance === "direct").map(k => k.query.toLowerCase()))
export function similarity(a: Lite, b: Lite): string | null {
  if (a.id === b.id) return null
  const m = sameMainQuestion({ title: qOf(a), subject: a.title }, { title: qOf(b), subject: b.title })
  if (m.same) return m.why.replace(/\.$/, "")
  if (m.differentGoal) return null   // zelfde maatregel, ander doel (bijv. rendement tegenover noodstroom)
  const qa = directQ(a), shared = [...directQ(b)].filter(q => qa.has(q)).length
  // Verwant maar een andere hoofdvraag: alleen samenvoegen bij duidelijk dezelfde gemeten zoekvraag
  if (!m.related) return null
  if (shared >= 2) return `${shared} dezelfde direct relevante zoekwoorden`
  const wa = words(a.title), sharedWords = [...words(b.title)].filter(w => wa.has(w))
  const sameService = !!a.service && a.service === b.service
  if (sameService && shared === 1 && sharedWords.length >= 1) return "zelfde dienst en zoekwoord"
  if (sameService && sharedWords.length >= 3) return `zelfde dienst; titel over ${sharedWords.slice(0, 2).join(" en ")}`
  return null
}
export function suggestions(idea: Lite, all: Lite[], max = 4): { idea: Lite; why: string }[] {
  if (!canMerge(idea)) return []
  return all.filter(o => o.id !== idea.id && canMerge(o) && !o.merged_into).map(o => ({ idea: o, why: similarity(idea, o) })).filter((x): x is { idea: Lite; why: string } => !!x.why).slice(0, max)
}
