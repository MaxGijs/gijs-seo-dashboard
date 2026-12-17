import type { Metadata } from "next"
import ExperimentsV2 from "@/components/v2/experiments/ExperimentsV2"

export const metadata: Metadata = { title: "Experimenten · Gijs Intelligence" }

export default function Page() {
  return <ExperimentsV2 />
}
