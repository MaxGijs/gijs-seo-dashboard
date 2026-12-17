// Verschil met de vorige meting, naast de waarde zelf: "3" met daaronder "+1 t.o.v. dag 7".
// Positie: lager is beter. Gelijk blijft grijs ("±0"); bij een afgeronde waarde van nul ook.
import { num, pos } from "../format"

export type DeltaKind = "count" | "dec1" | "position" | "sec"

export interface StepDelta { d: number; text: string; better: boolean | null }

export function stepDelta(cur: number | null | undefined, prev: number | null | undefined, kind: DeltaKind = "count"): StepDelta | null {
  if (cur === null || cur === undefined || prev === null || prev === undefined || !Number.isFinite(cur) || !Number.isFinite(prev)) return null
  const raw = cur - prev
  const d = kind === "count" || kind === "sec" ? Math.round(raw) : Math.round(raw * 10) / 10
  if (d === 0) return { d: 0, text: "±0", better: null }
  const abs = Math.abs(d)
  const body = kind === "position" ? pos(abs) : kind === "dec1" ? num(abs, 1) : kind === "sec" ? `${num(abs)} s` : num(abs)
  return { d, text: `${d > 0 ? "+" : "−"}${body}`, better: kind === "position" ? d < 0 : d > 0 }
}
