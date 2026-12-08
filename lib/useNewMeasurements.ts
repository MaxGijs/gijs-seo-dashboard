"use client"
// Groene markering bij Experimenten: welke metingen heeft deze gebruiker nog niet bekeken?
// Openklappen van een rij markeert die metingen als bekeken (de markering verdwijnt dan).
import { useCallback, useEffect, useState } from "react"

export function useNewMeasurements() {
  const [unseen, setUnseen] = useState<Set<string>>(new Set())
  useEffect(() => {
    let stop = false
    fetch("/api/experiments/news", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(j => { if (!stop && j?.unseen) setUnseen(new Set(j.unseen)) }).catch(() => {})
    return () => { stop = true }
  }, [])
  const keysFor = useCallback((prefix: "exp" | "content" | "update", ids: string[]) => [...unseen].filter(k => ids.some(id => k.startsWith(`${prefix}:${id}:`))), [unseen])
  const markSeen = useCallback((keys: string[]) => {
    if (!keys.length) return
    setUnseen(u => { const n = new Set(u); keys.forEach(k => n.delete(k)); return n })
    fetch("/api/experiments/news", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys, scope: "row" }) }).catch(() => {})
  }, [])
  return { unseen, keysFor, markSeen }
}
