// Een cijfer in groen (beter) of rood (slechter) t.o.v. een vergelijkingspunt. Kleur is nooit de enige
// drager: de tooltip en tekst voor schermlezers zeggen het ook.
import type { ReactNode } from "react"
import { TREND_CLASS, type Trend } from "@/lib/trend"

export function TrendValue({ t, vs = "de nulmeting", children }: { t: Trend | null; vs?: string; children: ReactNode }) {
  if (!t || t === "gelijk") return <>{children}</>
  const word = t === "beter" ? "beter" : "slechter"
  return <span className={TREND_CLASS[t]} title={`${word} dan ${vs}`}>{children}<span className="sr-only"> ({word} dan {vs})</span></span>
}
