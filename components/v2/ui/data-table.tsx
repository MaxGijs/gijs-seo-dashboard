"use client"

// Tabel die nooit zijwaarts scrolt. Elke kolom krijgt een prioriteit:
//   1 = altijd zichtbaar, 2 = vanaf een middelbreed vlak, 3 = alleen op een breed vlak.
//   Met phone: "compact" schuift een kolom met prioriteit 1 op een telefoonbreed vlak (< 480px) ook naar
//   de compacte regel, zodat de eerste kolom daar de volle breedte krijgt.
// Wat niet past, verschijnt als korte regel onder de eerste kolom (met het kolomlabel ervoor), zodat er
// niets verloren gaat. De breedte van het vlak telt, niet die van het scherm: in een smal zijpaneel
// gedraagt de tabel zich dus als op een telefoon (container queries).
//
// Rijen kunnen uitklappen (renderDetail): de details staan direct onder de rij, over de volle breedte.

import * as React from "react"
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type Row } from "@tanstack/react-table"
import { ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> {
    priority?: 1 | 2 | 3
    align?: "left" | "right"
    label?: string          // naam in de compacte regel als de kolom verborgen is
    className?: string
    phone?: "compact"
  }
}

// Letterlijke klassen (Tailwind leest ze uit de bron)
type Level = "a" | "s" | "m" | "l"
const SHOW: Record<Level, string> = { a: "", s: "hidden @[480px]:table-cell", m: "hidden @[760px]:table-cell", l: "hidden @[1280px]:table-cell" }
const COMPACT: Record<Level, string> = { a: "", s: "@[480px]:hidden", m: "@[760px]:hidden", l: "@[1280px]:hidden" }
const MIN: Record<Level, number> = { a: 0, s: 480, m: 760, l: 1280 }
const levelOf = (m?: { priority?: 1 | 2 | 3; phone?: "compact" }): Level =>
  m?.priority === 3 ? "l" : m?.priority === 2 ? "m" : m?.phone === "compact" ? "s" : "a"

export interface DataTableProps<T> {
  data: T[]
  columns: ColumnDef<T, any>[]
  getRowId: (row: T) => string
  label: string                                   // toegankelijke naam van de tabel
  renderDetail?: (row: T) => React.ReactNode      // uitklapbare details
  open?: Set<string>
  onToggle?: (id: string, row: T) => void
  rowClassName?: (row: T) => string | undefined
  rowMarker?: (row: T) => React.ReactNode         // bijv. "Nieuwe meting", vóór de titel
  className?: string
}

export function DataTable<T>({ data, columns, getRowId, label, renderDetail, open, onToggle, rowClassName, rowMarker, className }: DataTableProps<T>) {
  const table = useReactTable({ data, columns, getRowId: r => getRowId(r), getCoreRowModel: getCoreRowModel() })
  const cols = table.getAllLeafColumns()
  // Breedte van het vlak: bepaalt hoeveel kolommen er zichtbaar zijn (voor de colspan van de details;
  // een te grote colspan maakt in een vaste tabelindeling ruimte voor verborgen kolommen)
  const box = React.useRef<HTMLDivElement>(null)
  const [width, setWidth] = React.useState(0)
  React.useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const visible = cols.filter(c => width >= MIN[levelOf(c.columnDef.meta)]).length
  const hiddenCols = cols.filter(c => levelOf(c.columnDef.meta) !== "a" && c.columnDef.meta?.label)

  const compact = (row: Row<T>) => (
    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted">
      {hiddenCols.map(c => {
        const cell = row.getAllCells().find(x => x.column.id === c.id)!
        // Lege waarden (data-empty) laten we in de compacte regel weg: "Let op: —" zegt niets
        return (
          <span key={c.id} className={cn(COMPACT[levelOf(c.columnDef.meta)], "[&:has([data-empty])]:hidden [&:has([data-compact-skip])]:hidden")}>
            <span className="text-subtle">{c.columnDef.meta!.label}: </span>{flexRender(c.columnDef.cell, cell.getContext())}
          </span>
        )
      })}
    </div>
  )

  return (
    <div ref={box} className={cn("@container rounded-panel border border-line bg-card", className)}>
      <table className="w-full table-fixed border-collapse text-[13px]" aria-label={label}>
        <thead>
          {table.getHeaderGroups().map(hg => (
            <tr key={hg.id} className="border-b border-line">
              {hg.headers.map((h, i) => {
                const m = h.column.columnDef.meta || {}
                return (
                  <th key={h.id} scope="col" className={cn("px-4 py-2.5 text-left text-xs font-semibold text-subtle", m.align === "right" && "text-right", SHOW[levelOf(m)], i === 0 && "@[480px]:w-[46%] @[760px]:w-[36%] @[1280px]:w-[30%]", m.className)}>
                    {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                  </th>
                )
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map(row => {
            const id = row.id, isOpen = !!open?.has(id)
            return (
              <React.Fragment key={id}>
                <tr className={cn("border-b border-line-soft align-top transition-colors last:border-0 hover:bg-canvas/70", isOpen && "bg-canvas/70", rowClassName?.(row.original))}>
                  {row.getVisibleCells().map((cell, i) => {
                    const m = cell.column.columnDef.meta || {}
                    const content = flexRender(cell.column.columnDef.cell, cell.getContext())
                    if (i === 0) {
                      const inner = (
                        <span className="flex min-w-0 flex-col">
                          {rowMarker?.(row.original)}
                          <span className="min-w-0 break-words">{content}</span>
                          {hiddenCols.length > 0 && compact(row)}
                        </span>
                      )
                      return (
                        <th key={cell.id} scope="row" className={cn("px-4 py-3 text-left font-normal", m.className)}>
                          {renderDetail ? (
                            <button type="button" className="flex w-full items-start gap-2 text-left focus-visible:outline-2 focus-visible:outline-accent" aria-expanded={isOpen} aria-controls={`dt-${id}`} onClick={() => onToggle?.(id, row.original)}>
                              <ChevronRight aria-hidden className={cn("mt-0.5 size-4 shrink-0 text-subtle transition-transform", isOpen && "rotate-90")} />
                              {inner}
                            </button>
                          ) : inner}
                        </th>
                      )
                    }
                    return <td key={cell.id} className={cn("px-4 py-3", m.align === "right" && "text-right tabular-nums", SHOW[levelOf(m)], m.className)}>{content}</td>
                  })}
                </tr>
                {renderDetail && isOpen && (
                  <tr id={`dt-${id}`} className="border-b border-line-soft last:border-0">
                    <td colSpan={visible || 1} className="bg-canvas/40 px-4 pt-1 pb-5 @[760px]:px-10">{renderDetail(row.original)}</td>
                  </tr>
                )}
              </React.Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
