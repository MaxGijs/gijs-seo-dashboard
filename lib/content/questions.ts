// Klantvragen-engine (puur, getest). Naast het nieuws ontdekt het dashboard zelf vragen van woningeigenaren:
// 1. uit Search Console: vragen en problemen waarop Gijs al zichtbaar is (positie 5–20, groeiend, of
//    vertoningen zonder klikken), gegroepeerd per zoekintentie, zodat varianten één kans worden;
// 2. uit groeiende kennisartikelen: op welke vragen het artikel zichtbaar wordt en welke vervolgvragen
//    binnen hetzelfde onderwerp mogelijk zijn (onderzoeksrichting, geen bewezen zoekvraag).
// Geen verzonnen volumes: alles wat niet gemeten is, staat als "niet gemeten" of "beredeneerd".

import type { Draft, Ctx } from "./build"
import { placeTest } from "./build"
import { CATEGORY_META, classify, conceptLabel, CONCEPTS, conceptsIn, focusOf, FOLLOW_UPS, keywordRelevance, sameMainQuestion, type Kind } from "./customer"
import { SCAN_SERVICE, type ContentIdea, type KeywordRef } from "./model"

const BRAND = /gijs|groen in je straat|groeninjestraat/
const QUESTION_WORD = /^(wat|hoe|waarom|wanneer|welke|welk|hoeveel|kan|kun|is|zijn|moet|heb|wordt|mag|waar)\b/
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const nl = (n: number) => n.toLocaleString("nl-NL")
const plain = (c: string) => conceptLabel(c).replace(/ \(.*\)$/, "")
const withArticle = (c: string) => (["warmtepomp", "cv-ketel", "thuisbatterij", "ems"].includes(c) ? `een ${plain(c)}` : plain(c))

// Eén leesbare klantvraag bij een groep zoekwoorden
export function clusterQuestion(top: string, kind: Kind, concepts: string[]): string {
  if (QUESTION_WORD.test(top)) return `${cap(top.replace(/\?+$/, ""))}?`
  const m = concepts.filter(c => CONCEPTS.find(x => x.id === c)?.kind === "maatregel").map(withArticle)[0]
  const t = concepts.filter(c => !["kosten", "subsidie"].includes(c)).map(plain)
  switch (kind) {
    case "A": return `${cap(top)}: wat is de oorzaak en wat helpt?`
    case "B": return m ? `Is ${m} geschikt voor mijn woning?` : `${cap(top)}: kan dat bij mijn woning?`
    case "C": return m ? `Wat kost ${m} en wat levert het op?` : `${cap(top)}: wat kost het en wat levert het op?`
    case "D": return `${cap(top)}: wat is de beste keuze voor mijn woning?`
    case "E": return `Wat verandert er rond ${t.length ? t.join(" en ") : top}, en wat betekent dat voor mij?`
    case "F": return m ? `Hoe gaat ${m} in de praktijk?` : `${cap(top)}: hoe pak je het aan?`
    default: return cap(top)
  }
}

type IdeaRef = Pick<ContentIdea, "id" | "title" | "status"> & Partial<Pick<ContentIdea, "published_url" | "target_page" | "created_at" | "feedback" | "decision_note">>
// Bestaat er al een open of afgewezen kans met dezelfde hoofdvraag? Dan geen nieuwe (afwijzing blijft staan).
export function blockedBy(question: string, existing: IdeaRef[], now = Date.now()): { id: string; title: string; why: string } | null {
  for (const e of existing) {
    if (e.status === "verlopen") continue
    if (e.status === "afgewezen" && e.created_at && now - new Date(e.created_at).getTime() > 120 * 864e5) continue
    // Afgewezen omdat het nieuws verkeerd gekoppeld was: zegt niets over de vraag zelf
    if (e.status === "afgewezen" && /verkeerd gekoppeld|voetbal|niks met|niets met/i.test(`${e.decision_note || ""} ${(e.feedback || []).map(f => f.note || "").join(" ")}`)) continue
    // Ook op de klantvraag van die kans: hetzelfde voorstel met een andere titel komt niet terug
    const s = [e.title, (e as any).insight?.question].filter(Boolean).some(t => sameMainQuestion({ title: question }, { title: t as string }).same)
    if (s) return { id: e.id, title: e.title, why: e.status === "afgewezen" ? `eerder afgewezen: "${e.title}"` : e.status === "gepubliceerd" ? `al gepubliceerd: "${e.title}"` : e.status === "later" ? `uitgesteld: "${e.title}"` : e.status === "samengevoegd" ? `samengevoegd in een andere kans: "${e.title}"` : `staat al als kans: "${e.title}"` }
  }
  return null
}

export function questionDrafts(ctx: Ctx, opts: { max?: number; now?: Date } = {}): { drafts: Draft[]; skipped: string[] } {
  const now = opts.now || new Date()
  const month = now.toISOString().slice(0, 7)
  const isPlace = placeTest(ctx)
  const prev = ctx.prevQueries || new Map<string, number>()
  // Vragen en problemen (niet: merknaam, plaatsnaam, kale onderwerpen zonder vraag)
  const groups = new Map<string, { kind: Kind; concepts: string[]; qs: KeywordRef[] }>()
  for (const q of ctx.queries) {
    if (q.impressions < 5 || BRAND.test(q.query) || isPlace(q.query)) continue
    const kind = classify(q.query).kind
    if (!["A", "B", "C", "D", "E", "F"].includes(kind)) continue
    const concepts = conceptsIn(q.query)
    if (!concepts.length) continue
    const key = `${kind}|${[...concepts].sort().join("+")}`
    const g = groups.get(key) || { kind, concepts, qs: [] }
    g.qs.push(q); groups.set(key, g)
  }
  // Varianten van dezelfde vraag ("vochtige kruipruimte", "kruipruimte vochtig isoleren") worden één kans
  const top = (g: { qs: KeywordRef[] }) => [...g.qs].sort((a, b) => b.impressions - a.impressions)[0].query
  const ordered = [...groups.entries()].sort((a, b) => b[1].qs.reduce((s, q) => s + q.impressions, 0) - a[1].qs.reduce((s, q) => s + q.impressions, 0))
  const merged: [string, { kind: Kind; concepts: string[]; qs: KeywordRef[] }][] = []
  for (const [key, g] of ordered) {
    const host = merged.find(([, h]) => sameMainQuestion({ title: top(h) }, { title: top(g) }).same)
    if (host) { host[1].qs.push(...g.qs); host[1].concepts = [...new Set([...host[1].concepts, ...g.concepts])] }
    else merged.push([key, { ...g, qs: [...g.qs] }])
  }
  const drafts: (Draft & { _imp: number })[] = []
  const skipped: string[] = []
  for (const [key, g0] of merged) {
    // Elk zoekwoord in de groep apart toetsen aan de vraag: alleen dezelfde informatiebehoefte telt mee
    const sorted0 = [...g0.qs].sort((a, b) => b.impressions - a.impressions)
    const asked0 = sorted0.slice(0, 3).find(q => QUESTION_WORD.test(q.query)) || sorted0[0]
    const q0 = clusterQuestion(asked0.query, g0.kind, g0.concepts)
    const f0 = focusOf(q0)
    const rated = g0.qs.map(q => ({ q, r: keywordRelevance(q.query, f0, isPlace) }))
    const g = { ...g0, qs: rated.filter(x => x.r.relevance === "direct").map(x => x.q) }
    const looseInGroup = rated.filter(x => x.r.relevance !== "direct")
    if (!g.qs.length) continue
    const imp = g.qs.reduce((s, q) => s + q.impressions, 0)
    const before = g.qs.reduce((s, q) => s + (prev.get(q.query) || 0), 0)
    const clicks = g.qs.reduce((s, q) => s + q.clicks, 0)
    const avgPos = g.qs.reduce((s, q) => s + (q.position || 0) * q.impressions, 0) / Math.max(1, imp)
    const growing = before > 0 ? imp >= before * 1.3 && imp - before >= 15 : imp >= 20 && prev.size > 0
    const striking = avgPos >= 5 && avgPos <= 20
    if (imp < 30 && !(growing && imp >= 15)) continue
    if (!striking && !growing && clicks > 0) continue
    const qs = [...g.qs].sort((a, b) => b.impressions - a.impressions)
    const asked = qs.slice(0, 3).find(q => QUESTION_WORD.test(q.query)) || qs[0]
    const question = clusterQuestion(asked.query, g.kind, g.concepts)
    const block = blockedBy(question, ctx.existing as IdeaRef[], now.getTime())
    if (block) { skipped.push(`${question} (${block.why})`); continue }
    const measure = g.concepts.map(c => CONCEPTS.find(x => x.id === c)).find(c => c?.kind === "maatregel" && c.service && ctx.services.includes(c.service))
    const service = measure?.service || SCAN_SERVICE
    const focus = focusOf(question)
    const keywords: KeywordRef[] = qs.slice(0, 25).map(q => ({ ...q, relevance: "direct", why: `Zelfde klantvraag (${CATEGORY_META[g.kind].short.toLowerCase()}: ${g.concepts.map(conceptLabel).join(", ")}).` }))
    // Verwante zoekwoorden als context (tellen niet mee); uit de eigen groep ook de niet-relevante met reden
    const extra = ctx.queries.filter(q => !g0.qs.some(x => x.query === q.query) && !BRAND.test(q.query)).map(q => ({ q, r: keywordRelevance(q.query, focus, isPlace) }))
      .filter(x => x.r.relevance === "indirect").sort((a, b) => b.q.impressions - a.q.impressions).slice(0, 8).map(x => ({ ...x.q, relevance: "indirect" as const, why: x.r.why }))
    const loose = looseInGroup.filter(x => x.r.relevance === "indirect").sort((a, b) => b.q.impressions - a.q.impressions).slice(0, 8).map(x => ({ ...x.q, relevance: "indirect" as const, why: x.r.why }))
    drafts.push({
      _imp: imp,
      fingerprint: `klantvraag:${key}:${month}`,
      origin: "zoekdata",
      subject: question, question, kind: g.kind,
      summary: `${qs.length} ${qs.length === 1 ? "zoekvraag" : "zoekvragen"} met dezelfde intentie, samen ${nl(imp)} vertoningen in 28 dagen: ${qs.slice(0, 4).map(q => `"${q.query}"`).join(", ")}.`,
      whyNow: `Woningeigenaren stellen deze vraag al en Gijs is zichtbaar (gemiddeld positie ${avgPos.toFixed(1).replace(".", ",")}), maar krijgt ${clicks} ${clicks === 1 ? "klik" : "klikken"}.${before ? ` De 28 dagen daarvoor: ${nl(before)} vertoningen.` : ""} Een goed antwoord kan hier bezoekers opleveren.`,
      service, impact: g.kind === "E" ? "regelgeving" : g.kind === "C" ? "kosten" : "advies", regions: [],
      sources: [{ title: `Search Console: ${qs.length} zoekvragen (${CATEGORY_META[g.kind].short.toLowerCase()})`, publisher: "Google Search Console", date: now.toISOString(), reliability: "eigen-data" }],
      ageDays: null, reliability: "eigen-data", keywords: [...keywords, ...extra, ...loose], fixedKeywords: true,
      titleOverride: [{ angle: "neutraal", title: question.length <= 80 ? question : `${question.slice(0, 77)}…` }],
      format: g.kind === "D" ? "Vergelijking" : g.kind === "F" ? "Stappenplan" : "Kennisartikel",
    })
  }
  return { drafts: drafts.sort((a, b) => b._imp - a._imp).slice(0, opts.max ?? 6).map(({ _imp, ...d }) => d), skipped }
}

// ── Groeiende kennisartikelen ───────────────────────────────────────────────

export interface GrowingArticle {
  id: string; title: string; path: string
  imp7: number; prev7: number; days: number       // vertoningen laatste 7 dagen, de 7 dagen daarvoor, dagen data
  queries: KeywordRef[]                           // zoekvragen waarop het artikel zichtbaar is (Search Console)
}

export function isGrowing(a: Pick<GrowingArticle, "imp7" | "prev7">) {
  return a.imp7 >= 40 && (a.prev7 === 0 || a.imp7 >= a.prev7 * 1.3)
}

export function growthDrafts(articles: GrowingArticle[], ctx: Ctx, now = new Date()): { drafts: Draft[]; skipped: string[] } {
  const month = now.toISOString().slice(0, 7)
  const isPlace = placeTest(ctx)
  const drafts: Draft[] = [], skipped: string[] = []
  for (const a of articles.filter(isGrowing)) {
    const concepts = focusOf(a.title).concepts
    const own = a.queries.slice(0, 8)
    // Vervolgvragen: onderzoeksrichtingen bij de onderwerpen van het artikel, plus vragen uit de eigen zoekdata
    const candidates = [...new Set(concepts.flatMap(c => FOLLOW_UPS[c] || []))]
      .filter(q => !sameMainQuestion({ title: q }, { title: a.title }).same)
      .map(q => {
        const f = focusOf(q)
        const direct = ctx.queries.filter(k => keywordRelevance(k.query, f, isPlace).relevance === "direct" && !own.some(o => o.query === k.query))
        return { q, direct, imp: direct.reduce((s, k) => s + k.impressions, 0), block: blockedBy(q, ctx.existing as IdeaRef[], now.getTime()) }
      })
    // Niet twee keer dezelfde vervolgvraag uit één scan (meerdere groeiende artikelen over hetzelfde onderwerp)
    const taken = (q: string) => drafts.some(d => d.question && sameMainQuestion({ title: q }, { title: d.question }).same)
    candidates.filter(c => !c.block && taken(c.q)).forEach(c => skipped.push(`${c.q} (al voorgesteld bij een ander groeiend artikel)`))
    const open = candidates.filter(c => !c.block && !taken(c.q))
    candidates.filter(c => c.block).forEach(c => skipped.push(`${c.q} (${c.block!.why})`))
    if (!open.length) continue
    open.sort((x, y) => y.imp - x.imp)
    const best = open[0]
    const measured = open.filter(c => c.imp > 0)
    const advice = best.imp >= 20 ? "nieuw" : "bijwerken"
    const label = concepts.map(conceptLabel).join(", ")
    drafts.push({
      fingerprint: `groei:${a.id}:${month}`,
      origin: "groei",
      subject: `Vervolgvragen bij "${a.title}"`,
      question: best.q, kind: classify(best.q).kind,
      summary: `Het artikel "${a.title}" groeit (${nl(a.imp7)} vertoningen in 7 dagen${a.prev7 ? `, daarvoor ${nl(a.prev7)}` : ""}). Mogelijke vervolgvragen: ${open.slice(0, 5).map(c => `"${c.q}" (${c.imp ? `${nl(c.imp)} vertoningen gemeten` : "niet gemeten"})`).join(", ")}.`,
      whyNow: `Een groeiend kennisartikel over ${label} laat zien dat dit onderwerp leeft. ${measured.length ? `${measured.length} vervolgvraag${measured.length === 1 ? "" : "en"} ${measured.length === 1 ? "heeft" : "hebben"} eigen gemeten zoekvraag.` : "De vervolgvragen zijn nog niet gemeten: onderzoek eerst of ze leven, of voeg ze als korte vraag toe aan het artikel."}`,
      service: null, impact: "advies", regions: [],
      sources: [{ title: `Search Console: "${a.title}" (${a.path})`, publisher: "Google Search Console", date: now.toISOString(), reliability: "eigen-data" }],
      ageDays: null, reliability: "eigen-data",
      keywords: best.direct.slice(0, 15).map(k => ({ ...k, relevance: "direct" as const, why: `Past bij de vervolgvraag "${best.q}".` })), fixedKeywords: true,
      advice, targetPage: advice === "bijwerken" ? a.path : null,
      adviceReason: advice === "bijwerken" ? `de vervolgvragen hebben nog geen eigen gemeten zoekvraag; begin met een korte alinea of veelgestelde vraag in "${a.title}" en kijk of die vertoningen krijgt` : `"${best.q}" heeft eigen zoekvraag (${nl(best.imp)} vertoningen) en is een andere hoofdvraag dan het artikel`,
      evidence: [`Het artikel is zichtbaar op: ${own.slice(0, 5).map(k => `"${k.query}" (${nl(k.impressions)})`).join(", ") || "nog geen zoekvragen bekend"}. Vroeg signaal, geen structurele prestatie.`],
      potential: best.imp ? [] : [`het artikel over ${label} groeit; verwante vragen kunnen meeliften`],
      titleOverride: [{ angle: "neutraal", title: best.q }],
      format: advice === "bijwerken" ? "Update bestaande pagina" : "Kennisartikel",
      sameQuestion: advice === "bijwerken" ? { title: a.title, path: a.path, level: "thema" } : null,
    })
    // Dienst: de eerste maatregel van het artikel die op de site staat
    const m = concepts.map(c => CONCEPTS.find(x => x.id === c)).find(c => c?.service && ctx.services.includes(c.service))
    drafts[drafts.length - 1].service = m?.service || SCAN_SERVICE
  }
  return { drafts, skipped }
}

