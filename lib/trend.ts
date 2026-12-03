// Is een cijfer beter of slechter dan het vergelijkingspunt (nulmeting, ervóór, succesgrens)?
// Groen = beter, rood = slechter. Verschillen binnen de meetruis blijven neutraal (grijs/zwart):
// aantallen minstens 3% én minstens 1 verschil, posities minstens 0,1, percentages minstens 0,05 procentpunt.
export type Trend = "beter" | "slechter" | "gelijk"
export type TrendUnit = "aantal" | "positie" | "pct"

export function trend(before: number | null | undefined, after: number | null | undefined, unit: TrendUnit = "aantal"): Trend | null {
  if (before === null || before === undefined || after === null || after === undefined || !isFinite(before) || !isFinite(after)) return null
  const d = after - before
  const noise = unit === "positie" ? 0.1 : unit === "pct" ? 0.0005 : Math.max(1, Math.abs(before) * 0.03)
  if (Math.abs(d) < noise) return "gelijk"
  return (unit === "positie" ? d < 0 : d > 0) ? "beter" : "slechter"
}

// Ten opzichte van een doel: haalt het cijfer de grens?
export const versusGoal = (value: number | null | undefined, threshold: number | null | undefined): Trend | null =>
  value === null || value === undefined || threshold === null || threshold === undefined ? null : value >= threshold ? "beter" : "slechter"

export const TREND_CLASS: Record<Trend, string> = { beter: "delta-up", slechter: "delta-down", gelijk: "" }
