import { NextResponse } from "next/server"
import { requireUser, supabaseConfigured } from "@/lib/server/guard"
import { markNewsSeen, readNews } from "@/lib/server/news"

// GET  /api/experiments/news — nieuwe metingen die deze gebruiker nog niet zag (voor de pop-up)
// POST /api/experiments/news { keys: string[] } — als gezien markeren
export const dynamic = "force-dynamic"

export async function GET() {
  const guard = await requireUser()
  if (guard.error) return guard.error
  if (!supabaseConfigured()) return NextResponse.json({ items: [], log: [], unseen: [], notable: [] })
  try {
    return NextResponse.json(await readNews(guard.session!.user!.email!), { headers: { "Cache-Control": "no-store" } })
  } catch (err: any) {
    return NextResponse.json({ items: [], log: [], unseen: [], notable: [], error: err.message }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const guard = await requireUser()
  if (guard.error) return guard.error
  if (!supabaseConfigured()) return NextResponse.json({ ok: true })
  try {
    const { keys, scope } = await request.json()
    const list = Array.isArray(keys) ? keys.filter((k): k is string => typeof k === "string" && /^(exp|content|update):[\w-]+:\d+$/.test(k)) : []
    // "popup": de pop-up is gezien (groene markering blijft); "row": de meting is opengeklapt (markering weg)
    await markNewsSeen(guard.session!.user!.email!, list, scope === "row" ? "row" : "popup")
    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
