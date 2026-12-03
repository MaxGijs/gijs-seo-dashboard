import { NextResponse } from "next/server"

// Welke versie van het dashboard draait er nu? De browser vergelijkt dit met de versie waarmee de pagina
// werd geopend; is er intussen een nieuwe versie live gezet, dan verschijnt de knop "Nieuwe versie".
// Alleen de commit (de code is openbaar), geen gegevens.
export const dynamic = "force-dynamic"

export function GET() {
  const version = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "lokaal"
  return NextResponse.json({ version: version.slice(0, 12) }, { headers: { "Cache-Control": "no-store" } })
}
