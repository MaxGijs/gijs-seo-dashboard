"use client"
// Klantvraag-overzicht van een contentkans (model v3) en de zoekwoorden met hun relevantie.
// Laat per kans zien: welke vraag, waarom relevant, wat gemeten is en wat aangenomen, aansluiting op Gijs,
// bestaande content, advies, prioriteit en inspanning, onzekerheid en de GIC-score met modelversie.

import type { ContentIdea, KeywordRef } from "@/lib/content/model"
import { PROOF_META, SCORE_MODELS } from "@/lib/content/model"
import { CATEGORY_META } from "@/lib/content/customer"
import { ACTION_META, LEVEL_LABEL, type OverlapCheck } from "@/lib/content/overlap"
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
  const ov = ins.overlap || null
  return (
    <table className="ptable ptable-kv summary-table insight-table">
      <tbody>
        <tr><th scope="row">Klantvraag</th><td><b>{ins.question}</b><div style={{ marginTop: 4 }}><span className={`badge tone-${KIND_TONE[ins.kind] || "neutral"}`}>{CATEGORY_META[ins.kind]?.label || ins.kind}</span></div></td></tr>
        <tr><th scope="row">Waarom relevant</th><td>{ins.why}</td></tr>
        {ins.gate && <tr><th scope="row">Relevantiecontrole</th><td>
          <b>{ins.gate.passed ? "Geslaagd" : "Niet geslaagd"}</b>
          <ul className="gate-list">{ins.gate.checks.map(c => <li key={c.id} className={c.ok ? "is-ok" : "is-fail"}><span aria-hidden>{c.ok ? "✓" : "✗"}</span> <b>{c.label}:</b> {c.why}</li>)}</ul>
        </td></tr>}
        <tr><th scope="row">Onderbouwing</th><td>
          {ins.evidence.length ? <ul className="insight-list">{ins.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul> : "—"}
          <div className="score-basis">
            {ins.mainQuery && <p style={{ margin: 0 }}>Hoofdzoekvraag: <b>&ldquo;{ins.mainQuery.query}&rdquo;</b> <span className="subtle">({num(ins.mainQuery.impressions)} vertoningen)</span></p>}
            {ins.variants && ins.variants.length > 0 && <p style={{ margin: "2px 0 0" }}>Varianten met dezelfde intentie: {ins.variants.slice(0, 6).map(v => `"${v}"`).join(", ")}{ins.variants.length > 6 ? ` en ${ins.variants.length - 6} meer` : ""}</p>}
            {ins.proof && <p style={{ margin: "2px 0 4px" }}><span className={`badge tone-${ins.proof === "voldoende" ? "success" : ins.proof === "sterk-nieuws" ? "info" : "warning"}`} title={PROOF_META[ins.proof].text}>{PROOF_META[ins.proof].label}</span></p>}
            <p style={{ margin: "2px 0 0" }}>Directe zoekvraag (telt mee): <b>{ins.demandDirect ? `${num(ins.demandDirect)} vertoningen` : "geen"}</b>{ins.demandIndirect ? <> · verwant (telt niet mee): {num(ins.demandIndirect)}</> : null}</p>
            {ins.basisShare ? <p className="field-hint" style={{ margin: "2px 0 0" }}>De score rust voor {ins.basisShare.gemeten}% op gemeten data, {ins.basisShare.afgeleid}% op afleiding en {ins.basisShare.aangenomen}% op aannames.</p>
              : <p className="field-hint" style={{ margin: "2px 0 0" }}>{share}% van de zoekvraagpunten is gemeten{share < 100 ? ", de rest is beredeneerd" : ""}.</p>}
          </div>
        </td></tr>
        <tr><th scope="row">Aansluiting op Gijs</th><td>{ins.fit}</td></tr>
        {ins.relevance && <tr><th scope="row">Relevantie van de vraag</th><td>{ins.relevance.points >= 55 ? "Hoog" : ins.relevance.points >= 35 ? "Middel" : "Laag"} <span className="subtle">({ins.relevance.points} van {ins.relevance.max}: klantprobleem, aansluiting, zoekvraag en kans op een aanvraag)</span></td></tr>}
        {ov ? <>
          <tr><th scope="row">Nieuw artikel nodig?</th><td><b>{ov.newArticle === "ja" ? "Ja" : ov.newArticle === "overwegen" ? "Overwegen" : "Nee"}</b> <span className="subtle">· aanbevolen actie: {ACTION_META[ov.action].label.toLowerCase()}</span></td></tr>
          <tr><th scope="row">Bestaande content</th><td><OverlapEvidence ov={ov} /></td></tr>
        </> : <tr><th scope="row">Bestaande content</th><td>{ins.existing}</td></tr>}
        <tr><th scope="row">Advies</th><td>{ov && ov.action !== "nieuw" ? ACTION_META[ov.action].label : idea.advice === "bijwerken" ? "Bestaande pagina bijwerken" : idea.advice === "niets" ? "Niets doen" : "Nieuw artikel"}{idea.target_page ? <span className="subtle"> ({idea.target_page})</span> : null}</td></tr>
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

// Bewijs van de overlapcontrole: welke pagina, welke kop, welk stuk tekst, hoe sterk, voldoende of niet
function OverlapEvidence({ ov }: { ov: OverlapCheck }) {
  const site = "https://www.groeninjestraat.nl"
  return (
    <div className="overlap-ev">
      <p style={{ margin: 0 }}><span className={`badge tone-${ov.level === "exact" || ov.level === "semantisch" ? "warning" : ov.level === "geen" ? "success" : "neutral"}`}>Overlap: {LEVEL_LABEL[ov.level].toLowerCase()}</span></p>
      {ov.matches.map((m, i) => (
        <div key={`${m.path}-${i}`} className="overlap-match">
          <p style={{ margin: 0 }}><a href={`${site}${m.path}`} target="_blank" rel="noopener noreferrer">{m.path}</a> <span className="subtle">· {LEVEL_LABEL[m.level].toLowerCase()}{m.pageType ? ` · ${m.pageType === "maatregel" ? "maatregelpagina" : m.pageType === "artikel" ? "kennisartikel" : m.pageType}` : ""}</span></p>
          {m.heading && <p style={{ margin: "2px 0 0" }}>Gevonden {m.headingLevel ? `H${m.headingLevel}` : "kop"}: <b>{m.heading}</b></p>}
          {m.passage && <blockquote className="overlap-quote">{m.passage}</blockquote>}
          {(m.level === "exact" || m.level === "semantisch") && <p className="field-hint" style={{ margin: "2px 0 0" }}>Bestaand antwoord voldoende: {m.sufficient === null ? "nog niet beoordeeld (tekst nog niet gelezen)" : m.sufficient ? `ja (${m.words} woorden)` : `nee, kort (${m.words} woorden)`}</p>}
          <p className="field-hint" style={{ margin: "2px 0 0" }}>{m.why}</p>
        </div>
      ))}
      {ov.ideas.map(i => <p key={i.id} className="field-hint" style={{ margin: "6px 0 0" }}>{i.why}{i.path ? ` Volgens de toelichting staat het op ${i.path}.` : ""}{i.note ? ` "${i.note}"` : ""}</p>)}
      <p style={{ margin: "8px 0 0" }}><b>Motivatie:</b> {ov.motivation}</p>
      {ov.exception && <p className="field-hint" style={{ margin: "4px 0 0" }}>Waarom toch een nieuw artikel: {ov.exception}</p>}
      <p className="field-hint" style={{ margin: "4px 0 0" }}>Vergeleken met {ov.checkedPages} gelezen pagina's van groeninjestraat.nl{ov.textRead ? " (kopjes en tekst)" : " (alleen kopjes)"} en met lopende, uitgestelde, samengevoegde en afgewezen kansen.</p>
    </div>
  )
}

// Zoekwoorden: direct relevant (telt mee) en verwant (alleen context). Niet-relevante worden niet getoond.
export function KeywordRelevance({ keywords }: { keywords: KeywordRef[] }) {
  const rated = keywords.some(k => k.relevance)
  const direct = rated ? keywords.filter(k => !k.relevance || k.relevance === "direct") : keywords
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
          <summary className="field-label" style={{ cursor: "pointer" }}>Verwante zoekwoorden ({indirect.length}, {num(total(indirect))} vertoningen) <span className="subtle">: alleen context, tellen niet mee</span></summary>
          {table(indirect, "Totaal indirect")}
        </details>
      )}

    </>
  )
}
