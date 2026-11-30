"use client"
// Klantvraag-overzicht van een contentkans (model v3) en de zoekwoorden met hun relevantie.
// Laat per kans zien: welke vraag, waarom relevant, wat gemeten is en wat aangenomen, aansluiting op Gijs,
// bestaande content, advies, prioriteit en inspanning, onzekerheid en de GIC-score met modelversie.

import type { ContentIdea, KeywordRef } from "@/lib/content/model"
import { SCORE_MODELS } from "@/lib/content/model"
import { CATEGORY_META } from "@/lib/content/customer"
import { effortForIdea } from "@/lib/effort"
import { num, pos } from "@/lib/format"
import { scoreTone } from "./ContentView"

const KIND_TONE: Record<string, string> = { A: "success", B: "info", C: "info", D: "info", E: "info", F: "neutral", nieuws: "warning", reparatie: "error", buiten: "error" }

export function CustomerInsight({ idea, score }: { idea: ContentIdea; score: number }) {
  const ins = idea.insight
  if (!ins) return null
  const effort = effortForIdea(idea)
  const model = idea.score_model || "v2"
  const history = idea.score_history || []
  const share = Math.round((ins.measuredShare || 0) * 100)
  return (
    <table className="ptable ptable-kv summary-table insight-table">
      <tbody>
        <tr><th scope="row">Klantvraag</th><td><b>{ins.question}</b><div style={{ marginTop: 4 }}><span className={`badge tone-${KIND_TONE[ins.kind] || "neutral"}`}>{CATEGORY_META[ins.kind]?.label || ins.kind}</span></div></td></tr>
        <tr><th scope="row">Waarom relevant</th><td>{ins.why}</td></tr>
        <tr><th scope="row">Onderbouwing</th><td>
          {ins.evidence.length ? <ul className="insight-list">{ins.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul> : "—"}
          <p className="field-hint" style={{ marginTop: 4 }}>
            Gemeten zoekvraag: <b>{ins.demandDirect ? `${num(ins.demandDirect)} vertoningen` : "geen"}</b>
            {ins.demandIndirect ? <> · context (telt niet mee): {num(ins.demandIndirect)}</> : null}
            {" · "}{share}% van de zoekvraagpunten is gemeten{share < 100 ? ", de rest is beredeneerd" : ""}.
          </p>
        </td></tr>
        <tr><th scope="row">Aansluiting op Gijs</th><td>{ins.fit}</td></tr>
        <tr><th scope="row">Bestaande content</th><td>{ins.existing}</td></tr>
        <tr><th scope="row">Advies</th><td>{idea.advice === "bijwerken" ? "Bestaande pagina bijwerken" : idea.advice === "niets" ? "Niets doen" : "Nieuw artikel"}{idea.target_page ? <span className="subtle"> ({idea.target_page})</span> : null}</td></tr>
        <tr><th scope="row">Prioriteit</th><td>{idea.priority ? idea.priority[0].toUpperCase() + idea.priority.slice(1) : "—"} <span className="subtle">· inspanning <span title={effort.why}>{effort.label.toLowerCase()}</span></span></td></tr>
        <tr><th scope="row">Onzekerheid</th><td>{ins.uncertainty.length ? <ul className="insight-list">{ins.uncertainty.map((u, i) => <li key={i}>{u}</li>)}</ul> : "—"}</td></tr>
        <tr><th scope="row">GIC-score</th><td>
          <span className={`score-inline score-${scoreTone(score)}`}>{score}</span>
          {idea.score_override !== null && <span className="subtle"> (berekend {idea.score})</span>}
          <span className="subtle"> · model {SCORE_MODELS[model] || model}</span>
          {history.length > 0 && <div className="field-hint" style={{ marginTop: 4 }}>Eerder: {history.map(h => `${h.score} (${h.model}, ${new Date(h.at).toLocaleDateString("nl-NL", { day: "numeric", month: "short" })})`).join(", ")}. De oude score is bewaard; alleen kansen waar nog niemand aan gewerkt had zijn herberekend.</div>}
        </td></tr>
      </tbody>
    </table>
  )
}

// Zoekwoorden gesplitst in direct relevant (telt mee) en indirect relevant (alleen context)
export function KeywordRelevance({ keywords }: { keywords: KeywordRef[] }) {
  const rated = keywords.some(k => k.relevance)
  const direct = rated ? keywords.filter(k => k.relevance !== "indirect") : keywords
  const indirect = rated ? keywords.filter(k => k.relevance === "indirect") : []
  const total = (l: KeywordRef[]) => l.reduce((s, k) => s + k.impressions, 0)
  const table = (rows: KeywordRef[], label: string) => (
    <div className="kw-scroll">
      <table className="ptable">
        <thead><tr><th>Zoekwoord</th><th className="num">Vertoningen</th><th className="num">Klikken</th><th className="num">Positie</th>{rated && <th>Waarom</th>}</tr></thead>
        <tbody>{rows.map(k => <tr key={k.query}><td>{k.query}</td><td className="num">{num(k.impressions)}</td><td className="num">{num(k.clicks)}</td><td className="num">{k.position ? pos(k.position) : "—"}</td>{rated && <td className="subtle small">{k.why || ""}</td>}</tr>)}</tbody>
        <tfoot><tr><td><strong>{label} ({rows.length})</strong></td><td className="num"><strong>{num(total(rows))}</strong></td><td className="num"><strong>{num(rows.reduce((s, k) => s + k.clicks, 0))}</strong></td><td />{rated && <td />}</tr></tfoot>
      </table>
    </div>
  )
  return (
    <>
      <p className="field-label" style={{ marginTop: 14 }}>{rated ? "Direct relevante zoekwoorden" : "Zoekwoorden waarop de zoekvraag is gebaseerd"} <span className="subtle">(Search Console, 28 dagen{rated ? "; deze tellen mee in de score" : ""})</span></p>
      {direct.length > 0 ? table(direct, "Totaal") : <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>Geen zoekwoorden in Search Console die precies over deze klantvraag gaan. Dat telt als 0 punten voor gemeten zoekvraag; het bereik is onzeker.</p>}
      {indirect.length > 0 && (
        <details style={{ marginTop: 10 }}>
          <summary className="field-label" style={{ cursor: "pointer" }}>Indirect relevante zoekwoorden ({indirect.length}, {num(total(indirect))} vertoningen) <span className="subtle">: alleen context, tellen niet mee</span></summary>
          {table(indirect, "Totaal indirect")}
        </details>
      )}
    </>
  )
}
