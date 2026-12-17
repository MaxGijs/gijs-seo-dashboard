"use client"

// shadcn/ui Popover (Radix): klein paneel bij een knop, bijv. filters op een smal scherm
import * as React from "react"
import { Popover as P } from "radix-ui"
import { cn } from "@/lib/utils"

export const Popover = P.Root
export const PopoverTrigger = P.Trigger
export const PopoverClose = P.Close

export function PopoverContent({ className, align = "end", children, ...props }: React.ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content align={align} sideOffset={8} collisionPadding={12}
        className={cn("z-[400] w-[min(320px,calc(100vw-24px))] rounded-panel border border-line bg-card p-4 font-sans text-[13px] text-ink shadow-lg outline-none", className)}
        {...props}>
        {children}
      </P.Content>
    </P.Portal>
  )
}
