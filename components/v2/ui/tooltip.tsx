"use client"

// shadcn/ui Tooltip (Radix): uitleg op aanvraag in plaats van lappen tekst op de pagina
import * as React from "react"
import { Tooltip as TooltipPrimitive } from "radix-ui"
import { Info } from "lucide-react"
import { cn } from "@/lib/utils"

export function Tip({ children, content, side = "top" }: { children: React.ReactNode; content: React.ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <TooltipPrimitive.Provider delayDuration={200}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content side={side} sideOffset={6} collisionPadding={12}
            className="z-[400] max-w-[320px] rounded-control bg-heading px-3 py-2 text-xs leading-relaxed text-white shadow-lg">
            {content}
            <TooltipPrimitive.Arrow className="fill-heading" />
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}

// Klein "i"-knopje met uitleg
export function InfoTip({ content, label = "Uitleg", className }: { content: React.ReactNode; label?: string; className?: string }) {
  return (
    <Tip content={content}>
      <button type="button" aria-label={label} className={cn("inline-flex size-5 cursor-help items-center justify-center rounded-full text-subtle hover:text-heading focus-visible:outline-2 focus-visible:outline-accent [&_svg]:size-4", className)}>
        <Info aria-hidden />
      </button>
    </Tip>
  )
}
