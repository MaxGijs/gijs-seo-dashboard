"use client"

// Experimenten in het design system (shadcn/ui + TanStack Table). Zelfde gegevens, filters en acties als
// voorheen; alleen rustiger: kerncijfers bovenaan die ook filteren, één tabel die nooit zijwaarts scrolt,
// details per meting in tabbladen (Uitslag, Verloop, Opzet) en uitleg achter een i-knopje.

import Link from "next/link"
import { useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { FlaskConical, Newspaper, Search, SlidersHorizontal } from "lucide-react"
import type { ColumnDef } from "@tanstack/react-table"
import { useWorkspace } from "@/lib/workspace"
import { useContentIdeas } from "@/lib/content/useContent"
import { CONTENT_TYPES, contentTypeLabel, contentTypeOf, type ContentType } from "@/lib/content/contentType"
import type { ContentIdea } from "@/lib/content/model"
import { ArticleResults } from "@/components/content/ContentPanel"
import type { Experiment, Task } from "@/lib/types"
import { dateLong, dateShort, normalize, num, pos } from "@/lib/format"
import { EmptyState, PageHeader, Skeleton } from "@/components/ui"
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
import { measuredPages, type MeasuredPage, type MeasureKind } from "@/lib/measuredPages"
import { DataTable } from "../ui/data-table"
import { StatStrip, type Stat } from "../ui/stat-strip"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs"
import { InfoTip } from "../ui/tooltip"
import { StatusDot } from "../ui/status-dot"
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover"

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

// Nieuw sinds je laatste bezoek. Groen alleen bij een echte uitslag; tussenmetingen zonder oordeel krijgen
// een rustig labeltje. Met één klik alles als gezien.
function NewNote({ results, other, onMarkAll }: { results: number; other: number; onMarkAll: () => void }) {
  if (!results && !other) return null
  const parts = [
    results ? `${results} ${results === 1 ? "nieuwe uitslag" : "nieuwe uitslagen"} (groen)` : "",
    other ? `${other} ${other === 1 ? "tussenmeting" : "tussenmetingen"} zonder oordeel` : "",
  ].filter(Boolean)
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink">
      <span>{parts.join(" · ")} sinds je laatste bezoek.</span>
      <button type="button" className="font-semibold text-accent hover:underline" onClick={onMarkAll}>Alles als gezien markeren</button>
    </p>
  )
}

const newRow = "bg-accent-soft/70 shadow-[inset_4px_0_0_var(--success)] hover:bg-accent-soft"
const Marker = ({ result }: { result: boolean }) => (
  <span className="mb-1">
    {result ? <span className="new-measure">Nieuwe uitslag</span>
      : <span className="inline-block rounded-full border border-line px-2 py-px text-[11px] font-semibold text-muted">Nieuwe meting</span>}
  </span>
)

// Zoeken blijft altijd zichtbaar; de keuzelijsten staan op een smal vlak achter één knop "Filters".
function Toolbar({ search, filters, active, info }: { search?: React.ReactNode; filters: React.ReactNode; active: number; info: React.ReactNode }) {
  return (
    <div className="@container">
      <div className="flex items-center gap-2">
        {search}
        <div className="hidden items-center gap-2 @[620px]:flex">{filters}</div>
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className={cn(control, "inline-flex shrink-0 items-center gap-2 @[620px]:hidden")}>
              <SlidersHorizontal aria-hidden className="size-4" />Filters
              {active > 0 && <span className="rounded-full bg-brand px-1.5 text-[11px] font-semibold text-white">{active}</span>}
            </button>
          </PopoverTrigger>
          <PopoverContent><div className="flex flex-col items-stretch gap-3 [&_select]:w-full">{filters}</div></PopoverContent>
        </Popover>
        {info}
      </div>
    </div>
  )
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
        <TabsContent value="uitslag"><MeasurementReport e={e} inRow /></TabsContent>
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
    { id: "signaal", header: "Signaal", cell: ({ row: { original: { m } } }) => { const rep = latestReport(m); return rep ? <StatusDot tone={SIGNAL[rep.effect].tone}>{SIGNAL[rep.effect].label}{rep.nuance ? <span className="text-subtle"> · {rep.nuance}</span> : null}</StatusDot> : <StatusDot tone={STATUS[statusOf(m)].tone}>{STATUS[statusOf(m)].label}</StatusDot> } },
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
  const resultOf = (u: Unit) => fresh.notableFor("exp", u.members.map(m => m.id)).length > 0
  // "Soort" alleen noemen als die afwijkt van wat het meest voorkomt (anders staat er overal "Meting")
  const usual = useMemo(() => { const c = new Map<string, number>(); units.forEach(u => c.set(u.kind, (c.get(u.kind) || 0) + 1)); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] }, [units])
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
      if (sig) {
        const t = sig.overall === "positief" ? "beter" : sig.overall === "negatief" ? "slechter" : null
        const nuance = u.members.length === 1 ? latestReport(u.members[0])?.nuance : null
        return <span><TrendValue t={t} vs="de nulmeting"><b className="font-semibold">{SIGNAL[sig.overall].label}</b></TrendValue>{f.lastDay && <span className="whitespace-nowrap text-subtle"> · dag {f.lastDay}</span>}{nuance && <span className="block text-xs text-subtle">{nuance}</span>}</span>
      }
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
    { id: "soort", header: "Soort", meta: { priority: 3, label: "Soort" }, cell: ({ row: { original: u } }) => <span data-compact-skip={u.kind === usual || undefined}>{KIND_META[u.kind].label}</span> },
    { id: "doel", header: "Doel", meta: { priority: 3, label: "Doel" }, cell: ({ row: { original: u } }) => goalOf(u.members[0].baseline?.successMetric).goal },
  ], [byKey, facts, usual])

  if (loading) return <div className="flex flex-col gap-3"><Skeleton height={84} /><Skeleton height={240} /></div>
  if (!experiments.length) return (
    <div className="card"><EmptyState icon={<FlaskConical />} title="Nog geen experimenten"
      text="Een meting start zodra je in het zijpaneel een taak als uitgevoerd markeert. Het dashboard controleert dan of het een zuiver experiment kan zijn, legt de nulmeting vast en meet na 7, 14 en 28 dagen opnieuw."
      action={<Link href="/taken" className="btn btn-secondary btn-sm">Naar Mijn taken</Link>} /></div>
  )

  const newResults = units.filter(resultOf).length
  const newOther = units.filter(u => newKeysOf(u).length && !resultOf(u)).length
  const active = (kind !== "alle" ? 1 : 0) + (MORE.includes(filter as ExpFilter) ? 1 : 0)
  const stats: Stat[] = MAIN.map(f => ({ id: f, label: label(f), value: count(f), tone: count(f) ? TONE[f] : undefined }))

  return (
    <div className="flex flex-col gap-4">
      {!searching && <StatStrip label="Filter op status" stats={stats} active={MAIN.includes(filter as ExpFilter) ? filter : null} onSelect={id => go(kind, id || "alle")} />}
      <Toolbar active={active}
        search={
          <label className="relative min-w-0 flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
            <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Zoek in metingen" aria-label="Zoek in metingen op plaats, pagina of zoekwoord" className={cn(control, "w-full pl-9")} />
          </label>
        }
        filters={<>
          <select aria-label="Soort" className={control} value={kind} onChange={e => go(e.target.value, filter)}>
            <option value="alle">Alle soorten ({units.length})</option>
            {(["experiment", "meting", "validatie"] as ExpKind[]).map(k => <option key={k} value={k}>{KIND_META[k].plural} ({units.filter(u => u.kind === k).length})</option>)}
          </select>
          <MoreFilter value={filter} onChange={f => go(kind, f)} count={count} />
          {(filter !== "alle" || kind !== "alle") && !searching && <button type="button" className="text-left text-[13px] font-semibold whitespace-nowrap text-accent hover:underline" onClick={() => go("alle", "alle")}>Filters wissen</button>}
        </>}
        info={<InfoTip label="Hoe meten we?" content={<>Experiment: onzekere aanpassing met genoeg data. Meting: volgen zonder oordeel. Validatie: controleren of een technische oplossing werkt. Na 7 dagen kijken we of Google opnieuw langskwam, na 14 dagen volgt een voorlopig oordeel, na 28 dagen de eindmeting (56 bij te weinig data). Vergeleken worden even lange perioden vóór en na.</>} />} />
      {searching
        ? <p className="text-[13px] text-muted">{shown.length ? `${shown.length} ${shown.length === 1 ? "resultaat" : "resultaten"} voor "${q.trim()}", alle soorten.` : `Geen metingen gevonden voor "${q.trim()}".`}</p>
        : filter !== "alle" ? <p className="text-[13px] text-muted">{text(filter)}</p> : <NewNote results={newResults} other={newOther} onMarkAll={() => fresh.markAll(["exp"])} />}
      {shown.length > 0 ? (
        <div>
          <DataTable label="Experimenten" data={shown} columns={columns} getRowId={u => u.id}
            open={new Set(shown.filter(u => open.has(u.id) !== (searching && u.members.length > 1)).map(u => u.id))}
            onToggle={toggle}
            rowClassName={u => (resultOf(u) ? newRow : undefined)}
            rowMarker={u => (newKeysOf(u).length ? <Marker result={resultOf(u)} /> : null)}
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
  const resultOf = (i: ContentIdea) => fresh.notableFor("content", [i.id]).length + fresh.notableFor("update", [i.id]).length > 0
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
  const newResults = all.filter(resultOf).length
  const newOther = all.filter(i => newKeysOf(i).length && !resultOf(i)).length
  const active = (type !== "alle" ? 1 : 0) + (MORE.includes(cf as ExpFilter) ? 1 : 0)
  const stats: Stat[] = MAIN.map(f => ({ id: f, label: label(f), value: count(f), tone: count(f) ? TONE[f] : undefined }))
  const otherKinds = [...all.filter(i => contentTypeOf(i) === "overig").reduce((m, i) => { const k = i.content_type_note?.trim() || "Niet omschreven"; m.set(k, (m.get(k) || 0) + 1); return m }, new Map<string, number>())]

  return (
    <div className="flex flex-col gap-4">
      <StatStrip label="Filter op status" stats={stats} active={MAIN.includes(cf as ExpFilter) ? cf : null} onSelect={id => setCf((id || "alle") as ExpFilter | "alle")} />
      <Toolbar active={active}
        filters={<>
          <select aria-label="Soort content" className={control} value={type} onChange={e => setType(e.target.value as ContentType | "alle")}>
            <option value="alle">Alle content ({all.length})</option>
            {(["artikel", "pagina", "overig"] as ContentType[]).map(t => <option key={t} value={t}>{CONTENT_TYPES[t].plural} ({all.filter(i => contentTypeOf(i) === t).length})</option>)}
          </select>
          <MoreFilter value={cf} onChange={setCf} count={count} />
          {(cf !== "alle" || type !== "alle") && <button type="button" className="text-left text-[13px] font-semibold whitespace-nowrap text-accent hover:underline" onClick={() => { setCf("alle"); setType("alle") }}>Filters wissen</button>}
        </>}
        info={<InfoTip label="Hoe meten we content?" content={<>Artikelen worden gemeten tegen het doel en de succesgrens die bij publicatie zijn vastgelegd: na 7 dagen signalering, na 14 dagen een eerste beoordeling, na 28 dagen het oordeel (56 bij SEO-groei, zichtbaarheid of te weinig data). Bijgewerkte pagina&apos;s worden vóór en na de aanpassing vergeleken.{otherKinds.length ? ` Overig: ${otherKinds.map(([k, n]) => `${k} (${n})`).join(", ")}.` : ""}</>} />} />
      {cf !== "alle" ? <p className="text-[13px] text-muted">{text(cf)}</p> : <NewNote results={newResults} other={newOther} onMarkAll={() => fresh.markAll(["content", "update"])} />}
      {shown.length > 0 ? (
        <div>
          <DataTable label="Gemeten content" data={shown} columns={columns} getRowId={i => i.id} open={open} onToggle={toggle}
            rowClassName={i => (resultOf(i) ? newRow : undefined)}
            rowMarker={i => (newKeysOf(i).length ? <Marker result={resultOf(i)} /> : null)}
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

// ── Pagina's in meting ─────────────────────────────────────────────────────

const KIND_TXT: Record<MeasureKind, string> = { seo: "SEO-meting", pagina: "Bijgewerkte pagina", artikel: "Nieuw artikel" }

function PagesTab() {
  const { loading, experiments, contentTries } = useWorkspace()
  const { ideas } = useContentIdeas()
  const [q, setQ] = useState("")
  const rows = useMemo(() => measuredPages(experiments, contentTries, ideas || []), [experiments, contentTries, ideas])
  const n = normalize(q).trim()
  const shown = n ? rows.filter(r => normalize(`${r.page} ${r.items.map(i => i.title).join(" ")}`).includes(n)) : rows
  const blocked = rows.filter(r => r.blockedUntil).length
  const columns = useMemo<ColumnDef<MeasuredPage, any>[]>(() => [
    { id: "pagina", header: "Pagina", cell: ({ row: { original: r } }) => (
      <span className="flex flex-col gap-0.5">
        <b className="font-semibold break-all text-heading">{r.page}</b>
        {placeOf(r.page) && <span className="text-xs text-subtle">{placeOf(r.page)}</span>}
      </span>
    ) },
    { id: "wat", header: "Wat wordt gemeten", meta: { label: "Wat wordt gemeten", phone: "compact", className: "w-[38%]" }, cell: ({ row: { original: r } }) => (
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {r.items.map(i => (
          <li key={i.key} className="flex flex-col">
            <span className="text-xs font-semibold text-muted">{KIND_TXT[i.kind]} <span className="font-normal text-subtle">· sinds {dateShort(i.since)}</span></span>
            <span className="line-clamp-2">{i.title}</span>
          </li>
        ))}
      </ul>
    ) },
    { id: "volgende", header: "Volgende meting", meta: { priority: 2, label: "Volgende meting", className: "w-[130px]" }, cell: ({ row: { original: r } }) => (r.next ? <span className="whitespace-nowrap tabular-nums">{dateShort(r.next)}</span> : <None />) },
    { id: "klaar", header: "Meting klaar rond", meta: { priority: 2, label: "Klaar rond", className: "w-[200px]" }, cell: ({ row: { original: r } }) => (
      <span className="flex flex-col">
        <span className="whitespace-nowrap tabular-nums">{dateShort(r.end)}</span>
        {r.blockedUntil && <span className="text-xs text-subtle">{r.blockedUntil === r.end ? "Nieuwe SEO-kans pas daarna" : `Nieuwe SEO-kans na ${dateShort(r.blockedUntil)}`}</span>}
      </span>
    ) },
  ], [])
  if (loading) return <div className="flex flex-col gap-3"><Skeleton height={84} /><Skeleton height={240} /></div>
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Zoek een pagina" aria-label="Zoek een pagina die gemeten wordt" className={cn(control, "w-full pl-9")} />
        </label>
        <InfoTip label="Wat staat hier?" content={<>Elke pagina waarop nu een meting loopt: een SEO-aanpassing, een bijgewerkte pagina of een nieuw artikel. Zolang er een SEO- of contentmeting loopt, kun je voor die pagina geen nieuwe SEO-kans toevoegen; anders weet je niet welke aanpassing het effect gaf. Gesorteerd op wanneer de meting klaar is.</>} />
      </div>
      <p className="text-[13px] text-muted">{rows.length} {rows.length === 1 ? "pagina wordt" : "pagina's worden"} nu gemeten{blocked ? `; op ${blocked} daarvan kan voorlopig geen nieuwe SEO-kans bij` : ""}.</p>
      {shown.length ? <DataTable label="Pagina's in meting" data={shown} columns={columns} getRowId={r => r.page} />
        : <p className="rounded-panel border border-line bg-card px-5 py-4 text-[13px] text-muted">{rows.length ? `Geen pagina gevonden voor "${q.trim()}".` : "Er worden nu geen pagina's gemeten."}</p>}
    </div>
  )
}

// ── Pagina ─────────────────────────────────────────────────────────────────

export default function ExperimentsV2() {
  const router = useRouter()
  const params = useSearchParams()
  const tab = params.get("tab") === "content" ? "content" : params.get("tab") === "paginas" ? "paginas" : "seo"
  return (
    <div className="v2 font-sans text-ink">
      {/* Geen statusregel onder de titel: de kerncijfers staan direct eronder in de filterstrook */}
      <PageHeader title="Experimenten" />
      <Tabs value={tab} onValueChange={v => router.replace(v === "seo" ? "/experimenten" : `/experimenten?tab=${v}`, { scroll: false })} className="gap-5">
        <TabsList aria-label="SEO, content of pagina's">
          <TabsTrigger value="seo">SEO</TabsTrigger>
          <TabsTrigger value="content">Content</TabsTrigger>
          <TabsTrigger value="paginas">Pagina&apos;s in meting</TabsTrigger>
        </TabsList>
        <TabsContent value="seo">{tab === "seo" && <SeoTab />}</TabsContent>
        <TabsContent value="content">{tab === "content" && <ContentTab />}</TabsContent>
        <TabsContent value="paginas">{tab === "paginas" && <PagesTab />}</TabsContent>
      </Tabs>
    </div>
  )
}
