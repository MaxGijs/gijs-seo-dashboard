"use client"

// Rij kerncijfers als één vlak met scheidingslijnen (geen losse kaarten). Een cijfer kan ook een filter zijn:
// klikken selecteert het, nogmaals klikken zet het filter uit.
import * as React from "react"
import { cn } from "@/lib/utils"

export type StatTone = "neutral" | "attention" | "good" | "problem"
const DOT: Record<StatTone, string> = { neutral: "bg-subtle", attention: "bg-amber", good: "bg-accent", problem: "bg-danger" }

export interface Stat { id: string; label: string; value: React.ReactNode; tone?: StatTone; hint?: string }

export function StatStrip({ stats, active, onSelect, label }: { stats: Stat[]; active?: string | null; onSelect?: (id: string | null) => void; label: string }) {
  return (
    <div role={onSelect ? "group" : undefined} aria-label={label}
      className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-px overflow-hidden rounded-panel border border-line bg-line-soft">
      {stats.map(s => {
        const on = active === s.id
        const body = (
          <>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              {s.tone && s.tone !== "neutral" && <span aria-hidden className={cn("size-2 rounded-full", DOT[s.tone])} />}
              {s.label}
            </span>
            <span className="mt-1 text-[22px] font-bold leading-none tabular-nums text-heading">{s.value}</span>
            {s.hint && <span className="mt-1.5 text-xs text-subtle">{s.hint}</span>}
          </>
        )
        return onSelect ? (
          <button key={s.id} type="button" aria-pressed={on} onClick={() => onSelect(on ? null : s.id)}
            className={cn("flex cursor-pointer flex-col items-start bg-card px-5 py-4 text-left transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent", on && "bg-accent-soft shadow-[inset_0_-2px_0_var(--accent-700)]")}>
            {body}
          </button>
        ) : <div key={s.id} className="flex flex-col items-start bg-card px-5 py-4">{body}</div>
      })}
    </div>
  )
}
