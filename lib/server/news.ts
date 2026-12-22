// Nieuwe metingen voor de pop-up: wat kwam er binnen sinds de gebruiker het laatst keek, met een korte
// analyse en wat het systeem ervan leerde. Alleen lezen; niets aan metingen of lessen verandert hier.
import { getSupabase } from "./guard"
import { addDaysIso, FINAL_DAY, measureDate, withResult, type Report } from "@/lib/measureLogic"
import { CERTAINTY_LABEL, learnOutcome, inSentence, RESULT, type EffectResult } from "@/lib/effects"
import { OUTCOME_META as EXP_OUTCOME } from "@/lib/experiment"
import { articleDone, CONTENT_GOALS, dueDate, needs56, planVerdict, planWindowOf, type ArticleKey } from "@/lib/content/plan"
import { compare, judgeUpdate, updateMeasureDate, updateNeeds56, type UpdateMeasure } from "@/lib/content/update"
import { measurementOutcome } from "@/lib/learning"
import { FIRST_USE_DAYS, NEWS_LESSONS_KEY, WINDOW_DAYS, type News, type NewsFigure, type NewsItem, type NewsLesson, type NewsLogEntry } from "@/lib/news"

const DAY = 86400000
const isoDay = (d: Date) => d.toISOString().slice(0, 10)
const MONTHS = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"]
const nl = (iso: string) => { const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` }
const KIND_LABEL: Record<string, string> = { experiment: "SEO-experiment", meting: "Meting", validatie: "Validatie" }

type LessonRow = { key: string; source: string; title: string; conclusion: string; effect: any; status: string; evidence: any }
const asLesson = (l: LessonRow): NewsLesson => ({ title: l.title, conclusion: l.conclusion, effect: l.effect?.text || null, pending: !!l.effect?.pending })

const verdictOf = (r: EffectResult, final: boolean) => ({ label: `${final ? RESULT[r.key].label : `Voorlopig: ${inSentence(RESULT[r.key].label)}`}`, tone: RESULT[r.key].tone, certainty: r.key === "geen-data" ? undefined : CERTAINTY_LABEL[r.certainty] })
const notableResult = (r?: EffectResult) => !!r && !["gelijk", "geen-data"].includes(r.key)
const NOT_LEARNED = "Deze uitkomst telt niet mee bij het leren: de zekerheid is laag, of de uitkomst zegt nog niet of de aanpak werkt."

const waitText = (what: string, date: string) =>
  `Nog niets geleerd: dit is een tussenmeting van ${what}. Het systeem leert pas van de eindmeting (rond ${nl(date)}). Tot dan veranderen er geen scores, prioriteiten of adviezen door deze meting.`

// ── SEO-experimenten, metingen en validaties ────────────────────────────────
export function seoItems(exps: any[], lessons: LessonRow[], since: string): NewsItem[] {
  const out: NewsItem[] = []
  const done = new Set<string>()
  // Een familie (één aanpassing op meerdere pagina's) is één bericht per meetdag
  const famSize = new Map<string, number>()
  for (const e of exps) if (e.family_id) famSize.set(e.family_id, (famSize.get(e.family_id) || 0) + 1)
  for (const e of exps) {
    for (const day of [7, 14, 28, 56] as const) {
      const r = e[`result_${day}d`]
      if (!r?.measuredAt || r.measuredAt < since) continue
      // Alleen de crawlcontrole na 7 dagen van een meting of validatie zegt weinig: niet als pop-up
      if (day === 7 && !r.report && (e.kind || "experiment") !== "experiment") continue
      const group = `${e.family_id || e.id}:${day}`
      if (done.has(group)) continue
      done.add(group)
      const kind = e.kind || "experiment"
      const n = e.family_id ? famSize.get(e.family_id) || 1 : 1
      const rep: Report | undefined = r.report ? withResult(r.report, r.scoped, e.changed_at) : undefined
      const finalRep = !!rep?.final || (day >= FINAL_DAY && !!e.outcome && !rep?.extend)
      const figures: NewsFigure[] = (rep?.rows || []).filter(x => x.after !== null).slice(0, 4).map(x => ({
        label: x.label, before: x.before, after: x.after as number,
        unit: x.unit, fmt: x.unit === "positie" ? "pos" : x.unit === "pct" ? "pct" : "num", vs: "de nulmeting",
      }))
      const analysis = rep ? [rep.explanation, ...(rep.result!.reasons.length ? rep.result!.reasons.slice(0, 3) : [rep.observed]), ...(rep.influencedBy?.length ? [`Let op: in dezelfde periode veranderde ook ${rep.influencedBy.join("; ")}.`] : [])].filter(Boolean)
        : day === 7 ? ["Na 7 dagen kijken we alleen of Google de pagina's opnieuw heeft bezocht. Het effect op vertoningen, klikken en positie meten we vanaf 14 dagen."] : []
      const verdict: NewsItem["verdict"] = rep?.result && !(finalRep && ["ongeldig", "beinvloed"].includes(e.outcome)) ? verdictOf(rep.result, finalRep)
        : finalRep && e.outcome && EXP_OUTCOME[e.outcome as keyof typeof EXP_OUTCOME]
        ? { label: EXP_OUTCOME[e.outcome as keyof typeof EXP_OUTCOME].label, tone: e.outcome === "succesvol" ? "success" : e.outcome === "niet_succesvol" ? "error" : "neutral" }
        : { label: "Tussenmeting", tone: "info" }
      // Wat is er geleerd?
      let learned: NewsItem["learned"]
      if (kind !== "experiment") {
        learned = { text: kind === "meting"
          ? (finalRep ? (measurementOutcome(rep) ? "Dit is een meting zonder oordeel met genoeg data: die telt voor de helft mee bij het leren over dit soort aanpassing." : "Dit is een meting zonder oordeel, maar die telt niet mee bij het leren: de zekerheid is laag, er was een andere aanpassing in dezelfde periode, of de uitkomst zegt nog niet of de aanpak werkt.")
            : waitText("deze meting", measureDate(e.changed_at, rep?.extend ? 56 : FINAL_DAY)) + " Een meting telt dan voor de helft mee, als er genoeg data is.")
          : `Dit is een ${KIND_LABEL[kind]?.toLowerCase() || kind}: die telt bewust niet mee bij het leren, omdat het geen zuivere test van een SEO-aanpassing is. De cijfers blijven wel zichtbaar.`, lessons: [] }
      } else if (!finalRep) {
        learned = { text: waitText("dit experiment", measureDate(e.changed_at, rep?.extend ? 56 : FINAL_DAY)), lessons: [] }
      } else if ((rep && !learnOutcome(rep.result)) || r.evidence === "te weinig data" || e.outcome === "onvoldoende_data" || e.outcome === "ongeldig" || e.outcome === "beinvloed") {
        learned = { text: `Uitkomst: ${verdict.label.toLowerCase()}. ${NOT_LEARNED}`, lessons: [] }
      } else {
        const hits = lessons.filter(l => l.source === "meting" && l.status === "actief" && (l.evidence?.examples || []).some((x: string) => x.includes(e.description || "\u0000") || (e.family_title && x.includes(e.family_title))))
        learned = hits.length
          ? { text: `Uitkomst: ${verdict.label.toLowerCase()}. Dit resultaat telt mee in ${hits.length === 1 ? "deze les" : "deze lessen"}:`, lessons: hits.map(asLesson) }
          : { text: `Uitkomst: ${verdict.label.toLowerCase()}. Het telt mee voor de lessen over dit soort aanpassing, maar er is (nog) geen les uit afgeleid: daarvoor is meer bewijs nodig of was het verschil met het gemiddelde te klein.`, lessons: [] }
      }
      out.push({
        key: `exp:${e.id}:${day}`, keys: e.family_id ? exps.filter(x => x.family_id === e.family_id).map(x => `exp:${x.id}:${day}`) : [`exp:${e.id}:${day}`], kind: "seo", kindLabel: KIND_LABEL[kind] || "Meting",
        title: e.family_title || e.description || e.advice_key,
        sub: n > 1 ? `${n} pagina's, telt als één experiment` : e.query ? `"${e.query}"` : e.page || null,
        day, measuredAt: r.measuredAt, period: rep?.period || null, final: finalRep, verdict,
        notable: finalRep || notableResult(rep?.result),
        headline: rep?.headline || r.summary || `Meting na ${day} dagen binnen.`,
        analysis, figures, next: rep?.next || null, learned,
        href: `/experimenten?q=${encodeURIComponent((e.family_title || e.description || "").slice(0, 60))}`,
      })
    }
  }
  return out
}

// ── Content: nieuwe artikelen en bijgewerkte pagina's ───────────────────────
export function contentItems(ideas: any[], lessons: LessonRow[], since: string, today: string): NewsItem[] {
  const out: NewsItem[] = []
  for (const i of ideas) {
    if (!i.published_at) continue
    // Bijgewerkte pagina: voor/na-meting
    const m: UpdateMeasure | undefined = i.advice === "bijwerken" ? i.evals?.update : undefined
    if (m) {
      for (const d of [7, 14, 28, 56] as const) {
        const p = m.points?.[`d${d}`]
        if (!p?.measured_at || p.measured_at < since) continue
        const latest = ([56, 28, 14, 7] as const).find(x => m.points[`d${x}`]) === d
        const j = latest ? judgeUpdate(m) : null
        const c = m.baseline ? compare(m.baseline, p) : null
        const figures: NewsFigure[] = c ? [
          { label: "Klikken (per 28 dagen)", before: c.clicksBefore, after: c.clicksAfter, unit: "aantal", fmt: "num", vs: "vóór de aanpassing" },
          { label: "Vertoningen (per 28 dagen)", before: c.impBefore, after: c.impAfter, unit: "aantal", fmt: "num", vs: "vóór de aanpassing" },
          ...(m.queries?.length ? [{ label: "Positie op de zoekwoorden", before: c.qPosBefore, after: c.qPosAfter ?? 100, unit: "positie" as const, fmt: "pos" as const, vs: "vóór de aanpassing" }] : []),
        ] : []
        const final = !!m.outcome && d >= 28
        let learned: NewsItem["learned"]
        if (!final) learned = { text: waitText("deze bijgewerkte pagina", updateMeasureDate(m.changed_at || i.published_at.slice(0, 10), updateNeeds56(m) ? 56 : 28)), lessons: [] }
        else if (m.evidence !== "telt mee") learned = { text: NOT_LEARNED, lessons: [] }
        else {
          const hits = lessons.filter(l => l.source === "meting" && l.status === "actief" && (l.evidence?.examples || []).some((x: string) => x.includes(`contentkans "${i.title}"`)))
          learned = hits.length ? { text: `Uitkomst: ${(j?.result ? RESULT[j.result.key].label : "afgerond").toLowerCase()}. Telt mee in:`, lessons: hits.map(asLesson) }
            : { text: `Uitkomst: ${(j?.result ? RESULT[j.result.key].label : "afgerond").toLowerCase()}. Telt mee voor de lessen over pagina's aanvullen; er is nog geen les uit afgeleid.`, lessons: [] }
        }
        out.push({
          key: `update:${i.id}:${d}`, keys: [`update:${i.id}:${d}`], kind: "pagina", kindLabel: "Bijgewerkte pagina", title: i.title, sub: m.page || i.target_page || null,
          day: d, measuredAt: p.measured_at, period: p.window ? `${nl(p.window.start)} t/m ${nl(p.window.end)}` : null, final,
          notable: final || notableResult(j?.result ?? undefined),
          verdict: j?.result ? verdictOf(j.result, j.final) : { label: "Tussenmeting", tone: "info" },
          headline: (j?.result ? RESULT[j.result.key].meaning : null) || `Meting na ${d} dagen binnen.`, analysis: (j?.reasons || []).slice(0, 4),
          figures, next: j?.result && j.final ? RESULT[j.result.key].next : null, learned, href: `/content/${i.id}?van=experimenten`,
        })
      }
      continue
    }
    // Nieuw artikel
    if (i.advice === "bijwerken") continue
    for (const k of ["d7", "d14", "d28", "d56"] as ArticleKey[]) {
      const e = i.evals?.[k]
      if (!e?.measured_at || e.measured_at < since) continue
      const d = Number(k.slice(1))
      const plan = i.success_plan
      const goalKey: ArticleKey = needs56(i) ? "d56" : planWindowOf(i)
      const v = planVerdict(i, ideas, today)
      const before = k === "d28" ? e.ga4Before : null
      const figures: NewsFigure[] = [
        ...(e.ga4 ? [{ label: "Keer bekeken", before: before?.views ?? null, after: e.ga4.views, unit: "aantal" as const, fmt: "num" as const, vs: "de 28 dagen ervóór" }] : []),
        { label: "Klikken uit Google", before: null, after: e.clicks, unit: "aantal", fmt: "num", vs: "" },
        { label: "Vertoningen in Google", before: null, after: e.impressions, unit: "aantal", fmt: "num", vs: "" },
        ...(e.position ? [{ label: "Gem. positie", before: null, after: e.position, unit: "positie" as const, fmt: "pos" as const, vs: "" }] : []),
      ]
      // Het doelcijfer op het oordeelsmoment: groen/rood t.o.v. de succesgrens
      if (plan?.threshold != null && k === goalKey) {
        const metric = { bereik: "Keer bekeken", autoriteit: "Vertoningen in Google", "seo-groei": "Klikken uit Google", aanvragen: "" }[plan.goal as string]
        const f = figures.find(x => x.label === metric)
        if (f) { f.before = plan.threshold; f.vs = `de succesgrens (${plan.threshold})` }
      }
      const final = k === goalKey || (articleDone(i) && (k === "d28" || k === "d56"))
      let learned: NewsItem["learned"]
      if (!final) learned = { text: waitText("dit artikel", dueDate(i.published_at, goalKey)), lessons: [] }
      else {
        const hits = lessons.filter(l => l.source === "content" && l.status === "actief" && (l.evidence?.items || []).some((x: any) => x.id === i.id))
        learned = hits.length ? { text: `Oordeel: ${v?.label.toLowerCase() || "afgerond"}. Dit artikel telt mee in:`, lessons: hits.map(asLesson) }
          : { text: `Oordeel: ${v?.label.toLowerCase() || "afgerond"}. Het telt mee voor de contentlessen (welke onderwerpen en vormen werken); er is nog geen les uit afgeleid.`, lessons: [] }
      }
      out.push({
        key: `content:${i.id}:${d}`, keys: [`content:${i.id}:${d}`], kind: "artikel", kindLabel: "Nieuw artikel", title: i.title,
        sub: plan ? `Doel: ${CONTENT_GOALS[plan.goal as keyof typeof CONTENT_GOALS]?.label || plan.goal}` : null,
        day: d, measuredAt: e.measured_at, period: typeof e.window === "string" ? e.window.replace(/(\d{4}-\d{2}-\d{2})/g, (x: string) => nl(x)).replace("–", "t/m") : null, final,
        notable: final || v?.tone === "success" || v?.tone === "error",
        verdict: v ? { label: v.label, tone: v.tone } : { label: final ? "Afgerond" : "Tussenmeting", tone: final ? "neutral" : "info" },
        headline: v?.reasons[0] || `${e.ga4 ? `${e.ga4.views} keer bekeken, ` : ""}${e.clicks} klikken en ${e.impressions} vertoningen in Google na ${d} dagen.`,
        analysis: (v?.reasons || []).slice(1, 4), figures, next: null, learned, href: `/content/${i.id}?van=experimenten`,
      })
    }
  }
  return out
}

export async function readNews(email: string): Promise<News> {
  const sb = getSupabase()
  const now = new Date(), today = isoDay(now)
  const [{ data: seen }, { data: exps }, { data: ideas }, { data: lessons }] = await Promise.all([
    sb.from("seo_seen").select("item_key, seen_at").eq("user_email", email),
    sb.from("seo_experiments").select("id, advice_key, description, kind, query, page, changed_at, outcome, family_id, family_title, result_7d, result_14d, result_28d, result_56d"),
    sb.from("content_ideas").select("id, title, status, advice, service, origin, published_at, target_page, success_plan, evals").eq("status", "gepubliceerd"),
    sb.from("seo_lessons").select("key, source, title, conclusion, effect, status, evidence"),
  ])
  const seenKeys = new Set((seen || []).map(s => s.item_key))
  // Vanaf het eerste gebruik (min. 3 dagen terug, geen hele historie) en nooit verder dan 30 dagen terug.
  // Zo komen metingen van vóór het eerste gebruik later niet alsnog als "nieuw" binnen.
  const firstAt = (seen || []).reduce<string | null>((m, s) => (!m || s.seen_at < m ? s.seen_at : m), null)
  const start = firstAt ? new Date(new Date(firstAt).getTime() - FIRST_USE_DAYS * DAY) : new Date(now.getTime() - FIRST_USE_DAYS * DAY)
  const since = isoDay(new Date(Math.max(start.getTime(), now.getTime() - WINDOW_DAYS * DAY)))
  const all = [...seoItems(exps || [], (lessons || []) as LessonRow[], since), ...contentItems(ideas || [], (lessons || []) as LessonRow[], since, today)]
  // Twee soorten "gezien": de pop-up (pop:<sleutel>) en de groene markering bij Experimenten (de sleutel zelf).
  // Na "Gezien" in de pop-up blijft de markering staan tot je de meting openklapt.
  const sorted = all.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))
  // De pop-up toont alleen echte uitslagen; tussenmetingen zonder oordeel ("nog te vroeg") staan alleen
  // in de tabel, met een rustig labeltje in plaats van een groene rij.
  const items = sorted.filter(x => x.notable && !seenKeys.has(`${POP}${x.key}`) && !seenKeys.has(x.key)).slice(0, 12)
  const unseen = sorted.flatMap(x => x.keys).filter(k => !seenKeys.has(k))
  const notable = sorted.filter(x => x.notable).flatMap(x => x.keys).filter(k => !seenKeys.has(k))
  // Wat het systeem sinds de vorige keer leerde (lessenlogboek)
  let log: NewsLogEntry[] = []
  if (items.length) {
    const ack = (seen || []).find(s => s.item_key === NEWS_LESSONS_KEY)?.seen_at || addDaysIso(today, -FIRST_USE_DAYS)
    const { data: rows } = await sb.from("seo_lesson_log").select("lesson_key, action, detail, at").gt("at", ack).in("action", ["nieuw", "bijgewerkt", "weer-geldig", "vervallen"]).order("at", { ascending: false }).limit(8)
    const titles = new Map((lessons || []).map(l => [l.key, l.title]))
    log = (rows || []).map(r => ({ at: r.at, action: r.action, title: titles.get(r.lesson_key) || r.lesson_key, detail: r.detail }))
  }
  return { items, log, unseen, notable }
}

const POP = "pop:"

// scope "popup": pop-up gezien (markering blijft); scope "row": de meting zelf bekeken (markering weg, pop-up ook)
export async function markNewsSeen(email: string, keys: string[], scope: "popup" | "row") {
  const at = new Date().toISOString()
  const list = scope === "popup" ? [...keys.map(k => `${POP}${k}`), NEWS_LESSONS_KEY] : [...keys, ...keys.map(k => `${POP}${k}`)]
  const rows = [...new Set(list)].slice(0, 400).map(k => ({ user_email: email, item_key: k, seen_at: at }))
  const { error } = await getSupabase().from("seo_seen").upsert(rows)
  if (error) throw new Error(error.message)
}
