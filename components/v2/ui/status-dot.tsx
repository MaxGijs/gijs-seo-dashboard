// Status in een tabel: gekleurde stip + tekst, zonder pil. Breekt netjes af over twee regels
// (de stip blijft bij de eerste regel) en is rustiger dan een rij gekleurde badges.
import * as React from "react"
import { cn } from "@/lib/utils"

export type DotTone = "success" | "error" | "warning" | "info" | "neutral" | "attention"
const DOT: Record<DotTone, string> = {
  success: "bg-accent", error: "bg-danger", warning: "bg-amber", attention: "bg-amber", info: "bg-subtle", neutral: "bg-subtle",
}
const TEXT: Record<DotTone, string> = {
  success: "text-ink", error: "text-danger", warning: "text-ink", attention: "text-ink", info: "text-ink", neutral: "text-ink",
}

export function StatusDot({ tone = "neutral", children, title, className }: { tone?: DotTone | string; children: React.ReactNode; title?: string; className?: string }) {
  const t = (tone in DOT ? tone : "neutral") as DotTone
  return (
    <span title={title} className={cn("inline-flex items-baseline gap-2 leading-snug", TEXT[t], className)}>
      <span aria-hidden className={cn("relative top-[-1px] size-2 shrink-0 self-center rounded-full", DOT[t])} />
      <span>{children}</span>
    </span>
  )
}
