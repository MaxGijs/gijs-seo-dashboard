"use client"

// Experimenten in het design system (shadcn/ui + TanStack Table). Zelfde gegevens, filters en acties als
// voorheen; alleen rustiger: kerncijfers bovenaan die ook filteren, één tabel die nooit zijwaarts scrolt,
// details per meting in tabbladen (Uitslag, Verloop, Opzet) en uitleg achter een i-knopje.

import Link from "next/link"
import { useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { FlaskConical, Newspaper, Search } from "lucide-react"
import type { ColumnDef } from "@tanstack/react-table"
import { useWorkspace } from "@/lib/workspace"
import { useContentIdeas } from "@/lib/content/useContent"
import { CONTENT_TYPES, contentTypeLabel, contentTypeOf, type ContentType } from "@/lib/content/contentType"
import type { ContentIdea } from "@/lib/content/model"
import { ArticleResults } from "@/components/content/ContentPanel"
import type { Experiment, Task } from "@/lib/types"
import { dateLong, dateShort, normalize, num, pos } from "@/lib/format"
import { EmptyState, PageHeader, Skeleton, type StatusTone } from "@/components/ui"
import AccuracyCard from "@/components/views/AccuracyCard"
import { goalOf, KIND_META, nextMeasurement, OUTCOME_META, type ExpKind } from "@/lib/experiment"
import { ExperimentFacts, MeasurementReport, MeasureTimeline } from "@/components/panel/MeasurementReport"
import { ADVICE, latestReport, SIGNAL, STATUS, statusOf } from "@/lib/measureLogic"
import { contentFacts, EXP_FILTERS, unitFacts, type ExpFilter } from "@/lib/expFilters"
import { useNewMeasurements } from "@/lib/useNewMeasurements"
import { TrendValue } from "@/components/panel/TrendValue"
import type { Trend } from "@/lib/trend"
import {
  ExpDetail, FamilyRename, Learned, pagesOf, placeOf, pointName, searchText, subjectOf,
  unitNext, unitOutcome, unitPages, unitQueries, unitsOf, unitSignal, unitStatus, type Unit,
} from "@/components/views/ExperimentsView"
import { cn } from "@/lib/utils"
import { DataTable } from "../ui/data-table"
import { StatStrip, type Stat } from "../ui/stat-strip"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs"
import { InfoTip } from "../ui/tooltip"
import { StatusDot } from "../ui/status-dot"

// ── Gedeeld ────────────────────────────────────────────────────────────────

const MAIN: ExpFilter[] = ["actie", "nieuw", "lopend", "afgerond"]          // als kerncijfer bovenaan
const MORE: ExpFilter[] = ["onvoldoende", "beinvloed"]                     // in de keuzelijst "Meer filters"
const TONE: Partial<Record<ExpFilter, Stat["tone"]>> = { actie: "problem", nieuw: "good" }
const label = (f: ExpFilter) => EXP_FILTERS.find(x => x.id === f)!.label
const text = (f: ExpFilter) => EXP_FILTERS.find(x => x.id === f)!.text

const control = "h-9 rounded-full border border-line bg-card px-4 text-[13px] text-ink outline-none focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/30"

function Legend() {
  return <p className="mt-2 text-xs text-subtle"><span className="delta-up font-semibold">Groen</span> = beter dan de nulmeting, de periode ervóór of het doel; <span className="delta-down font-semibold">rood</span> = slechter. Kleine verschillen (meetruis) blijven zwart.</p>
}

function NewNote({ n, what }: { n: number; what: string }) {
  if (!n) return null
  return (
    <p className="flex items-center gap-2 text-[13px] text-ink">
      <span className="new-measure">Nieuw</span>
      {n} {what} met een nieuwe uitslag die je nog niet hebt bekeken. Klap de groene rij open om hem te bekijken.
    </p>
  )
}

const newRow = "bg-accent-soft/70 shadow-[inset_4px_0_0_var(--success)] hover:bg-accent-soft"

function Toolbar({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>
}

function MoreFilter({ value, onChange, count }: { value: ExpFilter | "alle"; onChange: (f: ExpFilter | "alle") => void; count: (f: ExpFilter) => number }) {
  const v = MORE.includes(value as ExpFilter) ? value : ""
  return (
    <select aria-label="Meer filters" className={control} value={v} onChange={e => onChange((e.target.value || "alle") as ExpFilter | "alle")}>
      <option value="">Meer filters</option>
      {MORE.map(f => <option key={f} value={f}>{label(f)} ({count(f)})</option>)}
    </select>
  )
}

const Late = ({ children, tone = "amber" }: { children: React.ReactNode; tone?: "amber" | "red" }) => (
  <StatusDot tone={tone === "red" ? "error" : "warning"} className={tone === "red" ? "text-danger" : "text-amber"}>{children}</StatusDot>
)
const None = () => <span data-empty className="text-subtle">—</span>
const SUIT: Record<string, string> = { "Genoeg data": "Te weinig data", "Pagina oud genoeg": "Pagina te jong", "Zoekwoord en doelpagina kloppen": "Doelpagina klopt niet", "Stabiele nulmeting": "Onrustige nulmeting", "Eén herkenbare verandering": "Overlap", "Resultaat is meetbaar": "Niet meetbaar" }

// ── SEO ────────────────────────────────────────────────────────────────────

function UnitDetail({ u, task, byKey, openTask, hit }: { u: Unit; task?: Task; byKey: Map<string, Task>; openTask: (k: string) => void; hit: (e: Experiment) => boolean }) {
  const e = u.members[0]
  if (u.members.length === 1) {
    return (
      <Tabs defaultValue="uitslag">
        <TabsList><TabsTrigger value="uitslag">Uitslag</TabsTrigger><TabsTrigger value="verloop">Verloop</TabsTrigger><TabsTrigger value="opzet">Opzet en controle</TabsTrigger></TabsList>
        <TabsContent value="uitslag"><MeasurementReport e={e} /></TabsContent>
        <TabsContent value="verloop"><MeasureTimeline e={e} /></TabsContent>
        <TabsContent value="opzet"><ExpDetail e={e} task={task} openTask={openTask} /></TabsContent>
      </Tabs>
    )
  }
  const sig = unitSignal(u)
  type P = { m: Experiment; t?: Task }
  const points: P[] = [...u.members].sort((x, y) => Number(hit(y)) - Number(hit(x))).map(m => ({ m, t: byKey.get(m.advice_key) }))
  const cols: ColumnDef<P, any>[] = [
    { id: "punt", header: "Meetpunt", cell: ({ row: { original: { m, t } } }) => {
      const url = pagesOf(m)[0] || null, name = placeOf(url) || pointName(m, t) || subjectOf(m, t)
      return <span className="flex flex-col">{t ? <button type="button" className="link-btn text-left" onClick={ev => { ev.stopPropagation(); openTask(t.key) }}>{name}</button> : <b className="font-semibold">{name}</b>}{url && <span className="text-xs text-subtle break-all">{url}</span>}</span>
    } },
    { id: "signaal", header: "Signaal", cell: ({ row: { original: { m } } }) => { const rep = latestReport(m); return rep ? <StatusDot tone={SIGNAL[rep.effect].tone}>{SIGNAL[rep.effect].label}</StatusDot> : <StatusDot tone={STATUS[statusOf(m)].tone}>{STATUS[statusOf(m)].label}</StatusDot> } },
    { id: "laatste", header: "Laatste meting", meta: { priority: 2, label: "Laatste meting" }, cell: ({ row: { original: { m } } }) => {
      const rep = latestReport(m)
      if (!rep) { const n = nextMeasurement(m as any); return <span className="text-subtle">{n ? `dag ${n.days}: ${dateShort(n.date)}` : "—"}</span> }
      const g = (k: string) => rep.rows.find(r => r.key === k)
      const tr = (r?: { better: boolean | null }) => (!r ? null : r.better === null ? "gelijk" : r.better ? "beter" : "slechter") as Trend | null
      return <span className="tabular-nums"><TrendValue t={tr(g("clicks"))}>{num(g("clicks")?.after)} kl.</TrendValue> · <TrendValue t={tr(g("impressions"))}>{num(g("impressions")?.after)} vert.</TrendValue> · <TrendValue t={tr(g("position"))}>pos. {pos(g("position")?.after)}</TrendValue> <span className="text-subtle">(dag {rep.day})</span></span>
    } },
    { id: "nul", header: "Nulmeting", meta: { priority: 3, label: "Nulmeting" }, cell: ({ row: { original: { m } } }) => { const b = m.baseline || {}; const bp = b.targetPage ? b.pairPosition : b.position; return <span className="tabular-nums text-muted">{num(b.clicks ?? 0)} kl. · {num(b.impressions ?? 0)} vert. · {typeof bp === "number" ? `pos. ${pos(bp)}` : "pos. —"}</span> } },
    { id: "zoekwoord", header: "Zoekwoord", meta: { priority: 3, label: "Zoekwoord" }, cell: ({ row: { original: { m } } }) => (m.query ? `"${m.query}"` : <None />) },
  ]
  return (
    <Tabs defaultValue="uitslag">
      <TabsList><TabsTrigger value="uitslag">Uitslag per meetpunt</TabsTrigger><TabsTrigger value="verloop">Verloop</TabsTrigger><TabsTrigger value="opzet">Opzet</TabsTrigger></TabsList>
      <TabsContent value="uitslag" className="flex flex-col gap-3">
        {sig
          ? <p className="text-[13px]"><b>Experiment als geheel: {SIGNAL[sig.overall].label.toLowerCase()}</b> ({sig.text}, {sig.measured} van {u.members.length} meetpunten gemeten). <b>Vervolgadvies: {ADVICE[sig.advice]}.</b></p>
          : <p className="text-[13px] text-subtle">Nog geen beoordeling; de eerste volgt na 14 dagen.</p>}
        <DataTable label="Meetpunten" data={points} columns={cols} getRowId={p => p.m.id} rowClassName={p => (hit(p.m) ? "bg-accent-soft/60" : undefined)} />
      </TabsContent>
      <TabsContent value="verloop"><MeasureTimeline e={e} members={u.members} /></TabsContent>
      <TabsContent value="opzet" className="flex flex-col gap-3">
        <FamilyRename u={u} />
        <ExperimentFacts e={e} pages={[...new Set(u.members.flatMap(pagesOf))]} />
        <p className="text-xs text-subtle">Elk meetpunt houdt zijn eigen aangepaste URL, zoekwoord, nulmeting (28 dagen vóór), datum en metingen. Bij het leren en de nauwkeurigheid telt de familie als één experiment.</p>
      </TabsContent>
    </Tabs>
  )
}

function SeoTab() {
  const router = useRouter()
  const params = useSearchParams()
  const kind = (["experiment", "meting", "validatie"].includes(params.get("soort") || "") ? params.get("soort") : "alle") as ExpKind | "alle"
  const filter = (EXP_FILTERS.some(f => f.id === params.get("filter")) ? params.get("filter") : "alle") as ExpFilter | "alle"
  const go = (soort: string, f: string) => { const q = new URLSearchParams(); if (soort !== "alle") q.set("soort", soort); if (f !== "alle") q.set("filter", f); router.replace(`/experimenten${q.size ? `?${q}` : ""}`, { scroll: false }) }
  const { loading, experiments, tasks, openTask } = useWorkspace()
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [q, setQ] = useState(() => params.get("q") || "")
  const fresh = useNewMeasurements()
  const byKey = useMemo(() => new Map(tasks.map(t => [t.key, t])), [tasks])
  const units = useMemo(() => unitsOf(experiments), [experiments])
  const facts = useMemo(() => new Map(units.map(u => [u.id, unitFacts(u.members)])), [units])
  const inKind = kind === "alle" ? units : units.filter(u => u.kind === kind)
  const count = (f: ExpFilter) => inKind.filter(u => facts.get(u.id)!.flags.has(f)).length
  const needle = normalize(q).replace(/[-/]/g, " ").trim()
  const hit = (e: Experiment) => !!needle && searchText(e, byKey.get(e.advice_key)).includes(needle)
  const searching = needle.length >= 2
  const shown = searching ? units.filter(u => u.members.some(hit)) : inKind.filter(u => filter === "alle" || facts.get(u.id)!.flags.has(filter))
  const newKeysOf = (u: Unit) => fresh.keysFor("exp", u.members.map(m => m.id))
  const toggle = (id: string, u: Unit) => { setOpen(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n }); fresh.markSeen(newKeysOf(u)) }

  const columns = useMemo<ColumnDef<Unit, any>[]>(() => [
    { id: "titel", header: "Verandering", cell: ({ row: { original: u } }) => {
      const e = u.members[0], ps = unitPages(u), qs = unitQueries(u)
      return (
        <span className="flex flex-col gap-0.5">
          <b className="font-semibold text-heading">{u.title || subjectOf(e, byKey.get(e.advice_key))}</b>
          <span className="text-xs text-subtle">
            {u.members.length > 1 ? `${u.members.length} meetpunten · ` : ps.length > 0 && u.title ? `${ps[0]} · ` : ""}
            {u.title && qs.length > 1 ? `${qs.length} zoekwoorden · ` : ""}<span className="whitespace-nowrap">aangepast {dateShort(e.changed_at)}</span>
          </span>
        </span>
      )
    } },
    { id: "status", header: "Status", meta: { label: "Status", phone: "compact", className: "w-[30%] @[760px]:w-[200px]" }, cell: ({ row: { original: u } }) => { const st = STATUS[unitStatus(u)]; return <StatusDot tone={st.tone}>{st.label}</StatusDot> } },
    { id: "resultaat", header: "Laatste resultaat", meta: { priority: 2, label: "Laatste resultaat", className: "w-[170px]" }, cell: ({ row: { original: u } }) => {
      const sig = unitSignal(u), f = facts.get(u.id)!, o = unitOutcome(u)
      if (sig) { const t = sig.overall === "positief" ? "beter" : sig.overall === "negatief" ? "slechter" : null; return <span><TrendValue t={t} vs="de nulmeting"><b className="font-semibold">{SIGNAL[sig.overall].label}</b></TrendValue>{f.lastDay && <span className="whitespace-nowrap text-subtle"> · dag {f.lastDay}</span>}</span> }
      return o ? <span>{OUTCOME_META[o]?.label || "Afgerond"}</span> : <span className="text-subtle">nog geen meting</span>
    } },
    { id: "volgende", header: "Volgende meting", meta: { priority: 2, label: "Volgende meting", className: "w-[140px]" }, cell: ({ row: { original: u } }) => {
      const n = unitNext(u)
      return n ? <span className="whitespace-nowrap tabular-nums">{dateShort(n.date)} <span className="text-subtle">· dag {n.days}</span></span> : <span className="text-subtle">{unitOutcome(u) ? "afgerond" : "—"}</span>
    } },
    { id: "letop", header: "Let op", meta: { priority: 2, label: "Let op" }, cell: ({ row: { original: u } }) => {
      const f = facts.get(u.id)!
      if (f.late) return <Late tone="red">Meting te laat</Late>
      if (f.flags.has("beinvloed")) return <span title={f.influenced.join("; ") || undefined}><Late>Beïnvloed door een andere aanpassing</Late></span>
      if (u.members[0].suitability && !u.members[0].suitability.ok && u.kind !== "validatie") {
        // Eén korte reden, de rest in de tooltip (geen rij vol badges)
        const failed = [...new Set(u.members.flatMap(m => (m.suitability?.checks || []).filter(c => c.state === "fout").map(c => SUIT[c.label] || c.label)))]
        return failed.length ? <span title={failed.join(", ")}><Late>{failed[0]}{failed.length > 1 ? ` (+${failed.length - 1})` : ""}</Late></span> : <None />
      }
      if (f.flags.has("actie")) return <Late tone="red">Actie nodig</Late>
      return <None />
    } },
    { id: "soort", header: "Soort", meta: { priority: 3, label: "Soort" }, cell: ({ row: { original: u } }) => KIND_META[u.kind].label },
    { id: "doel", header: "Doel", meta: { priority: 3, label: "Doel" }, cell: ({ row: { original: u } }) => goalOf(u.members[0].baseline?.successMetric).goal },
  ], [byKey, facts])

  if (loading) return <div className="flex flex-col gap-3"><Skeleton height={84} /><Skeleton height={240} /></div>
  if (!experiments.length) return (
    <div className="card"><EmptyState icon={<FlaskConical />} title="Nog geen experimenten"
      text="Een meting start zodra je in het zijpaneel een taak als uitgevoerd markeert. Het dashboard controleert dan of het een zuiver experiment kan zijn, legt de nulmeting vast en meet na 7, 14 en 28 dagen opnieuw."
      action={<Link href="/taken" className="btn btn-secondary btn-sm">Naar Mijn taken</Link>} /></div>
  )

  const newUnits = units.filter(u => newKeysOf(u).length).length
  const stats: Stat[] = MAIN.map(f => ({ id: f, label: label(f), value: count(f), tone: count(f) ? TONE[f] : undefined }))

  return (
    <div className="flex flex-col gap-4">
      {!searching && <StatStrip label="Filter op status" stats={stats} active={MAIN.includes(filter as ExpFilter) ? filter : null} onSelect={id => go(kind, id || "alle")} />}
      <Toolbar>
        <label className="relative min-w-[240px] flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Zoek op plaats, pagina of zoekwoord" aria-label="Zoek in metingen op plaats, pagina of zoekwoord" className={cn(control, "w-full pl-9")} />
        </label>
        <select aria-label="Soort" className={control} value={kind} onChange={e => go(e.target.value, filter)}>
          <option value="alle">Alle soorten ({units.length})</option>
          {(["experiment", "meting", "validatie"] as ExpKind[]).map(k => <option key={k} value={k}>{KIND_META[k].plural} ({units.filter(u => u.kind === k).length})</option>)}
        </select>
        <MoreFilter value={filter} onChange={f => go(kind, f)} count={count} />
        {filter !== "alle" && !searching && <button type="button" className="text-[13px] font-semibold text-accent hover:underline" onClick={() => go(kind, "alle")}>Filter wissen</button>}
        <InfoTip label="Hoe meten we?" content={<>Experiment: onzekere aanpassing met genoeg data. Meting: volgen zonder oordeel. Validatie: controleren of een technische oplossing werkt. Na 7 dagen kijken we of Google opnieuw langskwam, na 14 dagen volgt een voorlopig oordeel, na 28 dagen de eindmeting (56 bij te weinig data). Vergeleken worden even lange perioden vóór en na.</>} />
      </Toolbar>
      {searching
        ? <p className="text-[13px] text-muted">{shown.length ? `${shown.length} ${shown.length === 1 ? "resultaat" : "resultaten"} voor "${q.trim()}", alle soorten.` : `Geen metingen gevonden voor "${q.trim()}".`}</p>
        : filter !== "alle" ? <p className="text-[13px] text-muted">{text(filter)}</p> : <NewNote n={newUnits} what={newUnits === 1 ? "meting" : "metingen"} />}
      {shown.length > 0 ? (
        <div>
          <DataTable label="Experimenten" data={shown} columns={columns} getRowId={u => u.id}
            open={new Set(shown.filter(u => open.has(u.id) !== (searching && u.members.length > 1)).map(u => u.id))}
            onToggle={toggle}
            rowClassName={u => (newKeysOf(u).length ? newRow : undefined)}
            rowMarker={u => (newKeysOf(u).length ? <span className="mb-1"><span className="new-measure">Nieuwe meting</span></span> : null)}
            renderDetail={u => <UnitDetail u={u} task={byKey.get(u.members[0].advice_key)} byKey={byKey} openTask={openTask} hit={hit} />} />
          <Legend />
        </div>
      ) : !searching && <p className="rounded-panel border border-line bg-card px-5 py-4 text-[13px] text-muted">Niets in deze selectie.</p>}
      {(kind === "experiment" || kind === "alle") && filter === "alle" && !searching && (
        <div className="mt-4 flex flex-col gap-4"><AccuracyCard /><Learned experiments={experiments} /></div>
      )}
    </div>
  )
}

// ── Content ────────────────────────────────────────────────────────────────

function ContentTab() {
  const { ideas, error } = useContentIdeas()
  const [type, setType] = useState<ContentType | "alle">("alle")
  const [cf, setCf] = useState<ExpFilter | "alle">("alle")
  const [open, setOpen] = useState<Set<string>>(new Set())
  const fresh = useNewMeasurements()
  const all = useMemo(() => (ideas || []).filter(i => i.status === "gepubliceerd" && i.published_at)
    .sort((a, b) => (b.published_at! < a.published_at! ? -1 : b.published_at! > a.published_at! ? 1 : 0)), [ideas])
  const facts = useMemo(() => new Map(all.map(i => [i.id, contentFacts(i, ideas || [])])), [all, ideas])
  const byType = type === "alle" ? all : all.filter(i => contentTypeOf(i) === type)
  const count = (f: ExpFilter) => byType.filter(i => facts.get(i.id)!.flags.has(f)).length
  const shown = cf === "alle" ? byType : byType.filter(i => facts.get(i.id)!.flags.has(cf))
  const newKeysOf = (i: ContentIdea) => [...fresh.keysFor("content", [i.id]), ...fresh.keysFor("update", [i.id])]
  const toggle = (id: string, i: ContentIdea) => { setOpen(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n }); fresh.markSeen(newKeysOf(i)) }

  const columns = useMemo<ColumnDef<ContentIdea, any>[]>(() => [
    { id: "titel", header: "Content", cell: ({ row: { original: i } }) => (
      <span className="flex flex-col gap-0.5">
        <b className="font-semibold text-heading">{i.title}</b>
        <span className="text-xs text-subtle">{contentTypeLabel(i)} · <span className="whitespace-nowrap">{i.advice === "bijwerken" ? "aangepast" : "gepubliceerd"} {dateShort(i.published_at!)}</span></span>
      </span>
    ) },
    { id: "status", header: "Status", meta: { label: "Status", phone: "compact", className: "w-[30%] @[760px]:w-[190px]" }, cell: ({ row: { original: i } }) => { const f = facts.get(i.id)!; return <StatusDot tone={f.status.tone}>{f.status.label}</StatusDot> } },
    { id: "resultaat", header: "Laatste resultaat", meta: { priority: 2, label: "Laatste resultaat" }, cell: ({ row: { original: i } }) => {
      const f = facts.get(i.id)!
      return f.last ? <TrendValue t={f.status.tone === "success" ? "beter" : f.status.tone === "error" ? "slechter" : null} vs="het doel">{f.last}</TrendValue> : <span className="text-subtle">nog geen meting</span>
    } },
    { id: "volgende", header: "Volgende meting", meta: { priority: 2, label: "Volgende meting", className: "w-[140px]" }, cell: ({ row: { original: i } }) => {
      const f = facts.get(i.id)!
      return f.next ? <span className="whitespace-nowrap tabular-nums">{dateShort(f.next.date)} <span className="text-subtle">· dag {f.next.days}</span></span> : <span className="text-subtle">afgerond</span>
    } },
    { id: "letop", header: "Let op", meta: { priority: 2, label: "Let op" }, cell: ({ row: { original: i } }) => { const f = facts.get(i.id)!; return f.warning ? <Late tone={f.late || f.flags.has("actie") ? "red" : "amber"}>{f.warning}</Late> : <None /> } },
    { id: "doel", header: "Doel", meta: { priority: 3, label: "Doel" }, cell: ({ row: { original: i } }) => facts.get(i.id)!.goal },
  ], [facts])

  if (error) return <p className="rounded-panel border border-line bg-card px-5 py-4 text-[13px] text-muted">Contentkansen konden niet worden geladen: {error}</p>
  if (!ideas) return <div className="flex flex-col gap-3"><Skeleton height={84} /><Skeleton height={240} /></div>
  if (!all.length) return (
    <div className="card"><EmptyState icon={<Newspaper />} title="Nog geen gepubliceerde content"
      text="Zodra een artikel of contentkans als gepubliceerd wordt vastgelegd, meet het dashboard automatisch hoe het presteert: na 7, 14 en 28 dagen (56 bij het doel SEO-groei of zichtbaarheid, of bij te weinig data); een bijgewerkte pagina vóór en na de aanpassing."
      action={<Link href="/content" className="btn btn-secondary btn-sm">Naar Content</Link>} /></div>
  )
  const newItems = all.filter(i => newKeysOf(i).length).length
  const stats: Stat[] = MAIN.map(f => ({ id: f, label: label(f), value: count(f), tone: count(f) ? TONE[f] : undefined }))
  const otherKinds = [...all.filter(i => contentTypeOf(i) === "overig").reduce((m, i) => { const k = i.content_type_note?.trim() || "Niet omschreven"; m.set(k, (m.get(k) || 0) + 1); return m }, new Map<string, number>())]

  return (
    <div className="flex flex-col gap-4">
      <StatStrip label="Filter op status" stats={stats} active={MAIN.includes(cf as ExpFilter) ? cf : null} onSelect={id => setCf((id || "alle") as ExpFilter | "alle")} />
      <Toolbar>
        <select aria-label="Soort content" className={control} value={type} onChange={e => setType(e.target.value as ContentType | "alle")}>
          <option value="alle">Alle content ({all.length})</option>
          {(["artikel", "pagina", "overig"] as ContentType[]).map(t => <option key={t} value={t}>{CONTENT_TYPES[t].plural} ({all.filter(i => contentTypeOf(i) === t).length})</option>)}
        </select>
        <MoreFilter value={cf} onChange={setCf} count={count} />
        {cf !== "alle" && <button type="button" className="text-[13px] font-semibold text-accent hover:underline" onClick={() => setCf("alle")}>Filter wissen</button>}
        <InfoTip label="Hoe meten we content?" content={<>Artikelen worden gemeten tegen het doel en de succesgrens die bij publicatie zijn vastgelegd: na 7 dagen signalering, na 14 dagen een eerste beoordeling, na 28 dagen het oordeel (56 bij SEO-groei, zichtbaarheid of te weinig data). Bijgewerkte pagina&apos;s worden vóór en na de aanpassing vergeleken.{otherKinds.length ? ` Overig: ${otherKinds.map(([k, n]) => `${k} (${n})`).join(", ")}.` : ""}</>} />
      </Toolbar>
      {cf !== "alle" ? <p className="text-[13px] text-muted">{text(cf)}</p> : <NewNote n={newItems} what={newItems === 1 ? "artikel of pagina" : "artikelen of pagina's"} />}
      {shown.length > 0 ? (
        <div>
          <DataTable label="Gemeten content" data={shown} columns={columns} getRowId={i => i.id} open={open} onToggle={toggle}
            rowClassName={i => (newKeysOf(i).length ? newRow : undefined)}
            rowMarker={i => (newKeysOf(i).length ? <span className="mb-1"><span className="new-measure">Nieuwe meting</span></span> : null)}
            renderDetail={i => (
              <div className="flex flex-col gap-2">
                <p className="text-xs text-muted"><Link href={`/content/${i.id}?van=experimenten`} className="font-semibold">Open de contentkans</Link> · {i.advice === "bijwerken" ? "aangepast op" : "gepubliceerd op"} {dateLong(i.published_at!)}</p>
                <ArticleResults idea={i} all={ideas} />
              </div>
            )} />
          <Legend />
        </div>
      ) : <p className="rounded-panel border border-line bg-card px-5 py-4 text-[13px] text-muted">Niets in deze selectie.</p>}
    </div>
  )
}

// ── Pagina ─────────────────────────────────────────────────────────────────

export default function ExperimentsV2() {
  const router = useRouter()
  const params = useSearchParams()
  const tab = params.get("tab") === "content" ? "content" : "seo"
  const { loading, experiments } = useWorkspace()
  const units = useMemo(() => unitsOf(experiments), [experiments])
  const facts = useMemo(() => new Map(units.map(u => [u.id, unitFacts(u.members)])), [units])
  const action = units.filter(u => facts.get(u.id)!.flags.has("actie")).length
  const fresh = units.filter(u => facts.get(u.id)!.flags.has("nieuw")).length
  const decided = units.filter(u => u.kind === "experiment" && unitOutcome(u) && OUTCOME_META[unitOutcome(u)!].decisive).length
  const running = units.filter(u => !unitOutcome(u)).length

  return (
    <div className="v2 font-sans text-ink">
      <PageHeader title="Experimenten"
        status={loading ? null : !units.length ? { tone: "info", text: "Nog geen metingen. Ze starten zodra je een taak als uitgevoerd markeert." } : {
          tone: (action ? "attention" : "info") as StatusTone,
          text: [action ? `${action} ${action === 1 ? "vraagt" : "vragen"} actie` : "Geen actie nodig", fresh ? `${fresh} met een nieuw resultaat` : "", `${running} lopend`, decided ? `${decided} met een eindoordeel` : ""].filter(Boolean).join(" · "),
        }} />
      <Tabs value={tab} onValueChange={v => router.replace(v === "content" ? "/experimenten?tab=content" : "/experimenten", { scroll: false })} className="gap-5">
        <TabsList aria-label="SEO of content">
          <TabsTrigger value="seo">SEO</TabsTrigger>
          <TabsTrigger value="content">Content</TabsTrigger>
        </TabsList>
        <TabsContent value="seo">{tab === "seo" && <SeoTab />}</TabsContent>
        <TabsContent value="content">{tab === "content" && <ContentTab />}</TabsContent>
      </Tabs>
    </div>
  )
}
