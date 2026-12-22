"use client"

import { explainUpdate } from "@/lib/explain"
import { CertaintyWhy, MeasuredFacts, NextMeasure, WhyOutcome } from "@/components/panel/MeasureExplain"
import PageBehavior from "@/components/panel/PageBehavior"
import Attachments from "@/components/Attachments"
import ContentMergeSection from "./ContentMergeSection"
import { CustomerInsight, KeywordRelevance } from "./CustomerInsight"
import { WAIT_NOTE } from "@/lib/content/measuring"
import { CONTENT_TYPES, contentTypeLabel, contentTypeOf, OTHER_SUGGESTIONS, typesForMeasure, type ContentType } from "@/lib/content/contentType"
import PageTimeline from "@/components/panel/PageTimeline"
import { CELL_TEXT, cellState, comparablesFor, CONTENT_GOALS, dueDate, needs56, planVerdict, planWindowOf, suggestGoal, suggestThreshold, thin, type ArticleKey, type CellState, type ContentGoal } from "@/lib/content/plan"
import { CONTENT_STEP } from "@/lib/content/useContent"
import { articleVerdict } from "@/lib/content/verdict"
import { compare, isPageUpdate, judgeUpdate, nextMilestone, UPDATE_MILESTONES, updateNeeds56, updateEvidence, updateLabel, type UpdateJudgement, type UpdatePoint } from "@/lib/content/update"
import { ownerName } from "@/components/OwnerSelect"
import { Fragment, useEffect, useMemo, useState } from "react"
import { AlertTriangle, BarChart3, Check, ClipboardCheck, Copy, ExternalLink, FileText, Gauge, HelpCircle, Lightbulb, MessageSquareText, Newspaper, PenLine, Send, Sparkles, StickyNote, Trash2, X, ArrowLeft, Pencil } from "lucide-react"
import { useWorkspace } from "@/lib/workspace"
import { Alert, Badge } from "@/components/ui"
import OwnerSelect from "@/components/OwnerSelect"

const BASIS_META: Record<Basis, { label: string; tone: "success" | "info" | "neutral"; hint: string }> = {
  gemeten: { label: "gemeten", tone: "success", hint: "Rechtstreeks uit data: Search Console of de publicatiedatum van de bron" },
  afgeleid: { label: "afgeleid", tone: "info", hint: "Door een vaste regel bepaald op basis van gemeten gegevens" },
  aangenomen: { label: "aangenomen", tone: "neutral", hint: "Vaste aanname tot er echte data is" },
}
import { dateShort, num, pct, pos } from "@/lib/format"
import { useNarrow } from "@/lib/useNarrow"
import { trend, versusGoal, type Trend, type TrendUnit } from "@/lib/trend"
import { TrendValue } from "@/components/panel/TrendValue"
import { stepDelta, type DeltaKind } from "@/lib/content/delta"
import { CERTAINTY_LABEL, POSITION_MIN, RESULT } from "@/lib/effects"
import { articleConclusion, type Conclusion } from "@/lib/content/conclusion"
import {
  type Angle, type ContentIdea, ANGLE_META, effectiveScore, FEEDBACK_TAGS, FORMATS, IMPACT_META, ORIGIN_META, RELEVANCE_META, RELIABILITY_META,
  REVIEW_ROLES, requiredReviews, serviceLabel, STATUS_META, consistencyIssues, type Basis,
} from "@/lib/content/model"
import { buildBriefing, lessonsFrom, styleGuideFrom } from "@/lib/content/briefing"
import { buildRelevancePrompt } from "@/lib/content/relevance"
import { briefingNotes, CONCEPT_REASONS, learnFromFeedback, previewNote, REASONS, reasonTag } from "@/lib/content/feedback"
import { coverageFor, coverageText, coverDocs } from "@/lib/content/coverage"
import { effortForIdea } from "@/lib/effort"
import { ago, scoreTone } from "./ContentView"

const SITE = "https://www.groeninjestraat.nl"
const FLOW = ["nieuw", "geaccepteerd", "briefing", "concept", "review", "goedgekeurd", "gepubliceerd"] as const

// Kolomkop van een meting: "Na 7 d" met de meetperiode eronder (of de verwachte datum als die nog komt)
function PointHead({ days, window, due }: { days: number; window?: string | { start: string; end: string } | null; due?: string | null }) {
  let sub: string | null = null, title: string | undefined
  if (window) {
    const [a, b] = typeof window === "string" ? window.split(/\s*[–-]\s*(?=\d{4}-)/) : [window.start, window.end]
    if (a && b) { sub = `${dateShort(a)} – ${dateShort(b)}`; title = `Gemeten over ${dateNl(a)} t/m ${dateNl(b)}` }
  } else if (due) { sub = `verwacht ${dateShort(due)}`; title = `Deze meting volgt rond ${dateNl(due)}` }
  return <th className="num point-head" title={title}>Na {days} d{sub && <span className="point-head-sub">{sub}</span>}</th>
}

function dateNl(iso?: string | null) {
  return iso ? new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" }) : "datum onbekend"
}

function Tags({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="tag-pick">
      {FEEDBACK_TAGS.map(t => (
        <button type="button" key={t} className={`chip chip-sm${value.includes(t) ? " is-active" : ""}`} onClick={() => onChange(value.includes(t) ? value.filter(x => x !== t) : [...value, t])}>{t}</button>
      ))}
    </div>
  )
}

export default function ContentPanel({ idea, all, onClose, onUpdate, onDeleted, variant = "panel", backLabel = "Terug" }: { idea: ContentIdea; all: ContentIdea[]; onClose: () => void; onUpdate: (i: ContentIdea) => void; onDeleted?: (id: string) => void; variant?: "panel" | "page"; backLabel?: string }) {
  const isPage = variant === "page"
  const [confirmDelete, setConfirmDelete] = useState(false)
  const { toast, users, me, inventory } = useWorkspace()
  const [editNote, setEditNote] = useState(false)
  const [attCount, setAttCount] = useState(0)
  const [noteText, setNoteText] = useState(idea.note || "")
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<null | "edit" | "reject" | "later" | "feedback">(null)
  const [tags, setTags] = useState<string[]>([])
  const [note, setNote] = useState("")
  const [form, setForm] = useState({ title: idea.title, angle: idea.angle || "neutraal", format: idea.format || "", advice: idea.advice || "nieuw", score: idea.score_override ?? "", priority: idea.priority || "middel" })
  const [briefing, setBriefing] = useState(idea.briefing || "")
  const [concept, setConcept] = useState("")
  const [final, setFinal] = useState(idea.concept_final || "")
  // Bij bijwerken staat de pagina al vast: vul de bestaande URL alvast in
  const [pubUrl, setPubUrl] = useState(idea.published_url || (isPageUpdate(idea) && idea.target_page ? `https://www.groeninjestraat.nl${idea.target_page}` : ""))
  const [pubDate, setPubDate] = useState(idea.published_at || new Date().toISOString().slice(0, 10))
  // Soort content bij publicatie: artikel, aangepaste pagina of overig (met omschrijving)
  const [pubType, setPubType] = useState<ContentType>(() => contentTypeOf(idea))
  const [typeNote, setTypeNote] = useState(idea.content_type_note || "")
  const [onExisting, setOnExisting] = useState(isPageUpdate(idea))
  const [updateNote, setUpdateNote] = useState("")
  const [typeEdit, setTypeEdit] = useState(false)
  // Primair doel en succesgrens (vastgelegd bij publicatie)
  const [plan, setPlan] = useState<PlanDraft>(() => draftPlan(idea, all))
  // Een doel is optioneel: standaard wordt een artikel alleen gevolgd (cijfers, vergelijking en conclusie)
  const [withGoal, setWithGoal] = useState(!!idea.success_plan)

  useEffect(() => {
    if (isPage) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose, isPage])
  useEffect(() => { setFinal(idea.concept_final || ""); setBriefing(idea.briefing || "") }, [idea.id, idea.concept_final, idea.briefing])

  // Lessen voor de briefing: vaak gekozen redenen + aandachtspunten uit eigen toelichtingen
  // Staat dit al op de site? Bekend uit de nachtelijke controle, of anders vergeleken met gepubliceerde artikelen
  const dupGuess = useMemo(() => {
    if (idea.covered_by?.path) return idea.covered_by.path
    const dates = idea.sources.map(s => s.date).filter(Boolean).sort() as string[]
    return coverageFor({ id: idea.id, subject: idea.title, summary: idea.summary, whyNow: idea.why_now, sourceTitles: idea.sources.map(s => s.title), service: idea.service, date: dates.slice(-1)[0] || idea.created_at }, coverDocs(all, []))?.path || null
  }, [idea, all])
  const dupNote = (n: string) => `Staat al op de site: ${dupGuess || "/kennis/…"}. ${n.replace(/^Staat al op de site:[^\n]*?\.\s*/, "")}`.trim()
  const notePreview = useMemo(() => (mode === "reject" ? previewNote(note, idea, all) : null), [mode, note, idea, all])
  const lessons = useMemo(() => [...lessonsFrom(all), ...briefingNotes(learnFromFeedback(all))], [all])
  const style = useMemo(() => styleGuideFrom(all, idea.id), [all, idea.id])
  const score = effectiveScore(idea)
  const step = STATUS_META[idea.status].step
  const needed = requiredReviews(idea)
  const issues = consistencyIssues(idea)

  // Titel aanpassen kan in elke fase (ook na accepteren); de werktitel in de briefing gaat mee
  const [titleEdit, setTitleEdit] = useState<string | null>(null)
  const saveTitle = async () => {
    const title = (titleEdit || "").trim()
    if (!title || title === idea.title) { setTitleEdit(null); return }
    const fields: Record<string, string> = { title }
    if (idea.briefing?.includes(`Werktitel: ${idea.title}`)) fields.briefing = idea.briefing.split(`Werktitel: ${idea.title}`).join(`Werktitel: ${title}`)
    if (await act({ action: "edit", fields }, fields.briefing ? "Titel aangepast, ook in de briefing" : "Titel aangepast")) setTitleEdit(null)
  }
  const act = async (body: Record<string, unknown>, ok?: string) => {
    setBusy(true)
    try {
      const res = await fetch(`/api/content/${idea.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`)
      onUpdate(json.idea)
      if (ok) toast(ok)
      setMode(null); setTags([]); setNote("")
      return true
    } catch (e: any) { toast(e.message, "error"); return false }
    finally { setBusy(false) }
  }

  const makeBriefing = async () => {
    const text = buildBriefing(idea, lessons, style)
    setBriefing(text)
    const saved = await act({ action: "edit", fields: { briefing: text } })
    if (saved) await act({ action: "status", status: "briefing" }, "Briefing klaar")
  }
  // Opdracht voor Claude (met de Gijs-koppeling): opzet maken en terugzetten in het dashboard
  const askOutline = async () => {
    const prompt = `Gebruik de Gijs-koppeling. Haal met artikel_opzet alles op voor contentkans ${idea.id} ("${idea.title}") en maak de opzet volgens de instructie. Laat hem mij zien en sla hem daarna op met artikel_opzet_opslaan.`
    try {
      await navigator.clipboard.writeText(prompt)
      toast("Opdracht gekopieerd. Plak hem in Claude (met de connector Gijs aan).")
    } catch { toast("Kopiëren lukte niet; selecteer de tekst handmatig.", "error") }
  }
  // Relevantie-check: net als de briefing een volledige prompt met alle gegevens van de kans.
  // Alleen kopiëren (geen Claude-tabblad, geen koppeling nodig); het oordeel leg je daarna hier vast.
  type RelVerdict = NonNullable<ContentIdea["relevance_check"]>["verdict"]
  const [relevanceText, setRelevanceText] = useState<string | null>(null)
  const [relevanceCopied, setRelevanceCopied] = useState(false)
  const [relVerdict, setRelVerdict] = useState<RelVerdict | null>(null)
  const [relReason, setRelReason] = useState("")
  const askRelevance = () => { setRelevanceText(buildRelevancePrompt(idea, all)); setRelVerdict(null); setRelReason("") }
  const copyRelevance = async () => {
    if (!relevanceText) return
    try {
      await navigator.clipboard.writeText(relevanceText)
      setRelevanceCopied(true)
      setTimeout(() => setRelevanceCopied(false), 2500)
      toast("Prompt gekopieerd. Plak hem in Claude en leg het oordeel hieronder vast.")
    } catch { toast("Kopiëren lukte niet; selecteer de tekst in het vak en kopieer hem zelf.", "error") }
  }
  // Plakt iemand het hele antwoord van Claude, dan halen we het oordeel uit de regel "OORDEEL: …"
  const onRelReason = (text: string) => {
    setRelReason(text)
    const m = text.match(/OORDEEL\s*:\s*\**\s*(niet[ _-]?relevant|twijfel|relevant)/i)
    if (m && !relVerdict) setRelVerdict(/niet/i.test(m[1]) ? "niet_relevant" : /twijfel/i.test(m[1]) ? "twijfel" : "relevant")
  }
  const saveRelevance = async () => {
    if (!relVerdict || !relReason.trim()) return
    const ok = await act({ action: "relevantie", verdict: relVerdict, reasoning: relReason.trim() }, "Oordeel van Claude vastgelegd")
    if (ok) { setRelevanceText(null); setRelVerdict(null); setRelReason("") }
  }
  const copyBriefing = async () => {
    try {
      await navigator.clipboard.writeText(briefing)
      toast("Briefing gekopieerd. Plak hem in Claude en zet het concept daarna hier terug.")
    } catch { toast("Kopiëren lukte niet; selecteer de tekst handmatig.", "error") }
  }

  const sourcesByDate = [...idea.sources].sort((a, b) => +new Date(b.date || 0) - +new Date(a.date || 0))
  const corrections = idea.score_parts.filter(p => p.label === "Correctie")
  const parts = idea.score_parts.filter(p => p.label !== "Correctie")

  const headEl = (
    <div className="panel-head">
          <div className="panel-head-top">
            <div className="panel-tags">
              <Badge tone="neutral">{ORIGIN_META[idea.origin].label}</Badge>
              {idea.impact && idea.impact !== "overig" && <Badge tone="neutral">{IMPACT_META[idea.impact].label}</Badge>}
              <Badge tone={step < 0 ? "neutral" : "success"} dot>{STATUS_META[idea.status].label}</Badge>
              <OwnerSelect value={idea.owner} onChange={o => act({ action: "owner", owner: o }, o ? "Toegewezen" : "Toewijzing verwijderd")} />
            </div>
            {!isPage && <button className="icon-btn" onClick={onClose} aria-label="Sluiten"><X /></button>}
          </div>
          {titleEdit !== null ? (
            <form className="cp-title-edit" onSubmit={e => { e.preventDefault(); saveTitle() }}>
              <label className="sr-only" htmlFor="cp-title-input">Titel</label>
              <input id="cp-title-input" className="input" value={titleEdit} maxLength={200} autoFocus disabled={busy} onChange={e => setTitleEdit(e.target.value)} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setTitleEdit(null) } }} />
              <div className="inline-form-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTitleEdit(null)} disabled={busy}>Annuleren</button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !titleEdit.trim() || titleEdit.trim() === idea.title}>Titel opslaan</button>
              </div>
              {idea.briefing && <p className="field-hint">De werktitel in de briefing gaat mee.{step >= 3 ? " Het concept zelf pas je aan in de tekst." : ""}</p>}
            </form>
          ) : (
            <h2 className="panel-title cp-title-row" id="cp-title">
              <span>{idea.title}</span>
              {idea.status !== "samengevoegd" && <button type="button" className="icon-btn cp-title-btn" onClick={() => setTitleEdit(idea.title)} aria-label="Titel aanpassen" title="Titel aanpassen"><Pencil aria-hidden /></button>}
            </h2>
          )}
          <p className="panel-subtitle">{idea.format} · {serviceLabel(idea.service)}{idea.regions.length ? ` · ${idea.regions.map(r => r[0].toUpperCase() + r.slice(1)).join(", ")}` : ""} · gevonden {ago(idea.created_at)}</p>
          {step >= 0 && (
            <ol className="flow" aria-label="Voortgang">
              {FLOW.map(s => <li key={s} className={STATUS_META[s].step < step ? "is-done" : STATUS_META[s].step === step ? "is-current" : ""}>{STATUS_META[s].label}</li>)}
            </ol>
          )}
        </div>
  )
  const bodyEl = (
    <>
          {issues.length > 0 && (
            <div className="psec" style={{ paddingBottom: 0 }}>
              <Alert tone="error" title="Dit voorstel is geblokkeerd: de onderbouwing klopt niet">{issues.join(" ")}</Alert>
            </div>
          )}
          {/* Wat het systeem zelf deed, en hoe je het terugdraait */}
          {idea.status === "later" && idea.decision_note?.startsWith(WAIT_NOTE) && (
            <div className="psec covered" style={{ paddingBottom: 0 }}>
              <Alert tone="info" title={`Wacht op een lopende meting${idea.due_date ? ` (tot ${dateNl(idea.due_date)})` : ""}`}>
                {idea.decision_note.slice(WAIT_NOTE.length).trim()} Veranderd: de status ging naar Later; verder is er niets aangepast.
              </Alert>
            </div>
          )}
          {idea.status === "verlopen" && (
            <div className="psec covered" style={{ paddingBottom: 0 }}>
              <Alert tone="info" title="Het systeem heeft deze kans gearchiveerd"
                action={<button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act({ action: "status", status: "nieuw" }, "Teruggezet naar Te beoordelen")}>Terugzetten</button>}>
                {(idea.decision_note || "Automatisch gearchiveerd: het nieuws is te oud en de kans is niet opgepakt.").replace(/^Automatisch gearchiveerd:\s*/, "Reden: ")} Veranderd: de status ging van Te beoordelen naar Archief; verder is er niets aangepast. Terugzetten zet de kans weer bij Te beoordelen.
              </Alert>
            </div>
          )}
          {idea.covered_by && (idea.status === "nieuw" || idea.status === "later") && (
            <div className="psec covered" style={{ paddingBottom: 0 }}>
              <Alert tone="warning" title={idea.covered_by.strength === "zelfde-nieuws" ? "Dit nieuws staat al op de site" : "Dit onderwerp staat al op de site"}
                action={<button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act({ action: "status", status: "afgewezen", tags: [], note: `Staat al op de site: ${idea.covered_by!.path || idea.covered_by!.title}. ${coverageText(idea.covered_by!)}` }, "Afgewezen: staat al op de site")}>Afwijzen: staat al op de site</button>}>
                {coverageText(idea.covered_by).replace(/^(Hetzelfde nieuws|Dit onderwerp) staat al op de site in /, "Gevonden in ")}{" "}
                {idea.covered_by.path && <a style={{ whiteSpace: "nowrap" }} href={`https://www.groeninjestraat.nl${idea.covered_by.path}`} target="_blank" rel="noopener noreferrer">Bekijk de pagina<ExternalLink aria-hidden style={{ width: 12, height: 12, marginLeft: 3, verticalAlign: -1 }} /></a>}
                {idea.covered_by.strength === "onderwerp" && <> Het advies is daarom: die pagina bijwerken in plaats van een nieuw artikel.</>}
              </Alert>
            </div>
          )}
          <section className="psec" aria-label="Samenvatting">
            <div className={`summary${score < 45 ? " summary-afwachten" : ""}`}>
              <span className="summary-verdict"><Lightbulb aria-hidden />{idea.advice === "bijwerken" ? "Bestaande pagina bijwerken" : idea.advice === "niets" ? "Niets doen" : "Nieuw artikel schrijven"}</span>
              <p className="summary-task">{idea.why_now}</p>
              {idea.advice_note && <p className="summary-note">{idea.advice_note}</p>}
              {idea.insight ? <CustomerInsight idea={idea} score={score} /> : <table className="ptable ptable-kv summary-table">
                <tbody>
                  <tr><th scope="row">Score</th><td><span className={`score-inline score-${scoreTone(score)}`}>{score}</span>{idea.score_override !== null && <span className="subtle"> (berekend {idea.score})</span>}</td></tr>
                  <tr><th scope="row">Prioriteit</th><td>{idea.priority ? idea.priority[0].toUpperCase() + idea.priority.slice(1) : "—"}</td></tr>
                  <tr><th scope="row">Inspanning</th><td title={effortForIdea(idea).why}>{effortForIdea(idea).label}</td></tr>
                  <tr><th scope="row">Invalshoek</th><td>{idea.angle ? ANGLE_META[idea.angle].label : "—"}</td></tr>
                  <tr><th scope="row">Commercieel</th><td>{idea.commercial_value?.split(":")[0]}</td></tr>
                  <tr><th scope="row">Bereik en autoriteit</th><td>{idea.reach_value}</td></tr>
                </tbody>
              </table>}
            </div>
          </section>

          <ContentMergeSection idea={idea} all={all} onUpdate={onUpdate} />

          <section className="psec" aria-labelledby="cp-why">
            <h3 className="psec-title" id="cp-why"><span className="psec-num">1</span>Aanleiding en bronnen</h3>
            {idea.summary && idea.summary !== idea.why_now && <p className="lead" style={{ fontSize: "var(--fs-sm)" }}>{idea.summary}</p>}
            <table className="ptable src-table">
              <thead><tr><th>Bron</th><th>Uitgever</th><th>Datum</th><th>Betrouwbaarheid</th></tr></thead>
              <tbody>{sourcesByDate.map((s, i) => (
                <tr key={i}>
                  <td>{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title} <ExternalLink aria-hidden /></a> : <b>{s.title}</b>}</td>
                  <td>{s.publisher}</td>
                  <td className="nowrap">{dateNl(s.date)}{s.firstSeen ? <span className="subtle small" style={{ display: "block" }}>gevonden op</span> : null}</td>
                  <td>{RELIABILITY_META[s.reliability]?.label}</td>
                </tr>
              ))}</tbody>
            </table>
          </section>

          <section className="psec" aria-labelledby="cp-score">
            <h3 className="psec-title" id="cp-score"><span className="psec-num">2</span>Waarom deze score</h3>
            <table className="ptable score-parts">
              <thead><tr><th>Onderdeel</th><th className="num">Punten</th><th>Waarom</th></tr></thead>
              <tbody>
                {parts.map(p => (
                  <tr key={p.label}>
                    <td style={{ width: "32%" }}><strong>{p.label}</strong>{p.basis && <div style={{ marginTop: 3 }}><span className={`badge tone-${BASIS_META[p.basis].tone}`} title={BASIS_META[p.basis].hint}>{BASIS_META[p.basis].label}</span></div>}</td>
                    <td className="num" style={{ width: 56 }}>{p.points}/{p.max}</td><td>{p.why}</td>
                  </tr>
                ))}
                {corrections.map((c, i) => <tr key={i}><td><strong>Correctie</strong></td><td /><td>{c.why}</td></tr>)}
              </tbody>
            </table>
            {idea.score_override !== null && <p className="field-hint">Een medewerker heeft de score aangepast naar {idea.score_override}.</p>}
            <p className="field-hint"><b>Gemeten</b>: rechtstreeks uit data. <b>Afgeleid</b>: door een vaste regel bepaald. <b>Aangenomen</b>: aanname tot er echte data is.</p>
          </section>

          {["nieuw", "later", "verlopen"].includes(idea.status) && (
            <section className="psec" aria-labelledby="cp-relevance">
              <h3 className="psec-title" id="cp-relevance"><HelpCircle aria-hidden />Relevantie-check door Claude{idea.relevance_check?.at && <span className="subtle">{new Date(idea.relevance_check.at).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>}</h3>
              {idea.relevance_check && !relevanceText && (
                <>
                  <div className={`verdict-box tone-${RELEVANCE_META[idea.relevance_check.verdict].tone}`}>
                    <p className="verdict-label"><b>{RELEVANCE_META[idea.relevance_check.verdict].label}</b></p>
                    <p style={{ whiteSpace: "pre-line" }}>{idea.relevance_check.reasoning}</p>
                  </div>
                  <p className="field-hint">Vastgelegd door {idea.relevance_check.by} · dit neemt de beslissing niet over, jij beoordeelt nog steeds zelf.</p>
                  <div className="inline-form-actions" style={{ justifyContent: "flex-start", marginTop: 8 }}>
                    <button className="btn btn-ghost btn-sm" onClick={askRelevance}><HelpCircle aria-hidden />Opnieuw laten beoordelen</button>
                  </div>
                </>
              )}
              {!idea.relevance_check && !relevanceText && (
                <>
                  <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>Laat Claude kritisch checken of dit onderwerp het schrijven waard is, voordat je er tijd in steekt: klopt de aanleiding nog, past het bij Gijs, is er echte zoekvraag en bestaat er al een pagina over? Je krijgt een volledige prompt met alle gegevens van deze kans om in Claude te plakken.</p>
                  <button className="btn btn-secondary btn-sm" style={{ marginTop: 8 }} onClick={askRelevance}><HelpCircle aria-hidden />Vraag Claude of dit relevant is</button>
                </>
              )}
              {relevanceText && (
                <>
                  <textarea className="textarea mono" rows={12} value={relevanceText} onChange={e => setRelevanceText(e.target.value)} aria-label="Prompt voor de relevantie-check" />
                  <div className="inline-form-actions" style={{ justifyContent: "flex-start", marginTop: 8 }}>
                    <button className="btn btn-primary btn-sm" onClick={copyRelevance}>{relevanceCopied ? <><Check aria-hidden />Gekopieerd</> : <><Copy aria-hidden />Kopiëren</>}</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setRelevanceText(null)}>Sluiten</button>
                  </div>
                  <div className="inline-form" style={{ marginTop: 14 }}>
                    <p className="field-label" id="rel-verdict-label">Oordeel van Claude vastleggen</p>
                    <div className="tag-pick" role="radiogroup" aria-labelledby="rel-verdict-label">
                      {(Object.keys(RELEVANCE_META) as RelVerdict[]).map(v => (
                        <button key={v} type="button" role="radio" aria-checked={relVerdict === v} className={`chip${relVerdict === v ? " is-active" : ""}`} onClick={() => setRelVerdict(v)}>{v === "relevant" ? "Relevant" : v === "twijfel" ? "Twijfel" : "Niet relevant"}</button>
                      ))}
                    </div>
                    <textarea className="textarea" rows={5} style={{ marginTop: 8 }} value={relReason} onChange={e => onRelReason(e.target.value)} placeholder="Plak hier het antwoord van Claude (het oordeel wordt dan vanzelf herkend)" aria-label="Antwoord van Claude" />
                    <div className="inline-form-actions" style={{ justifyContent: "flex-start", marginTop: 8 }}>
                      <button className="btn btn-secondary btn-sm" disabled={busy || !relVerdict || !relReason.trim()} onClick={saveRelevance}>Oordeel opslaan</button>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          <section className="psec" aria-labelledby="cp-plan">
            <h3 className="psec-title" id="cp-plan"><span className="psec-num">3</span>Voorstel</h3>
            <table className="ptable ptable-kv">
              <tbody>
                <tr><th scope="row">Doelgroep</th><td>{idea.audience}</td></tr>
                <tr><th scope="row">Dienst</th><td>{serviceLabel(idea.service)}{idea.target_page && <> · <a href={SITE + idea.target_page} target="_blank" rel="noopener noreferrer">{idea.target_page}</a></>}</td></tr>
                <tr><th scope="row">Zoekintentie</th><td>{idea.intent}</td></tr>
                <tr><th scope="row">Doel</th><td>{idea.goal}</td></tr>
                <tr><th scope="row">Call-to-action</th><td>{idea.cta}</td></tr>
                <tr><th scope="row">Houdbaarheid</th><td>{idea.shelf_life === "actueel" ? "Actueel (veroudert snel; plan een update)" : "Evergreen"}</td></tr>
                <tr><th scope="row">Commerciële waarde</th><td>{idea.commercial_value}</td></tr>
              </tbody>
            </table>
            {idea.title_options.length > 1 && (
              <>
                <p className="field-label" style={{ marginTop: 14 }}>Titelopties per invalshoek</p>
                <table className="ptable title-table">
                  <thead><tr><th>Invalshoek</th><th>Titel</th><th /></tr></thead>
                  <tbody>{idea.title_options.map(o => (
                    <tr key={o.title} className={o.title === idea.title ? "is-chosen" : ""}>
                      <td className="nowrap"><Badge tone={o.title === idea.title ? "success" : "neutral"}>{ANGLE_META[o.angle].label}</Badge></td>
                      <td>{o.title === idea.title ? <b>{o.title}</b> : o.title}</td>
                      <td className="nowrap">{o.title === idea.title ? <span className="subtle small">gekozen</span> : step >= 0 && step < 6 ? <button className="link-btn" disabled={busy} onClick={() => act({ action: "edit", fields: { title: o.title, angle: o.angle, ...(idea.briefing?.includes(`Werktitel: ${idea.title}`) ? { briefing: idea.briefing.split(`Werktitel: ${idea.title}`).join(`Werktitel: ${o.title}`) } : {}) } }, "Titel en invalshoek aangepast")}>Kiezen</button> : null}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </>
            )}
            <KeywordRelevance keywords={idea.keywords} />
          </section>

          <section className="psec" aria-labelledby="cp-risk">
            <h3 className="psec-title" id="cp-risk"><span className="psec-num">4</span>Risico&apos;s en onzekerheden</h3>
            <table className="ptable risk-table">
              <thead><tr><th className="col-n">#</th><th>Risico of onzekerheid</th></tr></thead>
              <tbody>{idea.risks.map((r, i) => <tr key={r}><td className="col-n"><AlertTriangle aria-hidden /></td><td>{r}</td></tr>)}</tbody>
            </table>
          </section>

          {/* ── Productie ─────────────────────────────────────────── */}
          {step >= 1 && (
            <section className="psec" aria-labelledby="cp-brief">
              <h3 className="psec-title" id="cp-brief"><FileText aria-hidden />Briefing voor Claude</h3>
              {!idea.briefing ? (
                <>
                  <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>De briefing bevat de aanleiding, bronnen met datum, doelgroep, dienst, zoekwoorden, structuur en de schrijfregels van Gijs{lessons.length ? `, plus ${lessons.length} ${lessons.length === 1 ? "les" : "lessen"} uit eerdere correcties` : ""}{style ? `, en ${style.measured ? "de stijl van jullie best presterende artikelen" : "de stijl van jullie eigen teksten"} als voorbeeld` : ""}.</p>
                  <button className="btn btn-primary btn-sm" style={{ marginTop: 10 }} disabled={busy} onClick={makeBriefing}><FileText aria-hidden />Briefing maken</button>
                </>
              ) : (
                <>
                  <textarea className="textarea mono" rows={10} value={briefing} onChange={e => setBriefing(e.target.value)} aria-label="Briefing" />
                  <div className="inline-form-actions" style={{ justifyContent: "flex-start", marginTop: 8 }}>
                    <button className="btn btn-primary btn-sm" onClick={copyBriefing}><Copy aria-hidden />Briefing kopiëren</button>
                    {briefing !== idea.briefing && <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act({ action: "edit", fields: { briefing } }, "Briefing opgeslagen")}>Wijzigingen opslaan</button>}
                  </div>
                </>
              )}
            </section>
          )}

          {step >= 2 && (
            <section className="psec" aria-labelledby="cp-concept">
              <h3 className="psec-title" id="cp-concept"><PenLine aria-hidden />Concept{idea.concept_change_pct !== null && idea.concept_original && <span className="subtle">redactie wijzigde {idea.concept_change_pct}% van de tekst</span>}</h3>
              {!idea.concept_original && idea.concept_final && idea.text_check?.readable ? (
                <>
                  <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>Tekst gelezen uit <b>{idea.text_check.name}</b>. Upload je een nieuwe versie, lever hem dan opnieuw in of klik op "Tekst controleren".</p>
                  <details className="evidence-details"><summary>Gelezen tekst bekijken</summary><div className="note-box" style={{ marginTop: 8, maxHeight: 320, overflow: "auto", whiteSpace: "pre-wrap" }}>{idea.concept_final}</div></details>
                </>
              ) : !idea.concept_original ? (
                <>
                  <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>Schrijf je het artikel zelf? Upload het als PDF bij Bijlagen en lever het in; het dashboard leest de tekst dan zelf. Of plak hier een concept van Claude; het origineel blijft bewaard, zodat zichtbaar wordt wat de redactie aanpast.</p>
                  <textarea className="textarea" rows={8} value={concept} onChange={e => setConcept(e.target.value)} placeholder="Plak het volledige concept…" aria-label="Concept plakken" />
                  <button className="btn btn-primary btn-sm" style={{ marginTop: 8 }} disabled={busy || concept.trim().length < 200} onClick={() => act({ action: "concept", original: concept }, "Concept vastgelegd")}>Concept vastleggen</button>
                </>
              ) : (
                <>
                  <label className="field-label" htmlFor="cp-final">Bewerkte versie (de versie die gepubliceerd wordt)</label>
                  <textarea id="cp-final" className="textarea" rows={12} value={final} onChange={e => setFinal(e.target.value)} readOnly={step >= 5} />
                  <div className="inline-form-actions" style={{ justifyContent: "flex-start", marginTop: 8 }}>
                    {step < 5 && final !== idea.concept_final && <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act({ action: "concept", final }, "Bewerkte versie opgeslagen")}>Opslaan</button>}
                    <button className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard.writeText(idea.concept_final || "").then(() => toast("Tekst gekopieerd"))}><Copy aria-hidden />Kopiëren</button>
                  </div>
                  <details className="evidence-details"><summary>Oorspronkelijk concept bekijken</summary><div className="note-box" style={{ marginTop: 8, maxHeight: 260, overflow: "auto" }}>{idea.concept_original}</div></details>
                </>
              )}
            </section>
          )}

          {step >= 1 && step <= 4 && (
            <section className="psec" aria-labelledby="cp-outline">
              <h3 className="psec-title" id="cp-outline"><Sparkles aria-hidden />Opzet van Claude{idea.outline_at && <span className="subtle">{new Date(idea.outline_at).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>}</h3>
              {idea.outline ? (
                <>
                  <div className="note-box outline-box">{idea.outline}</div>
                  <div className="inline-form-actions" style={{ justifyContent: "flex-start", marginTop: 8 }}>
                    <button className="btn btn-secondary btn-sm" onClick={() => navigator.clipboard.writeText(idea.outline || "").then(() => toast("Opzet gekopieerd"), () => toast("Kopiëren lukte niet", "error"))}><Copy aria-hidden />Kopiëren</button>
                    <button className="btn btn-ghost btn-sm" onClick={askOutline}><Sparkles aria-hidden />Nieuwe opzet vragen</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>Laat Claude de basis van de pagina maken: titels, tussenkoppen met per sectie de raakpunten, interne links, veelgestelde vragen en wat er gecontroleerd moet worden. Claude haalt via de Gijs-koppeling zelf de aanleiding, zoekvragen, bronnen, jullie stijl en de lessen op. Jij werkt de tekst daarna uit en levert hem hier in als PDF.</p>
                  <button className="btn btn-primary btn-sm" style={{ marginTop: 8 }} onClick={askOutline}><Sparkles aria-hidden />Opzet maken in Claude</button>
                  <p className="field-hint">Werkt met de Claude-koppeling (connector "Gijs"). Nog niet gekoppeld? Zie Claude-koppeling in de zijbalk, of gebruik Briefing maken en plak die in Claude.</p>
                </>
              )}
            </section>
          )}

          <section className="psec" aria-labelledby="cp-note">
            <h3 className="psec-title" id="cp-note"><StickyNote aria-hidden />Notitie</h3>
            {editNote ? (
              <div className="inline-form">
                <textarea className="textarea" rows={4} value={noteText} onChange={e => setNoteText(e.target.value)} placeholder="Bijvoorbeeld: afgestemd met Thom, wacht op cijfers van de gemeente" maxLength={2000} autoFocus aria-label="Notitie" />
                <div className="inline-form-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => { setEditNote(false); setNoteText(idea.note || "") }}>Annuleren</button>
                  <button className="btn btn-primary btn-sm" disabled={busy} onClick={async () => { await act({ action: "note", note: noteText }, noteText.trim() ? "Notitie opgeslagen" : "Notitie verwijderd"); setEditNote(false) }}>Opslaan</button>
                </div>
              </div>
            ) : idea.note ? (
              <div className="note-box">
                <p>{idea.note}</p>
                <p className="subtle small">{idea.note_by ? ownerName(idea.note_by, users, me) : ""}{idea.note_at ? ` · ${new Date(idea.note_at).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""} · <button className="link-btn" onClick={() => { setNoteText(idea.note || ""); setEditNote(true) }}>Bewerken</button></p>
              </div>
            ) : (
              <button className="btn btn-secondary btn-sm" onClick={() => setEditNote(true)}><StickyNote aria-hidden />Notitie toevoegen</button>
            )}
          </section>

          <Attachments kind="content" refId={idea.id} onCount={setAttCount} />
          {["geaccepteerd", "briefing", "concept"].includes(idea.status) && (
            <div className={`submit-box${attCount ? " is-ready" : ""}`}>
              <div>
                <b>{attCount ? "Klaar om in te leveren?" : "Concept inleveren"}</b>
                <p className="subtle small">{attCount ? "Het dashboard leest de tekst uit de PDF en controleert hem. Daarna beoordeelt een collega hem; na publicatie staat hij in Live, wordt gemeten." : "Upload eerst het concept als PDF (of Word) bij Bijlagen. Daarna lever je het hier in ter beoordeling."}</p>
              </div>
              <div className="submit-actions">
                {attCount > 0 && <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act({ action: "textcheck" }, "Tekst gecontroleerd")}><ClipboardCheck aria-hidden />Tekst controleren</button>}
                <button className="btn btn-primary btn-sm" disabled={busy || !attCount} onClick={() => act({ action: "submit" }, "Ingeleverd ter beoordeling")}><Send aria-hidden />Inleveren</button>
              </div>
            </div>
          )}

          {idea.text_check && (
            <section className="psec" aria-labelledby="cp-textcheck">
              <h3 className="psec-title" id="cp-textcheck"><ClipboardCheck aria-hidden />Tekstcontrole<span className="subtle">{idea.text_check.name ? `${idea.text_check.name} · ` : ""}{new Date(idea.text_check.at).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></h3>
              {idea.text_check.error ? <p className="field-error">De tekst kon niet worden gelezen: {idea.text_check.error}</p> : (
                <>
                  {idea.text_check.stats && idea.text_check.readable && (
                    <table className="ptable kpi-table">
                      <thead><tr><th>Woorden</th><th>Zinslengte</th><th>Tussenkoppen</th><th>Jaartallen</th></tr></thead>
                      <tbody><tr>
                        <td className="kpi-val">{idea.text_check.stats.words}</td>
                        <td className="kpi-val">{String(idea.text_check.stats.avgSentence).replace(".", ",")} <span className="subtle small">woorden</span></td>
                        <td className="kpi-val">{idea.text_check.stats.headings}</td>
                        <td>{idea.text_check.stats.years.join(", ") || "—"}</td>
                      </tr></tbody>
                    </table>
                  )}
                  <table className="ptable textcheck-table">
                    <thead><tr><th>Controle</th><th>Uitkomst</th></tr></thead>
                    <tbody>{(idea.text_check.checks || []).map(c => (
                      <tr key={c.key}>
                        <th scope="row"><span className={`tc-dot ${c.ok === true ? "is-ok" : c.ok === false ? "is-bad" : "is-info"}`} aria-hidden />{c.label}</th>
                        <td>{c.detail}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                  <p className="field-hint">Vaste regels, geen AI. Na publicatie legt het dashboard deze kenmerken naast de resultaten in Google, zodat het leert welke teksten het best werken.</p>
                </>
              )}
            </section>
          )}

          {step >= 3 && (
            <section className="psec" aria-labelledby="cp-review">
              <h3 className="psec-title" id="cp-review"><ClipboardCheck aria-hidden />Controle</h3>
              <ul className="review-list">
                {REVIEW_ROLES.filter(r => needed.includes(r.key)).map(r => {
                  const v = idea.review?.[r.key]
                  return (
                    <li key={r.key} className={v?.ok ? "is-ok" : ""}>
                      <button className="check" disabled={busy || step >= 6} aria-pressed={!!v?.ok} onClick={() => act({ action: "review", role: r.key, ok: v?.ok ? null : true })}>{v?.ok && <Check aria-hidden />}</button>
                      <span><strong>{r.label}</strong>{v?.ok ? <small>{v.by} · {new Date(v.at).toLocaleDateString("nl-NL")}</small> : <small>{needed.includes(r.key) ? "verplicht" : ""}</small>}</span>
                    </li>
                  )
                })}
              </ul>
              <p className="field-hint">Eén vinkje volstaat: lees het concept, controleer de feiten en de toon van Gijs.{(idea.impact === "subsidie" || idea.impact === "regelgeving" || idea.impact === "kosten") ? " Let bij subsidies, regels en kosten extra op bedragen, voorwaarden en datums." : ""}</p>
            </section>
          )}

          {step >= 5 && (
            <section className="psec" aria-labelledby="cp-pub">
              <h3 className="psec-title" id="cp-pub"><Send aria-hidden />Publicatie</h3>
              {step === 5 ? (() => {
                const upd = pubType === "pagina" || (pubType === "overig" && onExisting)
                const suggest = [...new Set([idea.target_page, ...(idea.related_pages || []), ...[...(inventory || [])].sort((x, y) => Number(["provincie", "gemeente", "plaats"].includes(x.page_type)) - Number(["provincie", "gemeente", "plaats"].includes(y.page_type))).map(p => p.path)].filter(Boolean) as string[])]
                const pickType = (t: ContentType) => {
                  setPubType(t)
                  const page = t === "pagina" || (t === "overig" && onExisting)
                  if (page && !pubUrl && idea.target_page && !/^\/kennis\//.test(idea.target_page)) setPubUrl(`https://www.groeninjestraat.nl${idea.target_page}`)
                }
                const valid = !!pubUrl && (pubType !== "overig" || !!typeNote.trim()) && (upd || !withGoal || planValid(plan))
                return (
                <div className="inline-form">
                  <p className="field-label" id="cp-type-l">Wat heb je gemaakt?</p>
                  <div className="seg" role="radiogroup" aria-labelledby="cp-type-l" style={{ marginBottom: 6 }}>
                    {(["artikel", "pagina", "overig"] as ContentType[]).map(t => <button key={t} type="button" role="radio" aria-checked={pubType === t} className={pubType === t ? "is-active" : ""} onClick={() => pickType(t)}>{CONTENT_TYPES[t].label}</button>)}
                  </div>
                  <p className="field-hint" style={{ marginTop: 0 }}>{CONTENT_TYPES[pubType].hint}.{contentTypeOf(idea) !== pubType && pubType !== "overig" ? ` Het advies was ${isPageUpdate(idea) ? "een bestaande pagina bijwerken" : "een nieuw artikel"}; dat blijft zichtbaar.` : ""}</p>
                  {pubType === "overig" && (
                    <div className="modal-row" style={{ marginTop: 8 }}>
                      <div><label className="field-label" htmlFor="cp-tnote">Wat is het?</label><input id="cp-tnote" className="input" style={{ width: "100%" }} value={typeNote} maxLength={120} list="cp-other" onChange={e => setTypeNote(e.target.value)} placeholder="Bijv. FAQ-blok, landingspagina, rekenhulp" />
                        <datalist id="cp-other">{OTHER_SUGGESTIONS.map(o => <option key={o} value={o} />)}</datalist></div>
                      <div><p className="field-label">Waar staat het?</p>
                        <div className="seg" role="radiogroup" aria-label="Waar staat het?">
                          <button type="button" role="radio" aria-checked={!onExisting} className={!onExisting ? "is-active" : ""} onClick={() => setOnExisting(false)}>Nieuwe URL</button>
                          <button type="button" role="radio" aria-checked={onExisting} className={onExisting ? "is-active" : ""} onClick={() => setOnExisting(true)}>Bestaande pagina</button>
                        </div></div>
                    </div>
                  )}
                  <p style={{ fontSize: "var(--fs-sm)", marginTop: 10 }}>{upd
                    ? "Het dashboard past de site nooit zelf aan. Leg vast welke pagina je hebt aangepast en op welke dag de nieuwe versie live ging; daarna wordt dezelfde pagina vóór en na vergeleken (na 7, 14 en 28 dagen)."
                    : "Het dashboard publiceert nooit zelf. Plaats het op de site en leg hier vast waar en wanneer; daarna start de meting na 7, 14 en 28 dagen (56 bij het doel SEO-groei of zichtbaarheid)."}</p>
                  <div className="modal-row">
                    <div><label className="field-label" htmlFor="cp-url">{upd ? "Bestaande pagina die je hebt aangepast" : "URL op groeninjestraat.nl"}</label><input id="cp-url" className="input" style={{ width: "100%" }} value={pubUrl} onChange={e => setPubUrl(e.target.value)} onBlur={e => { const v = e.target.value.trim(); if (v.startsWith("/")) setPubUrl(`https://www.groeninjestraat.nl${v}`) }} list={upd ? "cp-pages" : undefined} placeholder={upd ? "Begin te typen, bijv. /maatregelen/thuisbatterij" : "https://www.groeninjestraat.nl/kennis/…"} />
                      {upd && <datalist id="cp-pages">{suggest.slice(0, 200).map(p => <option key={p} value={`https://www.groeninjestraat.nl${p}`} />)}</datalist>}
                    </div>
                    <div><label className="field-label" htmlFor="cp-date">{upd ? "Datum dat de nieuwe versie live ging" : "Publicatiedatum"}</label><input id="cp-date" type="date" className="input" style={{ width: "100%" }} value={pubDate} max={new Date().toISOString().slice(0, 10)} onChange={e => setPubDate(e.target.value)} /></div>
                  </div>
                  {upd && (
                    <div style={{ marginTop: 10 }}>
                      <label className="field-label" htmlFor="cp-unote">Wat heb je aangepast? <span className="subtle">(optioneel)</span></label>
                      <textarea id="cp-unote" className="input" rows={2} style={{ width: "100%" }} value={updateNote} maxLength={600} onChange={e => setUpdateNote(e.target.value)} placeholder="Bijv. alinea over vocht in de kruipruimte toegevoegd, FAQ-vraag over subsidie aangepast" />
                    </div>
                  )}
                  {!upd && (
                    <div className="plan-optional">
                      <label className="plan-check"><input type="checkbox" checked={withGoal} onChange={e => setWithGoal(e.target.checked)} /><span>Ik weet al wat dit artikel moet opleveren <span className="subtle">(optioneel)</span></span></label>
                      {withGoal ? <PlanFields idea={idea} all={all} plan={plan} setPlan={setPlan} />
                        : <p className="field-hint" style={{ margin: "4px 0 0" }}>Niet nodig. Het artikel wordt gevolgd: na 7, 14 en 28 dagen zie je de cijfers, het verschil met de vorige meting, de vergelijking met jullie andere artikelen en na de eindmeting een conclusie. Een doel kun je later altijd nog toevoegen.</p>}
                    </div>
                  )}
                  <div className="inline-form-actions"><button className="btn btn-primary btn-sm" disabled={busy || !valid} onClick={() => act({ action: "publish", url: pubUrl, date: pubDate, type: pubType, type_note: typeNote, on_existing: onExisting, note: updateNote, ...(upd || !withGoal ? {} : { plan: planBody(idea, all, plan) }) }, upd ? "Vastgelegd als aangepaste pagina; voor/na-meting gestart" : "Vastgelegd als gepubliceerd; meting gestart")}>{upd ? "Vastleggen als aangepast" : "Vastleggen als gepubliceerd"}</button></div>
                </div>
                )
              })() : (
                <>
                  <div className="meta-line" style={{ marginBottom: 6, gap: 8, flexWrap: "wrap" }}>
                    <Badge tone={contentTypeOf(idea) === "artikel" ? "info" : contentTypeOf(idea) === "pagina" ? "success" : "neutral"}>{contentTypeLabel(idea)}</Badge>
                    {!typeEdit && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setPubType(contentTypeOf(idea)); setTypeNote(idea.content_type_note || ""); setTypeEdit(true) }}><Pencil aria-hidden />Soort wijzigen</button>}
                  </div>
                  {typeEdit && (
                    <div className="inline-form" style={{ marginBottom: 10 }}>
                      <div className="seg" role="radiogroup" aria-label="Soort content">
                        {typesForMeasure(isPageUpdate(idea)).map(t => <button key={t} type="button" role="radio" aria-checked={pubType === t} className={pubType === t ? "is-active" : ""} onClick={() => setPubType(t)}>{CONTENT_TYPES[t].label}</button>)}
                      </div>
                      {pubType === "overig" && <input className="input" aria-label="Wat is het?" style={{ width: "100%", marginTop: 8 }} value={typeNote} maxLength={120} list="cp-other2" onChange={e => setTypeNote(e.target.value)} placeholder="Wat is het? Bijv. FAQ-blok, landingspagina" />}
                      <datalist id="cp-other2">{OTHER_SUGGESTIONS.map(o => <option key={o} value={o} />)}</datalist>
                      <p className="field-hint">{isPageUpdate(idea) ? "Deze kans wordt vóór en na gemeten als aangepaste pagina; daarom kun je hier alleen kiezen tussen Aangepaste pagina en Overig." : "Deze kans wordt gemeten als nieuwe content; daarom kun je hier alleen kiezen tussen Artikel en Overig."}</p>
                      <div className="inline-form-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setTypeEdit(false)}>Annuleren</button><button type="button" className="btn btn-primary btn-sm" disabled={busy || (pubType === "overig" && !typeNote.trim())} onClick={async () => { if (await act({ action: "type", type: pubType, type_note: typeNote }, "Soort content opgeslagen")) setTypeEdit(false) }}>Opslaan</button></div>
                    </div>
                  )}
                  {idea.execution && <p className="field-hint" style={{ marginBottom: 6 }}>{idea.execution.kind === "aanvulling" ? `Uitgevoerd als aanpassing van een bestaande pagina${idea.execution.advice_before !== "bijwerken" ? ` in plaats van ${idea.execution.advice_before === "nieuw" ? "een nieuw artikel" : `het advies "${idea.execution.advice_before}"`}` : ""}` : "Uitgevoerd als nieuwe content in plaats van het advies om een bestaande pagina bij te werken"}{idea.execution.note ? `: ${idea.execution.note}` : "."}</p>}
                  <p style={{ fontSize: "var(--fs-sm)" }}>{isPageUpdate(idea) ? "Bijgewerkt" : "Gepubliceerd"} op {dateNl(idea.published_at)}: <a href={idea.published_url!} target="_blank" rel="noopener noreferrer">{idea.published_url!.replace(/^https?:\/\/(www\.)?groeninjestraat\.nl/, "")}</a></p>
                  <ArticleResults idea={idea} all={all} onPlan={isPageUpdate(idea) ? undefined : (p: PlanDraft) => act({ action: "plan", plan: planBody(idea, all, p) }, p.threshold === null ? "Doel vastgelegd (zonder succesgrens)" : "Doel en succesgrens vastgelegd")} busy={busy} />
                  <p className="field-hint">{isPageUpdate(idea) ? "Meetmomenten: 7 dagen (signalering, op dag 7 zelf met voorlopige cijfers), 14 dagen (eerste beoordeling) en 28 dagen (eindoordeel), telkens dezelfde pagina vóór en na de aanpassing. Search Console loopt ongeveer 3 dagen achter: de meting van 14 en 28 dagen volgt zodra die dagen compleet binnen zijn. Bij te weinig data volgt nog een meting na 56 dagen." : "Meetmomenten na publicatie: 7 dagen (signalering: staat het in Google, eerste bezoekers; precies een week na publicatie, met voorlopige cijfers), 14 dagen (eerste beoordeling met advies) en 28 dagen (eindoordeel voor bereik en aanvragen). Bij het doel SEO-groei of zichtbaarheid, of bij te weinig data na 28 dagen, volgt nog een meting na 56 dagen: een nieuw artikel heeft 6 à 8 weken nodig om zijn plek in Google te vinden."}</p>
                  <PageTimeline paths={[(idea.published_url || "").replace(/^https?:\/\/(www\.)?groeninjestraat\.nl/i, "").replace(/(.)\/$/, "$1")]} title="Deze pagina bij Google" />
                  <PageBehavior path={(idea.published_url || "").replace(/^https?:\/\/(www\.)?groeninjestraat\.nl/i, "").replace(/(.)\/$/, "$1").toLowerCase() || null} />
                </>
              )}
            </section>
          )}

          {idea.feedback.length > 0 && (
            <section className="psec" aria-labelledby="cp-fb">
              <h3 className="psec-title" id="cp-fb"><MessageSquareText aria-hidden />Feedback</h3>
              <ul className="fb-list">
                {idea.feedback.map((f, i) => <li key={i}><Badge tone="neutral">{f.tag}</Badge>{f.note && <span>{f.note}</span>}<small>{f.by} · {new Date(f.at).toLocaleDateString("nl-NL")}</small></li>)}
              </ul>
            </section>
          )}
        
    </>
  )
  const footEl = (
    <>
          {mode === "edit" && (
            <div className="inline-form">
              <label className="field-label" htmlFor="e-title">Titel</label>
              <input id="e-title" className="input" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
              <div className="modal-row">
                <div><label className="field-label" htmlFor="e-angle">Invalshoek</label>
                  <select id="e-angle" className="select" style={{ width: "100%" }} value={form.angle} onChange={e => setForm({ ...form, angle: e.target.value as Angle })}>{(Object.keys(ANGLE_META) as Angle[]).map(a => <option key={a} value={a}>{ANGLE_META[a].label}</option>)}</select></div>
                <div><label className="field-label" htmlFor="e-format">Contentvorm</label>
                  <select id="e-format" className="select" style={{ width: "100%" }} value={form.format} onChange={e => setForm({ ...form, format: e.target.value })}>{FORMATS.map(f => <option key={f}>{f}</option>)}</select></div>
                <div><label className="field-label" htmlFor="e-advice">Advies</label>
                  <select id="e-advice" className="select" style={{ width: "100%" }} value={form.advice} onChange={e => setForm({ ...form, advice: e.target.value as any })}>
                    <option value="nieuw">Nieuw maken</option><option value="bijwerken">Bestaande bijwerken</option><option value="samenvoegen">Samenvoegen</option><option value="niets">Niets doen</option>
                  </select></div>
                <div><label className="field-label" htmlFor="e-score">Score (leeg = berekend: {idea.score})</label>
                  <input id="e-score" className="input" style={{ width: "100%" }} inputMode="numeric" value={form.score} onChange={e => setForm({ ...form, score: e.target.value.replace(/\D/g, "").slice(0, 3) })} /></div>
              </div>
              <div className="inline-form-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => setMode(null)}>Annuleren</button>
                <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act({ action: "edit", fields: { title: form.title, angle: form.angle, format: form.format, advice: form.advice, score_override: form.score === "" ? null : Number(form.score), priority: form.score === "" ? idea.priority : Number(form.score) >= 65 ? "hoog" : Number(form.score) >= 45 ? "middel" : "laag" } }, "Voorstel aangepast")}>Opslaan</button>
              </div>
            </div>
          )}
          {(mode === "reject" || mode === "later" || mode === "feedback") && (
            <div className="inline-form">
              <label className="field-label" htmlFor="cp-reason" style={{ margin: 0 }}>{mode === "reject" ? "Waarom wijs je dit af? Schrijf het in je eigen woorden; het dashboard leert van je tekst." : mode === "later" ? "Waarom later? (optioneel)" : "Feedback op dit voorstel of concept"}</label>
              {mode === "reject" && (
                <div className="dup-quick">
                  <button type="button" className={`chip chip-sm${/^Staat al op de site:/.test(note) ? " is-active" : ""}`} onClick={() => setNote(dupNote(note))}><Copy aria-hidden />Staat al op de site</button>
                  <span className="field-hint">{dupGuess ? <>Vult <b>{dupGuess}</b> in; pas het pad aan als het om een andere pagina gaat.</> : <>Vul daarna het pad van de pagina in, bijvoorbeeld /kennis/….</>} Hetzelfde nieuws wordt dan niet opnieuw voorgesteld.</span>
                </div>
              )}
              {mode === "reject" && (
                <div className="reason-pick" role="group" aria-label="Oorzaak">
                  <span className="field-hint" style={{ margin: 0 }}>Oorzaak (hier leert het dashboard van):</span>
                  {CONCEPT_REASONS.map(c => { const t = reasonTag(c), on = tags.includes(t); return (
                    <button type="button" key={c} className={`chip chip-sm${on ? " is-active" : ""}`} aria-pressed={on} onClick={() => setTags(on ? tags.filter(x => x !== t) : [...tags, t])}>{REASONS[c].label}</button>
                  ) })}
                </div>
              )}
              <textarea id="cp-reason" className="textarea" rows={mode === "reject" ? 5 : 3} value={note} onChange={e => setNote(e.target.value)}
                placeholder={mode === "reject" ? "Bijvoorbeeld: gaat over een rechtszaak tegen ondernemers, niet over een keuze die huiseigenaren maken. Er is ook geen echte zoekvraag naar." : "Toelichting"} />
              {mode === "reject" && notePreview && (notePreview.reasons.length > 0 || notePreview.topics.length > 0) && (
                <div className="note-preview" aria-live="polite">
                  <span className="subtle small">Het dashboard herkent hierin:</span>
                  {notePreview.reasons.map(r => <span key={r.code} className={`badge tone-${r.applies ? "info" : "neutral"}`}>{r.label}</span>)}
                  {notePreview.topics.map(t => <span key={t} className="badge tone-warning">Onderwerp “{t}”</span>)}
                </div>
              )}
              {mode === "reject" && note.trim().length > 15 && notePreview && !notePreview.reasons.length && !notePreview.topics.length && (
                <p className="field-hint">Het dashboard herkent hier (nog) geen vaste oorzaak in. Kies hierboven de oorzaak, dan leert het er wel van. Eén afwijzing is een voorstel; pas bij twee vergelijkbare afwijzingen met dezelfde oorzaak (of na bevestiging bij Wat hebben we geleerd?) verandert de score. Terug te draaien en gelogd.</p>
              )}
              <p className="field-hint" style={{ marginTop: 6 }}>{mode === "reject" ? "Overige kenmerken (optioneel):" : "Of kies een snelle reden (optioneel):"}</p>
              <Tags value={tags} onChange={setTags} />
              <div className="inline-form-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => setMode(null)}>Annuleren</button>
                <button className={`btn btn-sm ${mode === "reject" ? "btn-danger" : "btn-primary"}`} disabled={busy || (mode !== "later" && !tags.length && !note.trim())}
                  onClick={() => mode === "feedback" ? act({ action: "feedback", tags, note }, "Feedback opgeslagen") : act({ action: "status", status: mode === "reject" ? "afgewezen" : "later", tags, note }, mode === "reject" ? "Afgewezen" : "Op later gezet")}>
                  {mode === "reject" ? "Afwijzen" : mode === "later" ? "Op later zetten" : "Opslaan"}
                </button>
              </div>
            </div>
          )}
          {!mode && (
            <div className="panel-actions">
              {(idea.status === "nieuw" || idea.status === "later" || idea.status === "verlopen") && (
                <>
                  <button className="btn btn-primary" disabled={busy || issues.length > 0} title={issues.length ? "Geblokkeerd: de onderbouwing klopt niet" : undefined} onClick={() => act({ action: "status", status: "geaccepteerd" }, "Geaccepteerd. Maak nu de briefing.")}><Check aria-hidden />Accepteren</button>
                  <button className="btn btn-secondary" onClick={() => setMode("edit")}><Gauge aria-hidden />Aanpassen</button>
                  <span className="grow" />
                  {idea.status !== "later" && <button className="btn btn-ghost btn-sm" onClick={() => setMode("later")}>Later</button>}
                  <button className="btn btn-danger btn-sm" onClick={() => setMode("reject")}>Afwijzen</button>
                </>
              )}
              {idea.status === "afgewezen" && <button className="btn btn-secondary" disabled={busy} onClick={() => act({ action: "status", status: "nieuw" }, "Teruggezet naar te beoordelen")}>Opnieuw beoordelen</button>}
              {step >= 1 && step <= 4 && (
                <>
                  {step >= 3 && <button className="btn btn-primary" disabled={busy || needed.some(r => !idea.review?.[r]?.ok)} title={needed.some(r => !idea.review?.[r]?.ok) ? "Eerst alle verplichte controles afvinken" : undefined}
                    onClick={() => act({ action: "status", status: "goedgekeurd" }, "Goedgekeurd. Publiceren doet een medewerker.")}><Check aria-hidden />Goedkeuren</button>}
                  {step <= 2 && <button className="btn btn-secondary" onClick={() => setMode("edit")}><Gauge aria-hidden />Aanpassen</button>}
                  <button className="btn btn-ghost btn-sm" onClick={() => setMode("feedback")}><MessageSquareText aria-hidden />Feedback</button>
                  <span className="grow" />
                  <button className="btn btn-danger btn-sm" onClick={() => setMode("reject")}>Stoppen</button>
                </>
              )}
              {step >= 5 && <button className="btn btn-ghost btn-sm" onClick={() => setMode("feedback")}><MessageSquareText aria-hidden />Feedback</button>}
            </div>
          )}
          {!mode && idea.origin === "handmatig" && idea.status !== "gepubliceerd" && (confirmDelete ? (
            <div className="inline-form inline-form-danger">
              <p className="field-label">Deze kans definitief verwijderen?</p>
              <p className="field-hint">De kans en eventuele bijlagen verdwijnen. Dit kun je niet ongedaan maken. Is hij alleen niet nodig? Wijs hem dan liever af, dan leert het systeem ervan.</p>
              <div className="inline-form-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>Annuleren</button>
                <button className="btn btn-danger-solid btn-sm" disabled={busy} onClick={async () => {
                  setBusy(true)
                  try {
                    const r = await fetch(`/api/content/${idea.id}`, { method: "DELETE" }); const j = await r.json().catch(() => ({}))
                    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`)
                    toast("Kans verwijderd"); onDeleted?.(idea.id); onClose()
                  } catch (e: any) { toast(`Verwijderen mislukt: ${e.message}`, "error") } finally { setBusy(false) }
                }}><Trash2 aria-hidden />Verwijderen</button>
              </div>
            </div>
          ) : (
            <div className="panel-links"><button className="link-btn link-danger" onClick={() => setConfirmDelete(true)}><Trash2 aria-hidden />Kans verwijderen</button></div>
          ))}
        
    </>
  )

  if (isPage) {
    const overdue = !!idea.due_date && idea.due_date < new Date().toISOString().slice(0, 10) && step >= 1 && step <= 3
    return (
      <div className="cpage">
        <button className="link-btn cpage-back" onClick={onClose}><ArrowLeft aria-hidden />{backLabel}</button>
        <div className="cpage-head">{headEl}</div>
        <div className="cpage-grid">
          <div className="cpage-main">{bodyEl}</div>
          <aside className="cpage-side" aria-label="Inleverpunt">
            <div className="cpage-card">
              <p className="eyebrow">Inleverpunt</p>
              <table className="ptable ptable-kv">
                <tbody>
                  <tr><th scope="row">Status</th><td>{STATUS_META[idea.status].label}</td></tr>
                  <tr><th scope="row">Volgende stap</th><td>{CONTENT_STEP[idea.status] || "—"}</td></tr>
                  <tr><th scope="row">Deadline</th><td>
                    <input type="date" className={`input input-sm${overdue ? " is-overdue" : ""}`} aria-label="Deadline" value={idea.due_date || ""} onChange={e => act({ action: "due", date: e.target.value || null }, e.target.value ? "Deadline ingesteld" : "Deadline verwijderd")} />
                    {overdue && <span className="txt-down small" style={{ display: "block", marginTop: 4 }}>Verlopen</span>}
                  </td></tr>
                  <tr><th scope="row">Ingeleverd</th><td>{attCount ? `${attCount} ${attCount === 1 ? "bestand" : "versies"}` : "Nog niets"}</td></tr>
                </tbody>
              </table>
            </div>
            <div className="cpage-card cpage-actions">{footEl}</div>
          </aside>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="panel-overlay" onClick={onClose} aria-hidden />
      <aside className="panel" role="dialog" aria-modal="true" aria-labelledby="cp-title">
        {headEl}
        <div className="panel-body">{bodyEl}</div>
        <div className="panel-foot">{footEl}</div>
      </aside>
    </>
  )
}

// Resultaten per artikel: bekeken, tijd op de pagina, aanvragen (GA4) en Google (Search Console)
const dur = (sec: number | null | undefined) => sec === null || sec === undefined ? "—" : sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)} min ${String(sec % 60).padStart(2, "0")} s`
export function ArticleResults({ idea, all, onPlan, busy }: { idea: ContentIdea; all: ContentIdea[]; onPlan?: (p: PlanDraft) => void; busy?: boolean }) {
  // Bijgewerkte bestaande pagina: voor/na-experiment, geen artikeloordeel
  if (isPageUpdate(idea)) return <UpdateResults idea={idea} />
  return <NewArticleResults idea={idea} all={all} onPlan={onPlan} busy={busy} />
}

// ── Doel en succesgrens ─────────────────────────────────────────────────────
// Succesgrens optioneel: null = alleen volgen (standaard zolang er weinig verkeer is)
export interface PlanDraft { goal: ContentGoal; threshold: number | null; prediction: string }
function draftPlan(idea: ContentIdea, all: ContentIdea[]): PlanDraft {
  const goal = idea.success_plan?.goal || suggestGoal(idea)
  return { goal, threshold: idea.success_plan ? idea.success_plan.threshold ?? null : null, prediction: idea.success_plan?.prediction != null ? String(idea.success_plan.prediction) : "" }
}
const planBody = (idea: ContentIdea, all: ContentIdea[], p: PlanDraft) => ({ goal: p.goal, threshold: p.threshold, prediction: p.prediction === "" ? null : Number(p.prediction), comparables: comparablesFor(idea, all).map(c => c.id) })
const planValid = (p: PlanDraft) => p.threshold === null || p.threshold > 0
function PlanFields({ idea, all, plan, setPlan }: { idea: ContentIdea; all: ContentIdea[]; plan: PlanDraft; setPlan: (p: PlanDraft) => void }) {
  const g = CONTENT_GOALS[plan.goal]
  const sug = suggestThreshold(plan.goal, comparablesFor(idea, all))
  const withLimit = plan.threshold !== null
  return (
    <div className="plan-fields" role="group" aria-labelledby="pl-title">
      <p className="plan-title" id="pl-title">Doel van dit artikel</p>
      <div className="modal-row modal-row-3">
        <div><label className="field-label" htmlFor="pl-goal">Primair doel</label>
          <select id="pl-goal" className="select" value={plan.goal} onChange={e => { const goal = e.target.value as ContentGoal; setPlan({ ...plan, goal, threshold: plan.threshold === null ? null : suggestThreshold(goal, comparablesFor(idea, all)).threshold }) }}>
            {(Object.keys(CONTENT_GOALS) as ContentGoal[]).map(k => <option key={k} value={k}>{CONTENT_GOALS[k].label}</option>)}
          </select></div>
        <div>
          <label className="plan-check"><input type="checkbox" checked={withLimit} onChange={e => setPlan({ ...plan, threshold: e.target.checked ? sug.threshold : null })} /><span>Succesgrens <span className="subtle">(optioneel)</span></span></label>
          {withLimit
            ? <><label className="sr-only" htmlFor="pl-thr">Geslaagd bij minstens</label><input id="pl-thr" type="number" min={1} className="input" value={plan.threshold || ""} onChange={e => setPlan({ ...plan, threshold: e.target.value === "" ? 0 : Number(e.target.value) })} aria-describedby="pl-hint" /></>
            : <p className="subtle small" style={{ margin: "6px 0 0" }}>Nog geen grens: het artikel wordt gevolgd.</p>}
        </div>
        <div><label className="field-label" htmlFor="pl-pred">Verwachting <span className="subtle">(optioneel)</span></label><input id="pl-pred" type="number" min={0} className="input" value={plan.prediction} onChange={e => setPlan({ ...plan, prediction: e.target.value })} /></div>
      </div>
      <p className="field-hint" id="pl-hint">{g.text} Meetwaarde: {g.metric.toLowerCase()} na {g.window.slice(1)} dagen.{withLimit ? ` Geslaagd bij minstens het ingevulde aantal; voorstel: ${sug.threshold} (${sug.basis}).` : " Zonder grens zie je de cijfers en de vergelijking met andere artikelen, maar geen geslaagd of niet geslaagd. Een grens kun je later altijd nog vastleggen."}</p>
    </div>
  )
}

// Wat staat er in een cel: een waarde, of waarom er (nog) geen is
function Cell({ state, children, due }: { state: CellState; children?: React.ReactNode; due?: string | null }) {
  if (state === "ok") return <>{children}</>
  if (state === "nul") return <span title="Gemeten: nul">0</span>
  // Nog niet gemeten: de datum staat al in de kolomkop, dus per cel alleen een rustig streepje.
  if (state === "nog-niet" && due) return <span className="subtle cell-state" data-state={state} title={`Meting op ${dateNl(due)}`}><span aria-hidden>–</span><span className="sr-only">meting op {dateNl(due)}</span></span>
  return <span className="subtle cell-state" data-state={state}>{CELL_TEXT[state]}</span>
}

// Conclusie na de eindmeting: oordeel, de cijfers samengevat, wat het betekent en de volgende stap
export function ConclusionBox({ c }: { c: Conclusion }) {
  return (
    <section className={`conclusion-box is-${c.tone || "neutral"}`} aria-label={`Conclusie na de eindmeting (dag ${c.day})`}>
      <p className="conclusion-title">Conclusie na de eindmeting <span className="subtle">· dag {c.day}</span></p>
      <p className="conclusion-verdict">{c.verdict}{c.certainty && <span className="subtle"> · {CERTAINTY_LABEL[c.certainty]}</span>}</p>
      {c.facts.length > 0 && <ul>{c.facts.map((f, i) => <li key={i}>{f}</li>)}</ul>}
      <p><b>Wat betekent dit?</b> {c.meaning}</p>
      <p><b>Volgende stap:</b> {c.next}</p>
    </section>
  )
}

// Verschil met de vorige meting, onder de waarde ("+1 t.o.v. dag 7"). Groen = beter, rood = slechter, ±0 grijs.
function StepDiff({ cur, prev, prevDay, kind = "count" }: { cur: number | null | undefined; prev: number | null | undefined; prevDay: number | null; kind?: DeltaKind }) {
  const x = prevDay ? stepDelta(cur, prev, kind) : null
  if (!x) return null
  return <span className={`step-diff ${x.better === null ? "delta-flat" : x.better ? "delta-up" : "delta-down"}`} title={`Verschil met de meting na ${prevDay} dagen`}>{x.text}<span className="step-diff-vs"> t.o.v. dag {prevDay}</span></span>
}

// In een smal vlak: kies één meetmoment in plaats van zijwaarts te scrollen (de tabel past dan altijd)
function MomentPicker<K extends string>({ options, value, onChange }: { options: { key: K; label: string; measured: boolean }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="seg seg-sm moment-picker" role="group" aria-label="Meetmoment">
      {options.map(o => <button key={o.key} type="button" aria-pressed={o.key === value} className={o.key === value ? "is-active" : ""} onClick={() => onChange(o.key)}>{o.label}{!o.measured && <span className="sr-only"> (nog niet gemeten)</span>}</button>)}
    </div>
  )
}

// Conclusie bij een bijgewerkte pagina: de uitkomst volgens de gedeelde regels (lib/effects.ts)
function updateConclusion(j: UpdateJudgement): Conclusion {
  const r = RESULT[j.result!.key]
  const learn = updateEvidence(j) === "telt mee" ? "Deze uitkomst telt mee in de lessen." : "Deze uitkomst telt niet mee in de lessen."
  return { day: j.at!, verdict: r.label, facts: [], meaning: `${r.meaning} ${learn}`, next: r.next, tone: r.tone, certainty: j.result!.key === "geen-data" ? undefined : j.result!.certainty }
}

// Resultaat van een bijgewerkte pagina: dezelfde pagina vóór en na, gecorrigeerd voor de hele site
export function UpdateResults({ idea }: { idea: ContentIdea }) {
  const m = idea.evals?.update || null
  const changedAt = idea.published_at || null
  const j = m ? judgeUpdate(m) : null
  const next = changedAt ? nextMilestone(m || { points: {} }, changedAt) : null
  // 56 dagen alleen als de meting verlengd is (te weinig data na 28 dagen)
  const cols = UPDATE_MILESTONES.filter(d => d !== 56 || !!m?.points.d56 || (!!m && updateNeeds56(m))).map(d => ({ d, p: m?.points[`d${d}`] }))
  const b = m?.baseline || null
  const cmp = (p: UpdatePoint) => (b ? compare(b, p) : null)
  const today = new Date().toISOString().slice(0, 10)
  const dueOf = (d: number) => { if (!changedAt) return null; const x = new Date(`${changedAt.slice(0, 10)}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + d + 3); return x.toISOString().slice(0, 10) }
  // Met get: ook het verschil met de vorige meting onder de waarde
  const prevPoint = (d: number) => { const i = cols.findIndex(c => c.d === d); for (let j = i - 1; j >= 0; j--) if (cols[j].p) return cols[j]; return null }
  const cellFor = (d: number) => (p: UpdatePoint | undefined, f: (p: UpdatePoint) => React.ReactNode, get?: (p: UpdatePoint) => number | null | undefined, kind: DeltaKind = "count") => {
    const due = dueOf(d)
    const pp = p && get ? prevPoint(d) : null
    return <td className="num">{p ? f(p) : <Cell state={due && due > today ? "nog-niet" : "niet-binnen"} due={due} />}{p && pp && get && <StepDiff cur={get(p)} prev={get(pp.p!)} prevDay={pp.d} kind={kind} />}</td>
  }
  // Alleen definitieve aanvragen (lead_created als key event); contactformulieren tellen niet
  const leads = (g: any) => (g && g.measurement === "ok" ? g.requests || 0 : null)
  const T = (t: Trend | null, node: React.ReactNode) => <TrendValue t={t} vs="ervóór">{node}</TrendValue>
  // Smal vlak: één meetmoment tegelijk (standaard het laatst gemeten)
  const { ref: wrap, narrow } = useNarrow<HTMLDivElement>(620)
  const lastCol = [...cols].reverse().find(c => c.p)?.d ?? cols[0]?.d
  const [focusCol, setFocusCol] = useState<number | undefined>(undefined)
  const vc = narrow ? cols.filter(c => c.d === (focusCol ?? lastCol)) : cols
  const label = !m?.baseline ? "Nulmeting volgt" : j?.result ? updateLabel(j) : "Meting loopt"
  const tone = j?.result ? RESULT[j.result.key].tone : "neutral"
  const x = m && j ? explainUpdate(m, j, next) : null
  return (
    <>
      <div className={`verdict-box tone-${tone}`}>
        <p className="verdict-label">Werkte de aanpassing? <b>{label}</b>{j?.result && j.result.key !== "geen-data" ? <span className="subtle"> · {CERTAINTY_LABEL[j.result.certainty]}</span> : null}{j?.at ? <span className="subtle"> · na {j.at} dagen{j.final ? "" : m && updateNeeds56(m) ? " (te weinig gegevens: we meten door tot 56 dagen)" : " (eindoordeel na 28 dagen)"}</span> : null}</p>
        {j?.result ? <p>{RESULT[j.result.key].meaning}{j.final ? "" : " Laat de pagina liever ongemoeid tot het eindoordeel."}</p>
          : <p>{next && changedAt ? `Eerste meting op ${dateNl(next.date)} (${next.days} dagen na de aanpassing). ` : ""}We vergelijken dezelfde pagina vóór en na de aanpassing.</p>}
      </div>
      {x && <WhyOutcome x={x} />}
      <div ref={wrap}>
      {b && narrow && cols.length > 1 && <MomentPicker options={vc.map(c => ({ key: String(c.d), label: `Na ${c.d} d`, measured: !!c.p }))} value={String(focusCol ?? lastCol)} onChange={k => setFocusCol(Number(k))} />}
      {b && (
        <table className="ptable results-table">
          <thead><tr><th>Per 28 dagen</th><th className="num">Ervóór</th>{vc.map(c => <PointHead key={c.d} days={c.d} window={c.p?.window} due={c.p ? null : dueOf(c.d)} />)}</tr></thead>
          <tbody>
            <tr className="rt-group"><th colSpan={5}>In Google, op de zoekwoorden van deze aanpassing</th></tr>
            <tr><th scope="row">Gem. positie</th><td className="num">{b.queries.position ? pos(b.queries.position) : "—"}</td>{vc.map(c => <Fragment key={c.d}>{cellFor(c.d)(c.p, p => { const c = cmp(p)!, ok = c.qImpBefore >= POSITION_MIN && p.queries.impressions >= POSITION_MIN; return T(ok ? trend(c.qPosBefore, c.qPosAfter, "positie") : null, <b title={ok ? undefined : "Te weinig vertoningen om de positie mee te laten tellen"}>{p.queries.position ? pos(p.queries.position) : "—"}</b>) }, p => p.queries.position || null, "position")}</Fragment>)}</tr>
            <tr><th scope="row">Vertoningen</th><td className="num">{num(b.queries.impressions)}</td>{vc.map(c => <Fragment key={c.d}>{cellFor(c.d)(c.p, p => T(trend(b.queries.impressions, cmp(p)!.qImpAfter), num(cmp(p)!.qImpAfter)), p => cmp(p)!.qImpAfter)}</Fragment>)}</tr>
            <tr className="rt-group"><th colSpan={5}>In Google, de hele pagina</th></tr>
            <tr><th scope="row">Klikken</th><td className="num">{num(b.page.clicks)}</td>{vc.map(c => <Fragment key={c.d}>{cellFor(c.d)(c.p, p => T(trend(b.page.clicks, cmp(p)!.clicksAfter), <b>{num(cmp(p)!.clicksAfter, 1)}</b>), p => cmp(p)!.clicksAfter, "dec1")}</Fragment>)}</tr>
            <tr><th scope="row">Vertoningen</th><td className="num">{num(b.page.impressions)}</td>{vc.map(c => <Fragment key={c.d}>{cellFor(c.d)(c.p, p => T(trend(b.page.impressions, cmp(p)!.impAfter), num(cmp(p)!.impAfter)), p => cmp(p)!.impAfter)}</Fragment>)}</tr>
            {cols.some(c => c.p?.detail?.same?.n) && <tr><th scope="row">Positie op dezelfde zoekopdrachten</th><td className="num subtle">—</td>{vc.map(c => <Fragment key={c.d}>{cellFor(c.d)(c.p, p => { const x = p.detail?.same; return x?.n ? <span title={`${x.n} zoekopdrachten: ${x.better} beter, ${x.worse} slechter`}>{pos(x.before)} → {T(x.impBefore >= POSITION_MIN && x.impAfter >= POSITION_MIN ? trend(x.before, x.after, "positie") : null, <b>{pos(x.after)}</b>)}</span> : "—" })}</Fragment>)}</tr>}
            {cols.some(c => c.p?.detail?.control) && <tr><th scope="row">Niet-aangepaste pagina&apos;s</th><td className="num subtle">—</td>{vc.map(c => <Fragment key={c.d}>{cellFor(c.d)(c.p, p => { const x = p.detail?.control; return x ? <span title={`${x.pages} pagina's`}>{x.ratio >= 1 ? "+" : ""}{Math.round((x.ratio - 1) * 100)}%</span> : "—" })}</Fragment>)}</tr>}
            <tr><th scope="row">Groei van de hele site</th><td className="num subtle">—</td>{vc.map(c => <Fragment key={c.d}>{cellFor(c.d)(c.p, p => (p.growth ? `${p.growth >= 1 ? "+" : ""}${Math.round((p.growth - 1) * 100)}%` : "—"))}</Fragment>)}</tr>
            <tr className="rt-group"><th colSpan={5}>Bezoekers op de website (telt niet mee in de uitkomst, aanvragen wel)</th></tr>
            <tr><th scope="row">Bekeken</th><td className="num">{b.ga4 ? num(b.ga4.views) : "—"}</td>{vc.map(c => <Fragment key={c.d}>{cellFor(c.d)(c.p, p => (p.ga4 ? T(trend(b.ga4?.views, Math.round(p.ga4.views * 28 / p.window.days)), num(Math.round(p.ga4.views * 28 / p.window.days))) : "—"), p => (p.ga4 ? Math.round(p.ga4.views * 28 / p.window.days) : null))}</Fragment>)}</tr>
            <tr><th scope="row">Energiescanaanvragen via de pagina <span className="subtle">(echt aantal, niet omgerekend)</span></th><td className="num">{leads(b.ga4) ?? "—"}</td>{vc.map(c => <Fragment key={c.d}>{cellFor(c.d)(c.p, p => (leads(p.ga4) === null ? "—" : T(trend(leads(b.ga4), leads(p.ga4)), leads(p.ga4))), p => leads(p.ga4))}</Fragment>)}</tr>
          </tbody>
        </table>
      )}
      </div>
      {j?.final && j.result && <ConclusionBox c={updateConclusion(j)} />}
      <div className="mx-cols">
        <MeasuredFacts facts={[
          { label: "Pagina", text: m?.page || idea.target_page || "de pagina" },
          ...(m?.queries.length ? [{ label: "Zoekwoorden", text: `${m.queries.slice(0, 5).map(q => `“${q}”`).join(", ")}${m.queries.length > 5 ? ` en nog ${m.queries.length - 5}` : ""}` }] : []),
          { label: "Periode", text: "Ervóór is de 28 dagen vóór de aanpassing. Na 14 dagen telt de eerste 14 dagen, daarna steeds de laatste 28 dagen. Kortere perioden zijn omgerekend naar 28 dagen, zodat je ze eerlijk kunt vergelijken." },
          { label: "Vertoningen", text: "Hoe vaak de pagina in de zoekresultaten van Google stond." },
          { label: "Klikken", text: "Hoe vaak iemand vanuit Google op de pagina klikte." },
          { label: "Positie", text: "De plek in Google. Plek 1 is bovenaan en er staan er ongeveer 10 op een pagina. Een lager getal is dus beter." },
          { label: "Bron", text: "Google Search Console (zoeken) en Google Analytics (bezoekers en aanvragen)." },
        ]} />
        {x && j?.result && <div className="mx-stack"><NextMeasure lines={x.next} /><CertaintyWhy certainty={j.result.certainty} parts={x.certainty} /></div>}
      </div>
    </>
  )
}

function NewArticleResults({ idea, all, onPlan, busy }: { idea: ContentIdea; all: ContentIdea[]; onPlan?: (p: PlanDraft) => void; busy?: boolean }) {
  const v = articleVerdict(idea, all)
  const pv = planVerdict(idea, all)
  const [draft, setDraft] = useState<PlanDraft>(() => draftPlan(idea, all))
  const [editing, setEditing] = useState(false)
  // 7, 14 en 28 dagen; 56 alleen bij een SEO-doel of te weinig data na 28 dagen
  const ev = idea.evals || {}
  const keys: ArticleKey[] = ["d7", "d14", "d28", ...(needs56(idea) || ev.d56 ? ["d56" as const] : [])]
  const { ref: wrap, narrow } = useNarrow<HTMLDivElement>(620)
  const lastKey = [...keys].reverse().find(k => ev[k]) || keys[0]
  const [focusKey, setFocusKey] = useState<ArticleKey | undefined>(undefined)
  const vk = narrow ? keys.filter(k => k === (focusKey ?? lastKey)) : keys
  const before = ev.d28?.ga4Before
  const showBefore = !!before && (idea.advice === "bijwerken" || before.views > 0)
  const g = (k: ArticleKey) => ev[k]?.ga4
  const due = (k: ArticleKey) => (idea.published_at ? dueDate(idea.published_at, k) : null)
  // Een cel met een waarde, of met de reden waarom er (nog) geen waarde is
  // Groen/rood: het doelcijfer op het oordeelsmoment t.o.v. de succesgrens, en na 28 dagen t.o.v. de 28 dagen ervóór
  const plan = idea.success_plan
  const goalKey: ArticleKey = planWindowOf(idea) === "d28" && thin(ev.d28) ? "d56" : planWindowOf(idea)
  const GOAL_METRIC: Record<ContentGoal, string> = { bereik: "views", autoriteit: "impressions", "seo-groei": "clicks", aanvragen: "requests" }
  const judge = (k: ArticleKey, metric: string, v: number, unit: TrendUnit = "aantal", beforeVal?: number | null): { t: Trend | null; vs: string } | null => {
    if (plan && plan.threshold !== null && plan.threshold !== undefined && k === goalKey && GOAL_METRIC[plan.goal] === metric && !(plan.goal === "aanvragen" && g(k)?.measurement !== "ok")) return { t: versusGoal(v, plan.threshold), vs: `de succesgrens (${plan.threshold})` }
    if (showBefore && k === "d28" && beforeVal !== undefined) return { t: trend(beforeVal, v, unit), vs: "de 28 dagen ervóór" }
    return null
  }
  // Vorige meting met een waarde voor deze regel (voor het verschil: "nog steeds 2" of "+1")
  const prevOf = (k: ArticleKey, get: (x: NonNullable<ContentIdea["evals"]["d7"]>) => number | null | undefined) => {
    const i = keys.indexOf(k)
    for (let j = i - 1; j >= 0; j--) { const x = ev[keys[j]]; const v = x ? get(x) : null; if (v !== null && v !== undefined) return { v, day: Number(keys[j].slice(1)) } }
    return null
  }
  const cell = (k: ArticleKey, field: "gsc" | "position" | "ga4" | "ga4-extra" | "requests", get: (x: NonNullable<ContentIdea["evals"]["d7"]>) => number | null | undefined, show: (v: number) => React.ReactNode = v => num(v), cmp?: (k: ArticleKey, v: number) => { t: Trend | null; vs: string } | null, kind: DeltaKind | null = "count") => {
    const x = ev[k], val = x ? get(x) : null
    const st = cellState(idea, k, field, val)
    const c = val !== null && val !== undefined && cmp ? cmp(k, val) : null
    const pr = kind && val !== null && val !== undefined && (st === "ok" || st === "nul") ? prevOf(k, get) : null
    return <td className="num"><Cell state={st} due={due(k)}>{val !== null && val !== undefined ? (c ? <TrendValue t={c.t} vs={c.vs}>{show(val)}</TrendValue> : show(val)) : null}</Cell>{pr && <StepDiff cur={val} prev={pr.v} prevDay={pr.day} kind={kind!} />}</td>
  }
  const anyMeasurementIssue = keys.some(k => g(k) && g(k)!.measurement !== "ok")
  // GA4 telt het scroll-event per keer; zonder grens kan dat boven 100% uitkomen (bijv. 2 scrolls bij 1 bezoek)
  const pctOf = (a: number | null | undefined, b: number) => (a === null || a === undefined || !b ? "—" : `${Math.min(100, Math.round((a / b) * 100))}%`)
  return (
    <>
      {pv ? (
        <div className={`verdict-box tone-${pv.tone}`} data-verdict="plan">
          <p className="verdict-label">{pv.label === "Gevolgd" ? "Hoe doet het artikel het?" : "Geslaagd volgens het doel?"} <b>{pv.label}</b></p>
          <ul>{pv.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
          {onPlan && !editing && <button className="link-btn" onClick={() => setEditing(true)}>{idea.success_plan?.threshold == null ? "Doel aanpassen of succesgrens vastleggen" : "Doel of grens aanpassen"}</button>}
        </div>
      ) : (
        <div className="verdict-box tone-neutral" data-verdict="geen-plan">
          <p className="verdict-label"><b>Gevolgd</b> <span className="subtle">· zonder doel, en dat is prima</span></p>
          <p>De cijfers staan hieronder, met het verschil per meting, de vergelijking met jullie andere artikelen en na de eindmeting een conclusie.</p>
          {onPlan && !editing && <button className="link-btn small" onClick={() => setEditing(true)}>Toch een doel toevoegen</button>}
        </div>
      )}
      {editing && onPlan && (
        <div className="inline-form">
          <PlanFields idea={idea} all={all} plan={draft} setPlan={setDraft} />
          <div className="inline-form-actions"><button className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>Annuleren</button><button className="btn btn-primary btn-sm" disabled={busy || !planValid(draft)} onClick={() => { onPlan(draft); setEditing(false) }}>Vastleggen</button></div>
        </div>
      )}
      <details className="evidence-details" open={!pv}>
        <summary>Overige signalen: {v.label.toLowerCase()}{v.window ? ` (${v.window})` : ""}</summary>
        <ul className="verdict-more">{v.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
      </details>
      <div ref={wrap}>
      {narrow && <MomentPicker options={keys.map(k => ({ key: k, label: `Na ${k.slice(1)} d`, measured: !!ev[k] }))} value={focusKey ?? lastKey} onChange={setFocusKey} />}
      <table className="ptable results-table">
        <thead><tr><th>Meting</th>{showBefore && <th className="num">28 d ervóór</th>}{vk.map(k => <PointHead key={k} days={Number(k.slice(1))} window={ev[k]?.window} due={ev[k] ? null : due(k)} />)}</tr></thead>
        <tbody>
          <tr className="rt-group"><th colSpan={keys.length + (showBefore ? 2 : 1)}>Bezoekers (GA4)</th></tr>
          <tr><th scope="row">Bekeken</th>{showBefore && <td className="num">{num(before!.views)}</td>}{vk.map(k => <Fragment key={k}>{cell(k, "ga4", x => x.ga4?.views, v => <b>{num(v)}</b>, (k, v) => judge(k, "views", v, "aantal", before?.views))}</Fragment>)}</tr>
          <tr><th scope="row">Gem. tijd actief op de pagina</th>{showBefore && <td className="num">{dur(before!.engagementSec)}</td>}{vk.map(k => <Fragment key={k}>{cell(k, "ga4", x => x.ga4?.engagementSec, v => dur(v), (k, v) => judge(k, "engagementSec", v, "aantal", before?.engagementSec), "sec")}</Fragment>)}</tr>
          <tr><th scope="row">Binnengekomen via dit artikel</th>{showBefore && <td className="num">{num(before!.landingSessions)}</td>}{vk.map(k => <Fragment key={k}>{cell(k, "ga4", x => x.ga4?.landingSessions, undefined, (k, v) => judge(k, "landingSessions", v, "aantal", before?.landingSessions))}</Fragment>)}</tr>
          <tr><th scope="row">Leest tot onderaan</th>{showBefore && <td className="num">{pctOf(before!.scrolled, before!.views)}</td>}{vk.map(k => <Fragment key={k}>{cell(k, "ga4-extra", x => x.ga4?.scrolled, v => pctOf(v, ev[k]!.ga4!.views), undefined, null)}</Fragment>)}</tr>
          <tr><th scope="row">Klikt op de knop naar de energiescan</th>{showBefore && <td className="num">{before!.ctaClicks ?? "—"}</td>}{vk.map(k => <Fragment key={k}>{cell(k, "ga4-extra", x => x.ga4?.ctaClicks, undefined, (k, v) => judge(k, "ctaClicks", v, "aantal", before?.ctaClicks))}</Fragment>)}</tr>
          <tr><th scope="row">{keys.some(k => ev[k]?.ga4 && ev[k]!.ga4!.measurement !== "ok") ? "Mogelijke aanvragen (voorlopig)" : "Energiescanaanvragen"}</th>{showBefore && <td className="num">{before!.requests ?? "—"}</td>}{vk.map(k => <Fragment key={k}>{cell(k, "requests", x => x.ga4?.requests, v => <b>{num(v)}</b>, (k, v) => (g(k)?.measurement === "ok" ? judge(k, "requests", v, "aantal", before?.requests) : null))}</Fragment>)}</tr>
          <tr><th scope="row">Contactformulier (geen aanvraag)</th>{showBefore && <td className="num">{before!.contacts ?? "—"}</td>}{vk.map(k => <Fragment key={k}>{cell(k, "ga4-extra", x => x.ga4?.contacts)}</Fragment>)}</tr>
          <tr className="rt-group"><th colSpan={keys.length + (showBefore ? 2 : 1)}>Google (Search Console)</th></tr>
          <tr><th scope="row">Klikken</th>{showBefore && <td />}{vk.map(k => <Fragment key={k}>{cell(k, "gsc", x => x.clicks, undefined, (k, v) => judge(k, "clicks", v))}</Fragment>)}</tr>
          <tr><th scope="row">Vertoningen</th>{showBefore && <td />}{vk.map(k => <Fragment key={k}>{cell(k, "gsc", x => x.impressions, undefined, (k, v) => judge(k, "impressions", v))}</Fragment>)}</tr>
          <tr><th scope="row">Gem. positie</th>{showBefore && <td />}{vk.map(k => <Fragment key={k}>{cell(k, "position", x => x.position, v => pos(v), undefined, "position")}</Fragment>)}</tr>
        </tbody>
      </table>
      </div>
      {(() => { const c = articleConclusion(idea, pv, all); return c ? <ConclusionBox c={c} /> : null })()}
      <details className="results-help"><summary><BarChart3 aria-hidden style={{ width: 12, height: 12, verticalAlign: -1 }} /> Uitleg bij deze cijfers</summary><p className="field-hint">Telt vanaf de publicatiedatum. Onder elke waarde staat het verschil met de vorige meting, bijvoorbeeld &ldquo;+1 t.o.v. dag 7&rdquo;: dat is wat er sinds die meting bij kwam; &ldquo;±0&rdquo; betekent gelijk gebleven. Aanvragen = bezoeken die via dit artikel binnenkwamen en daarna een energiescan aanvroegen (alleen het event lead_created, één per sessie). Contactformulieren tellen niet als aanvraag. "Op [datum]": de meetdatum is nog niet bereikt. De meting na 7 dagen gebeurt precies een week na publicatie met voorlopige cijfers; die na 14, 28 en 56 dagen zodra Search Console de definitieve cijfers heeft (ongeveer 3 dagen later). "Nog niet binnen": de datum is voorbij maar de nachtelijke meting heeft het nog niet opgehaald. "Niet gemeten": de meetmethode ontbreekt of werkt niet. Bij de energiescanknop en lezen tot onderaan betekent dat: Google Analytics heeft de afgelopen 90 dagen op dit soort pagina's (zoals alle /kennis/-pagina's) geen enkel klik- of scroll-event ontvangen, dus er wordt nog niets gestuurd (zie de controletaak "Meten per artikel aanvullen via Google Tag Manager"). "0" is echt nul: de meting werkt, maar niemand klikte. "Te weinig data": te weinig vertoningen voor een betrouwbare positie.{anyMeasurementIssue ? " Let op: mogelijke aanvragen — meting wordt gecontroleerd (lead_created is nog niet definitief, zie de controletaak). Dit aantal is voorlopig en telt niet mee in het oordeel, voorspellingen of geleerde lessen." : ""}{keys.some(k => ev[k]?.ga4Error) ? ` GA4 kon niet worden gelezen: ${keys.map(k => ev[k]?.ga4Error).find(Boolean)}` : ""}</p></details>
    </>
  )
}
