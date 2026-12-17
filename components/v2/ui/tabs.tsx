"use client"

// shadcn/ui Tabs (Radix): wisselen tussen onderdelen van hetzelfde onderwerp, zodat er nooit
// alles tegelijk open staat. Rustige onderstreping, geen gekleurde vlakken.
import * as React from "react"
import { Tabs as TabsPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"

export function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn("flex flex-col gap-3", className)} {...props} />
}
export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List data-slot="tabs-list" className={cn("flex gap-5 border-b border-line", className)} {...props} />
}
export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger data-slot="tabs-trigger"
      className={cn("-mb-px inline-flex cursor-pointer items-center gap-1.5 border-b-2 border-transparent pb-2 text-[13px] font-semibold text-muted transition-colors hover:text-heading focus-visible:outline-2 focus-visible:outline-accent data-[state=active]:border-brand data-[state=active]:text-heading", className)}
      {...props} />
  )
}
export function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={cn("outline-none", className)} {...props} />
}
