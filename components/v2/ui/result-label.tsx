// Uitkomst van een meting: gekleurde stip en tekst (wat er gebeurde), met de zekerheid er rustig onder.
// Kleur als een stoplicht (lib/effects.ts): groen, lichtgroen, geel, oranje, rood; grijs is nog geen oordeel.
import * as React from "react"
import { cn } from "@/lib/utils"
import { CERTAINTY_LABEL, RESULT, type Certainty, type ResultKey, type ResultTone } from "@/lib/effects"

const COLOR: Record<ResultTone, string> = { success: "var(--success)", progress: "var(--progress)", mixed: "var(--mixed)", warning: "var(--warning)", error: "var(--error)", neutral: "var(--grey-600)" }
const DOT: Record<ResultTone, string> = { ...COLOR, progress: "var(--progress-dot)", mixed: "var(--mixed-dot)", warning: "var(--warning-dot)", neutral: "var(--grey-400)" }

export function ResultLabel({ result, provisional = false, note, title, className }: { result: { key: ResultKey; certainty: Certainty }; provisional?: boolean; note?: React.ReactNode; title?: string; className?: string }) {
  const r = RESULT[result.key]
  return (
    <span title={title ?? r.meaning} className={cn("inline-flex items-start gap-2 leading-snug", className)}>
      <span aria-hidden className="mt-[calc((1.375em-0.5rem)/2)] size-2 shrink-0 rounded-full" style={{ background: DOT[r.tone] }} />
      <span className="flex flex-col">
        <b className="font-semibold" style={{ color: COLOR[r.tone] }}>{r.label}</b>
        <span className="text-xs text-subtle">{[provisional ? "voorlopig" : null, result.key === "geen-data" ? null : CERTAINTY_LABEL[result.certainty]].filter(Boolean).join(" · ")}{note}</span>
      </span>
    </span>
  )
}

export function ResultLegend() {
  const items: [ResultTone, string][] = [["success", "winst"], ["progress", "goed op weg, nog geen winst"], ["mixed", "geen duidelijk verschil of wisselend"], ["warning", "kan beter"], ["error", "verslechterd"], ["neutral", "nog te weinig data"]]
  return (
    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-subtle">
      {items.map(([t, l]) => <span key={t} className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full" style={{ background: DOT[t] }} />{l}</span>)}
    </p>
  )
}
