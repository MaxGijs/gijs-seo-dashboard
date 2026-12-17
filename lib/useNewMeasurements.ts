"use client"
// Markering bij Experimenten: welke metingen heeft deze gebruiker nog niet bekeken?
// - notable: een echte uitslag (eindoordeel of duidelijk positief/negatief signaal) → groene rij
// - de rest (tussenmeting zonder oordeel) → alleen een rustig labeltje
// Openklappen van een rij markeert die metingen als bekeken; markAll doet dat voor alles in één keer.
import { useCallback, useEffect, useState } from "react"

type Prefix = "exp" | "content" | "update"
const post = (keys: string[]) =>
  fetch("/api/experiments/news", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys, scope: "row" }) })

export function useNewMeasurements() {
  const [unseen, setUnseen] = useState<Set<string>>(new Set())
  const [notable, setNotable] = useState<Set<string>>(new Set())
  useEffect(() => {
    let stop = false
    fetch("/api/experiments/news", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(j => {
      if (stop || !j?.unseen) return
      setUnseen(new Set(j.unseen)); setNotable(new Set(j.notable || []))
    }).catch(() => {})
    return () => { stop = true }
  }, [])
  const match = (set: Set<string>, prefix: Prefix, ids: string[]) => [...set].filter(k => ids.some(id => k.startsWith(`${prefix}:${id}:`)))
  const keysFor = useCallback((prefix: Prefix, ids: string[]) => match(unseen, prefix, ids), [unseen])
  const notableFor = useCallback((prefix: Prefix, ids: string[]) => match(notable, prefix, ids), [notable])
  const drop = (keys: string[]) => {
    const f = (u: Set<string>) => { const n = new Set(u); keys.forEach(k => n.delete(k)); return n }
    setUnseen(f); setNotable(f)
  }
  const markSeen = useCallback((keys: string[]) => {
    if (!keys.length) return
    drop(keys)
    post(keys).catch(() => {})
  }, [])
  // Alles (van één soort) als gezien: in porties, de server schrijft per verzoek een beperkt aantal regels
  const markAll = useCallback(async (prefixes: Prefix[]) => {
    const keys = [...unseen].filter(k => prefixes.some(p => k.startsWith(`${p}:`)))
    if (!keys.length) return
    drop(keys)
    for (let i = 0; i < keys.length; i += 150) await post(keys.slice(i, i + 150)).catch(() => {})
  }, [unseen])
  return { unseen, keysFor, notableFor, markSeen, markAll }
}
