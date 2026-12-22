"use client"

// Pop-up "Nieuwe uitslag": verschijnt alleen bij een echte uitslag (eindoordeel of duidelijk positief/
// negatief signaal) die de gebruiker nog niet zag; tussenmetingen zonder oordeel staan alleen in de tabel.
// Eerst één overzicht van alle uitslagen, daarna per uitslag de analyse, de cijfers (groen beter, rood
// slechter) en wat het systeem ervan leerde. "Later" laat hem in deze sessie met rust; "Gezien" markeert alles.

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { BookOpen, ChevronLeft, ChevronRight, FlaskConical, X } from "lucide-react"
import { Badge } from "@/components/ui"
import { TrendValue } from "@/components/panel/TrendValue"
import { num, pct, pos } from "@/lib/format"
import { trend, versusGoal } from "@/lib/trend"
import { LOG_ACTION, type News, type NewsFigure, type NewsItem } from "@/lib/news"

const LATER_KEY = "gic-news-later"
const MONTHS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"]
const short = (iso: string) => { const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` }

const fmt = (f: NewsFigure, v: number) => (f.fmt === "pos" ? pos(v) : f.fmt === "pct" ? pct(v) : f.fmt === "sec" ? `${Math.round(v)} s` : num(v, v % 1 ? 1 : 0))

function Figure({ f }: { f: NewsFigure }) {
  const t = f.before === null ? null : f.vs.startsWith("de succesgrens") ? versusGoal(f.after, f.before) : trend(f.before, f.after, f.unit)
  return (
    <div className="news-fig">
      <span className="news-fig-label">{f.label}</span>
      <span className="news-fig-val">
        {f.before !== null && !f.vs.startsWith("de succesgrens") && <span className="subtle">{fmt(f, f.before)} → </span>}
        <TrendValue t={t} vs={f.vs}><b>{fmt(f, f.after)}</b></TrendValue>
        {f.before !== null && f.vs.startsWith("de succesgrens") && <span className="subtle"> (grens {fmt(f, f.before)})</span>}
      </span>
    </div>
  )
}

function Item({ it }: { it: NewsItem }) {
  return (
    <>
      <div className="news-meta">
        <Badge tone="neutral">{it.kindLabel}</Badge>
        <span className="subtle small">Na {it.day} dagen · binnen op {short(it.measuredAt)}{it.period ? ` · gemeten over ${it.period}` : ""}</span>
      </div>
      <h3 className="news-title">{it.title}</h3>
      {it.sub && <p className="subtle small" style={{ margin: "-4px 0 8px" }}>{it.sub}</p>}

      <section aria-labelledby={`na-${it.key}`} className="news-block">
        <h4 id={`na-${it.key}`} className="news-h"><FlaskConical aria-hidden />Analyse <Badge tone={it.verdict.tone} dot>{it.verdict.label}</Badge>{it.verdict.certainty && <span className="subtle small" style={{ fontWeight: 400 }}>{it.verdict.certainty}</span>}</h4>
        <p className="news-headline">{it.headline}</p>
        {it.figures.length > 0 && <div className="news-figs">{it.figures.map(f => <Figure key={f.label} f={f} />)}</div>}
        {it.analysis.length > 0 && <ul className="news-list">{it.analysis.map((a, i) => <li key={i}>{a}</li>)}</ul>}
        {it.next && <p className="small" style={{ margin: "6px 0 0" }}><b>Volgende stap:</b> {it.next}</p>}
      </section>

      <section aria-labelledby={`nl-${it.key}`} className="news-block news-learned">
        <h4 id={`nl-${it.key}`} className="news-h"><BookOpen aria-hidden />Wat het systeem geleerd heeft</h4>
        <p className="small" style={{ margin: 0 }}>{it.learned.text}</p>
        {it.learned.lessons.length > 0 && (
          <ul className="news-list">
            {it.learned.lessons.map(l => (
              <li key={l.title}><b>{l.title}.</b> {l.conclusion}{l.effect ? <> <span className="subtle">{l.effect}{l.pending ? " (voorstel, nog niet toegepast)" : ""}</span></> : null}</li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

export default function MeasurementNews() {
  const [news, setNews] = useState<News | null>(null)
  const [open, setOpen] = useState(false)
  const [i, setI] = useState(0)
  const [list, setList] = useState(true)     // eerst het overzicht (bij meer dan één uitslag)
  const [busy, setBusy] = useState(false)
  const head = useRef<HTMLHeadingElement>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/experiments/news", { cache: "no-store" })
      if (!r.ok) return
      const n: News = await r.json()
      if (!n.items?.length) return
      // "Later" geldt voor deze sessie, tot er iets nieuws bij komt
      let later: string[] = []
      try { later = JSON.parse(sessionStorage.getItem(LATER_KEY) || "[]") } catch { /* geen opslag: gewoon tonen */ }
      if (n.items.every(x => later.includes(x.key))) return
      setNews(n); setI(0); setList(n.items.length > 1); setOpen(true)
    } catch { /* offline: volgende keer */ }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(() => { if (document.visibilityState === "visible") load() }, 15 * 60e3)
    return () => clearInterval(t)
  }, [load])

  const later = useCallback(() => {
    if (news) { try { sessionStorage.setItem(LATER_KEY, JSON.stringify(news.items.map(x => x.key))) } catch { /* ok */ } }
    setOpen(false)
  }, [news])

  const seen = async (list: NewsItem[]) => {
    const keys = list.flatMap(x => x.keys)
    setBusy(true)
    try { await fetch("/api/experiments/news", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys, scope: "popup" }) }) } catch { /* volgende keer opnieuw */ }
    setBusy(false)
      }

  useEffect(() => {
    if (!open) return
    head.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") later()
      if (list) return
      if (e.key === "ArrowRight" && news) setI(x => Math.min(news.items.length - 1, x + 1))
      if (e.key === "ArrowLeft") setI(x => Math.max(0, x - 1))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, later, news, list])

  if (!open || !news) return null
  const items = news.items, it = items[i], last = i === items.length - 1
  const tally = [
    ["success", "winst"], ["progress", "goed op weg"], ["mixed", "zonder duidelijk verschil of wisselend"], ["warning", "kan beter"], ["error", "verslechterd"], ["neutral", "nog zonder oordeel"],
  ].map(([tone, word]) => ({ n: items.filter(x => (x.verdict.tone === "info" ? "neutral" : x.verdict.tone) === tone).length, word })).filter(x => x.n)

  const LogBlock = () => news.log.length > 0 ? (
    <section className="news-block" aria-labelledby="news-log">
      <h4 id="news-log" className="news-h"><BookOpen aria-hidden />Sinds je vorige bezoek bijgeleerd</h4>
      <ul className="news-list">
        {news.log.map((l, k) => <li key={k}><span className="subtle">{LOG_ACTION[l.action] || l.action} ({short(l.at)}):</span> <b>{l.title}.</b> {l.detail}</li>)}
      </ul>
      <p className="small" style={{ margin: "4px 0 0" }}><Link href="/geleerd" onClick={() => { seen(items); setOpen(false) }}>Alle lessen bekijken, bevestigen of terugdraaien</Link></p>
    </section>
  ) : null

  return (
    <>
      <div className="panel-overlay" style={{ zIndex: 340 }} onClick={later} aria-hidden />
      <div className="modal modal-wide news-modal" style={{ zIndex: 350 }} role="dialog" aria-modal="true" aria-labelledby="news-title">
        <div className="modal-head">
          <h2 id="news-title" ref={head} tabIndex={-1}>{items.length === 1 ? "Nieuwe uitslag" : `${items.length} nieuwe uitslagen`}</h2>
          <button className="icon-btn" onClick={later} aria-label="Later bekijken"><X /></button>
        </div>
        <div className="modal-body">
          {list ? (
            <>
              <p className="news-summary">{tally.map(x => `${x.n} ${x.word}`).join(" · ")}. Kies een uitslag voor de analyse en wat het systeem ervan leerde.</p>
              <ul className="news-overview">
                {items.map((x, k) => (
                  <li key={x.key}>
                    <button type="button" onClick={() => { setI(k); setList(false) }}>
                      <span className={`news-dot news-dot-${x.verdict.tone}`} aria-hidden />
                      <span className="news-ov-text">
                        <b>{x.title}</b>
                        <span className="subtle small">{x.kindLabel} · na {x.day} dagen · {x.verdict.label}{x.verdict.certainty ? ` · ${x.verdict.certainty}` : ""}</span>
                      </span>
                      <ChevronRight aria-hidden className="news-ov-chev" />
                    </button>
                  </li>
                ))}
              </ul>
              <LogBlock />
              <div className="news-foot">
                <button className="btn btn-ghost btn-sm" onClick={later}>Later</button>
                <span className="news-pager" />
                <button className="btn btn-primary btn-sm" disabled={busy} onClick={async () => { await seen(items); setOpen(false) }}>Alles gezien</button>
              </div>
            </>
          ) : (
            <>
              <Item it={it} />
              {items.length === 1 && <LogBlock />}
              <div className="news-foot">
                {items.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => setList(true)}><ChevronLeft aria-hidden />Overzicht</button>}
                <Link className="btn btn-ghost btn-sm" href={it.href} onClick={() => { seen([it]); setOpen(false) }}>Bekijk de meting</Link>
                <span className="news-pager">
                  {items.length > 1 && <>
                    <button className="icon-btn" onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0} aria-label="Vorige uitslag"><ChevronLeft /></button>
                    <span className="small subtle" aria-live="polite">{i + 1} van {items.length}</span>
                    <button className="icon-btn" onClick={() => setI(Math.min(items.length - 1, i + 1))} disabled={last} aria-label="Volgende uitslag"><ChevronRight /></button>
                  </>}
                </span>
                {last
                  ? <button className="btn btn-primary btn-sm" disabled={busy} onClick={async () => { await seen(items); setOpen(false) }}>{items.length > 1 ? "Alles gezien" : "Gezien"}</button>
                  : <button className="btn btn-primary btn-sm" onClick={() => setI(i + 1)}>Volgende</button>}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}
