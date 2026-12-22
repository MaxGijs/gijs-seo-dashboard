"use client"

// Resultaat van een SEO-meting, zo dat de conclusie binnen tien seconden te begrijpen is:
// status en signaal, één kernzin, het vervolgadvies. Daaronder de cijfers (nulmeting, nu, verschil),
// het onderscheid waargenomen / mogelijke bijdrage / oorzaak, en uitklapbaar alle onderliggende gegevens.

import { useState } from "react"
import { Badge } from "@/components/ui"
import { dateShort, num, pct, pos } from "@/lib/format"
import { ADVICE, CRAWL_DAY, EARLY_DAY, EXTENDED_DAY, FINAL_DAY, measureDate, SIGNAL, STATUS, latestReport, statusOf, withResult, type Report, type Row } from "@/lib/measureLogic"
import { CHANGE_TYPES, changeTypesOf, OUTCOME_META, type Outcome } from "@/lib/experiment"
import { trend } from "@/lib/trend"
import { TrendValue } from "./TrendValue"
import { measurementOutcome } from "@/lib/learning"
import { CERTAINTY_LABEL, learnOutcome, RESULT, summarizeResults } from "@/lib/effects"
import { explainReport, isMain, QUERY_TEXT, queryState } from "@/lib/explain"
import { CertaintyWhy, MeasuredFacts, NextMeasure, WhyOutcome } from "./MeasureExplain"
import type { Experiment } from "@/lib/types"

const LEVEL: Record<string, "success" | "warning" | "neutral"> = { hoog: "success", redelijk: "neutral", laag: "warning" }

function fmt(r: Row, v: number | null) {
  if (v === null) return "—"
  return r.unit === "positie" ? pos(v) : r.unit === "pct" ? pct(v, 2) : num(v)
}
function Diff({ r }: { r: Row }) {
  if (r.abs === null) return <span className="subtle">—</span>
  if (r.better === null) return <span className="delta-flat">gelijk</span>
  const abs = r.unit === "positie" ? `${r.abs > 0 ? "+" : "−"}${pos(Math.abs(r.abs))}` : r.unit === "pct" ? `${r.abs > 0 ? "+" : "−"}${num(Math.abs(r.abs) * 100, 2)} pp` : `${r.abs > 0 ? "+" : "−"}${num(Math.abs(r.abs))}`
  return <span className={r.better ? "delta-up" : "delta-down"}>{abs}</span>
}

export function StatusBadges({ e }: { e: Experiment }) {
  const k = statusOf(e), rep = latestReport(e)
  // De uitkomst staat er apart bij; de status zegt alleen hoe ver de meting is
  const st = rep && ["positief", "neutraal", "negatief"].includes(k) ? STATUS.afgerond : STATUS[k]
  return (
    <span className="mr-badges">
      <Badge tone={st.tone} dot>{st.label}</Badge>
      {rep?.result && <Badge tone={RESULT[rep.result.key].tone}>{RESULT[rep.result.key].label}</Badge>}
    </span>
  )
}

// Tijdlijn: 7 signalering, 14 eerste beoordeling, 28 eindmeting, 56 alleen bij verlenging
export function MeasureTimeline({ e, members }: { e: Experiment; members?: Experiment[] }) {
  // Bij een familie: per meetmoment een samenvatting over alle meetpunten
  const all = members && members.length > 1 ? members : [e]
  const col = (d: number) => `result_${d}d` as "result_7d" | "result_14d" | "result_28d" | "result_56d"
  const extended = all.some(m => m.result_28d && (m.result_28d.report?.extend || m.result_28d.extend))
  const text = (d: number) => {
    const rs = all.map(m => m[col(d)]).filter(Boolean) as any[]
    if (!rs.length) return null
    if (d === CRAWL_DAY) {
      if (all.length === 1) return rs[0].summary || "gemeten"
      const ok = rs.filter(r => r.crawl?.state === "verwerkt").length
      return `${ok} van ${all.length} meetpunten opnieuw gecrawld`
    }
    const reps = rs.filter(r => r.report).map(r => withResult(r.report, r.scoped)) as Report[]
    if (!reps.length) return rs[0].summary || "gemeten"
    if (d === FINAL_DAY && reps.some(r => r.extend) && all.length === 1) return "verlengd"
    if (all.length === 1) return RESULT[reps[0].result!.key].label
    const sum = summarizeResults(reps.map(r => r.result!))
    return `${RESULT[sum.key].label} (${reps.length} van ${all.length} gemeten)`
  }
  const steps = [
    { day: CRAWL_DAY, label: "Signalering" },
    { day: EARLY_DAY, label: "Eerste beoordeling" },
    { day: FINAL_DAY, label: "Eindmeting" },
    { day: EXTENDED_DAY, label: "Verlenging", optional: !extended && !all.some(m => m.result_56d) },
  ].map(s => ({ ...s, done: text(s.day) }))
  return (
    <ol className="mr-timeline" aria-label="Meetmomenten">
      {steps.map(s => (
        <li key={s.day} className={s.done ? "is-done" : s.optional ? "is-optional" : ""}>
          <span className="mr-tl-day">Dag {s.day}</span>
          <span className="mr-tl-label">{s.label}</span>
          <span className="mr-tl-text">{s.done ? s.done : s.optional ? "alleen bij verlenging" : all.every(m => m.outcome) ? "niet nodig" : `rond ${dateShort(measureDate(e.changed_at, s.day))}`}</span>
        </li>
      ))}
    </ol>
  )
}

// inRow: getoond in een uitgeklapte tabelrij, waar status en signaal al in de rij staan: dan geen
// badges bovenaan, alleen een korte regel met "voorlopig" en de betrouwbaarheid.
export function MeasurementReport({ e, compact = false, inRow = false }: { e: Experiment; compact?: boolean; inRow?: boolean }) {
  const r = latestReport(e)
  const overlap = e.baseline?.overlapWith as { at: string; with: { description: string; changedAt: string }[] } | undefined
  if (!r) {
    // Nog geen beoordeling, of een meting zonder zoekcijfers (validatie, conversie)
    const last = e.result_56d || e.result_28d || e.result_14d || e.result_7d
    return (
      <div className="mr">
        {!inRow && <div className="mr-head"><StatusBadges e={e} /></div>}
        <p className="mr-headline">{last?.summary ? `${inRow && last === e.result_7d ? "Dag 7, crawlcontrole: " : ""}${last.summary}` : (e.result_7d ? "Signaleringsmeting gedaan; de eerste beoordeling volgt na 14 dagen." : "Nog geen meting. Na 7 dagen volgt de signaleringsmeting (crawlcontrole).")}</p>
        {overlap && <p className="mr-overlap">Overlap vastgelegd: uitgevoerd terwijl op dezelfde pagina &ldquo;{overlap.with[0]?.description}&rdquo; werd gemeten.</p>}
      </div>
    )
  }
  const x = explainReport(e, r)
  const scoped = (e as any)[`result_${r.day}d`]?.scoped
  return (
    <div className="mr">
      {inRow ? (
        <p className="subtle small mr-meta" title={r.result!.certaintyReasons.join("; ")}>{r.provisional ? `Voorlopig, dag ${r.day}` : `Dag ${r.day}`} · {CERTAINTY_LABEL[r.result!.certainty]}</p>
      ) : (
        <div className="mr-head">
          <StatusBadges e={e} />
          <Badge tone={LEVEL[r.result!.certainty]} title={r.result!.certaintyReasons.join("; ")}>Zekerheid: {r.result!.certainty}</Badge>
          {r.provisional && <span className="subtle small">voorlopig, dag {r.day}</span>}
        </div>
      )}
      <p className={`mr-headline result-${RESULT[r.result!.key].tone}`}>{r.provisional && r.status !== "wacht" ? `Tussenstand na ${r.day} dagen: ${RESULT[r.result!.key].label.toLowerCase()}` : r.headline}</p>
      <p className="mr-expl subtle">{x.intro}</p>
      <p className="mr-expl">{r.explanation.replace(/^Voorlopig resultaat na \d+ dagen, geen conclusie\. /, "Dit is nog geen eindoordeel. ")}</p>
      <p className="mr-next"><b>Wat moet je nu doen? {ADVICE[r.advice]}.</b> {r.next.replace(/^(Behouden|Verder meten|Onderzoeken|Opnieuw optimaliseren)[.:]?\s*/i, "")}</p>
      <WhyOutcome x={x} />
      {r.rows.length > 0 && (
        <div className="table-wrap">
          <table className="mini-table mr-table">
            <caption className="mr-caption">Vóór: de {r.day} dagen voor de aanpassing. Na: de {r.day} dagen erna. Groen is beter, rood is slechter.</caption>
            <thead><tr><th>Meetwaarde</th><th className="num">Vóór</th><th className="num">Na</th><th className="num">Verschil</th><th className="num mr-pct">%</th></tr></thead>
            <tbody>{r.rows.map(row => (
              <tr key={row.key}><td>{row.key === "ctr" ? "Doorklik (klikken per 100 vertoningen)" : row.label}</td><td className="num">{fmt(row, row.before)}</td><td className="num"><TrendValue t={row.better === null ? "gelijk" : row.better ? "beter" : "slechter"}>{fmt(row, row.after)}</TrendValue></td><td className="num"><Diff r={row} /></td><td className="num mr-pct">{row.pct === null ? "—" : <TrendValue t={row.better === null ? "gelijk" : row.better ? "beter" : "slechter"}>{`${row.pct > 0 ? "+" : ""}${num(row.pct, 1)}%`}</TrendValue>}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {r.final && <SeoConclusion e={e} r={r} />}
      <div className="mx-cols">
        <MeasuredFacts facts={x.measured} />
        <div className="mx-stack">
          <NextMeasure lines={x.next} />
          <CertaintyWhy certainty={r.result!.certainty} parts={x.certainty} />
        </div>
      </div>
      {overlap && <p className="mr-overlap">Overlap vastgelegd: uitgevoerd op {dateShort(overlap.at)} terwijl op dezelfde pagina &ldquo;{overlap.with[0]?.description}&rdquo; werd gemeten.</p>}
      <details className="mr-more">
        <summary>Cijfers per zoekopdracht</summary>
        {r.missing.length > 0 && <><p className="mr-sub">Wat nog ontbreekt</p><ul>{r.missing.map(w => <li key={w}>{w}</li>)}</ul></>}
        {r.extendReasons.length > 0 && <p className="small">Verlengd omdat: {r.extendReasons.join("; ")}.</p>}
        {r.influencedBy.length > 0 && <><p className="mr-sub">Andere aanpassingen aan dezelfde pagina in de meetperiode</p><ul>{r.influencedBy.map(w => <li key={w}>{w}</li>)}</ul></>}
        {r.ranking && (r.ranking.intendedShown === false || r.ranking.shown.length > 1) && (
          <>
            <p className="mr-sub">Welke pagina toont Google bij &ldquo;{r.ranking.query}&rdquo;</p>
            <ul>{r.ranking.shown.map(x => <li key={x.page}>{x.page} · {num(x.impressions)} vertoningen{x.position !== null ? ` · positie ${pos(x.position)}` : ""}</li>)}</ul>
            {r.ranking.intendedShown === false && <p className="small subtle">Google toont vooral een andere URL dan de aangepaste pagina. Kijk of die pagina de vraag beter beantwoordt.</p>}
          </>
        )}
        {r.points.length > 0 && (
          <>
            <p className="mr-sub">Per aangepaste pagina</p>
            <div className="table-wrap"><table className="mini-table">
              <thead><tr><th>Pagina</th><th className="num">Vertoningen</th><th className="num">Klikken</th><th className="num">Positie</th><th>Signaal</th></tr></thead>
              <tbody>{r.points.map(p => { const g = (k: string) => p.rows.find(x => x.key === k)!; return (
                <tr key={p.page}><td>{p.page}</td><td className="num">{num(g("impressions").before)} → <TrendValue t={trend(g("impressions").before, g("impressions").after)}>{num(g("impressions").after)}</TrendValue></td><td className="num">{num(g("clicks").before)} → <TrendValue t={trend(g("clicks").before, g("clicks").after)}>{num(g("clicks").after)}</TrendValue></td><td className="num">{pos(g("position").before)} → <TrendValue t={trend(g("position").before, g("position").after, "positie")}>{pos(g("position").after)}</TrendValue></td><td><Badge tone={SIGNAL[p.signal].tone}>{SIGNAL[p.signal].label}</Badge></td></tr>
              ) })}</tbody>
            </table></div>
          </>
        )}
        {!!scoped?.perQuery?.length && (
          <>
            <div className="table-wrap"><table className="mini-table">
              <thead><tr><th>Zoekopdracht</th><th className="num">Vertoningen</th><th className="num">Klikken</th><th className="num">Positie</th><th>Betekenis</th></tr></thead>
              <tbody>{(scoped.perQuery as any[]).map(q => {
                const main = isMain(scoped, q.query), st = queryState(q, main), counts = st === "hoger" || st === "lager"
                return (
                  <tr key={q.query}>
                    <td>{q.tracked ? <b>&ldquo;{q.query}&rdquo;</b> : <>&ldquo;{q.query}&rdquo;</>}{main && <span className="subtle"> · hoofdzoekwoord</span>}</td>
                    {st === "geen" ? <td className="num subtle" colSpan={3}>—</td> : <>
                      <td className="num">{num(q.before.impressions)} → {num(q.after.impressions)}</td>
                      <td className="num">{num(q.before.clicks)} → {num(q.after.clicks)}</td>
                      <td className="num">{pos(q.before.position)} → {counts ? <TrendValue t={st === "hoger" ? "beter" : "slechter"}>{pos(q.after.position)}</TrendValue> : pos(q.after.position)}</td>
                    </>}
                    <td className={counts || st === "verdwenen" || st === "nieuw" ? (st === "hoger" || st === "nieuw" ? "delta-up" : "delta-down") : "subtle"}>{QUERY_TEXT[st]}</td>
                  </tr>
                )
              })}</tbody>
            </table></div>
            <p className="small subtle">Vetgedrukt: de zoekwoorden van je aanpassing. De andere zijn de grootste zoekopdrachten waarop de pagina al stond. Bij te weinig vertoningen is de positie toeval en telt hij niet mee.</p>
          </>
        )}
      </details>
    </div>
  )
}

// Wat, waarom, waar en wanneer: de vaste gegevens van een experiment
export { pathsIn } from "@/lib/paths"
import { pathsIn } from "@/lib/paths"
const capW = (s: string) => s.split("-").map(w => (["van", "de", "den", "aan", "op", "en"].includes(w) ? w : w[0]?.toUpperCase() + w.slice(1))).join(" ")
// Leesbare plaats bij een regiopagina: "Zwolle (Overijssel)" of "Brinkhoek, Zwolle"
export function placeLabel(path: string): string | null {
  const s = path.split("/").filter(Boolean)
  if (s[0] !== "regio" || s.length < 2) return null
  if (s.length === 2) return capW(s[1])
  if (s.length === 3) return `${capW(s[2])} (${capW(s[1])})`
  return `${capW(s[s.length - 1])}, ${capW(s[2])}`
}

type PageRole = "gemeten" | "google" | "genoemd"
const ROLE: Record<PageRole, { label: string; hint: string }> = {
  gemeten: { label: "Gemeten", hint: "Hierop wordt de meting gedaan" },
  google: { label: "Google toonde", hint: "De URL die Google bij de nulmeting voor het zoekwoord liet zien" },
  genoemd: { label: "Genoemd in omschrijving", hint: "Staat in de omschrijving; hierop wordt niet apart gemeten" },
}
export function pageRows(e: Experiment, measured: string[]): { path: string; role: PageRole }[] {
  const norm = (p: string) => p.replace(/^https?:\/\/[^/]+/i, "").replace(/\/+$/, "").toLowerCase() || "/"
  const seen = new Set<string>()
  const rows: { path: string; role: PageRole }[] = []
  const push = (p: string | null | undefined, role: PageRole) => { if (!p) return; const n = norm(p); if (seen.has(n)) return; seen.add(n); rows.push({ path: n, role }) }
  measured.forEach(p => push(p, "gemeten"))
  push(e.baseline?.targetPage, "google")
  pathsIn(e.description || "").forEach(p => push(p, "genoemd"))
  return rows
}

// Lange tekst: eerst een paar regels, met "Lees alles"
function LongText({ text, lines = 3 }: { text: string; lines?: number }) {
  const [open, setOpen] = useState(false)
  const long = text.length > 220
  return (
    <span className="mr-long">
      <span className={long && !open ? "mr-clamp" : undefined} style={long && !open ? { WebkitLineClamp: lines } : undefined}>{text}</span>
      {long && <button type="button" className="link-btn mr-more" onClick={() => setOpen(o => !o)} aria-expanded={open}>{open ? "Minder" : "Lees alles"}</button>}
    </span>
  )
}

export function ExperimentFacts({ e, pages }: { e: Experiment; pages: string[] }) {
  const cts = changeTypesOf(e.baseline)
  const rows = pageRows(e, pages)
  const queries = [...new Set([e.query, ...(e.target_queries || [])].filter((q): q is string => !!q))]
  return (
    <dl className="mr-facts">
      <div><dt>Wat is aangepast</dt><dd>{cts.length ? <span className="mr-type">{cts.map(t => <Badge key={t} tone="neutral">{CHANGE_TYPES[t]}</Badge>)}</span> : null}<LongText text={e.description} /></dd></div>
      {e.hypothesis && <div><dt>Waarom (hypothese en doel)</dt><dd><LongText text={e.hypothesis} lines={2} /></dd></div>}
      <div><dt>Pagina&apos;s</dt><dd>
        {rows.length ? (
          <table className="mr-pages">
            <thead><tr><th scope="col">Pagina</th><th scope="col">Plaats</th><th scope="col">Rol</th></tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.path} className={`is-${r.role}`}>
                <td className="mr-path">{r.path}</td>
                <td>{placeLabel(r.path) || <span className="subtle">—</span>}</td>
                <td title={ROLE[r.role].hint}>{r.role === "gemeten" ? <Badge tone="info">{ROLE[r.role].label}</Badge> : <span className="subtle">{ROLE[r.role].label}</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        ) : <span className="subtle">Geen pagina; gemeten op het zoekwoord</span>}
      </dd></div>
      {queries.length > 0 && <div><dt>Zoekwoorden</dt><dd className="mr-chips">{queries.map(q => <span key={q} className="mr-chip">{q}</span>)}</dd></div>}
      <div><dt>Wanneer</dt><dd>Live op {dateShort(e.changed_at)}</dd></div>
    </dl>
  )
}

// Conclusie na de eindmeting (dag 28, of 56 na verlenging): uitkomst, wat er gebeurde, de volgende stap en
// of het meetelt bij het leren. Zelfde regels als de pop-up "nieuwe uitslag".
function SeoConclusion({ e, r }: { e: Experiment; r: Report }) {
  const kind = e.kind || "experiment"
  const o = e.outcome as Outcome | null
  const res = r.result!, out = RESULT[res.key]
  const special = o === "ongeldig" || o === "beinvloed" ? OUTCOME_META[o] : null
  const counts = kind === "meting" ? !!measurementOutcome(r) : kind === "experiment" && !special && !!learnOutcome(res)
  const learn = kind === "validatie" ? "Telt niet mee bij het leren: een validatie controleert techniek, geen SEO-effect."
    : counts ? (kind === "meting" ? "Telt voor de helft mee bij het leren (geen zuiver experiment, wel zeker genoeg)." : "Telt mee bij het leren over dit soort aanpassing.")
    : ["op-weg", "verbeteren"].includes(out.group) ? "Telt niet mee bij het leren: deze uitkomst zegt nog niet of de aanpak werkt."
    : "Telt niet mee bij het leren: te weinig zekerheid."
  return (
    <section className={`conclusion-box is-${special ? "warning" : out.tone}`} aria-label={`Conclusie na de eindmeting (dag ${r.day})`}>
      <p className="conclusion-title">Conclusie na de eindmeting <span className="subtle">· dag {r.day}</span></p>
      <p className="conclusion-verdict">{special ? special.label : out.label}{res.key !== "geen-data" && <span className="subtle"> · {CERTAINTY_LABEL[res.certainty]}</span>}</p>
      <p>{special ? special.text : out.meaning}</p>
      {r.influencedBy.length > 0 && <p>In dezelfde periode veranderde ook: {r.influencedBy.join("; ")}.</p>}
      <p><b>Volgende stap:</b> {r.influencedBy.length ? r.next : out.next}</p>
      <p className="subtle">{learn}</p>
    </section>
  )
}
