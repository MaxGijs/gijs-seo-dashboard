"use client"
// Is het vlak waarin dit staat smal (zijpaneel, telefoon)? Kijkt naar de eigen breedte, niet naar het scherm.
import { useEffect, useRef, useState } from "react"

export function useNarrow<T extends HTMLElement>(limit = 640) {
  const ref = useRef<T>(null)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < limit))
    ro.observe(el)
    return () => ro.disconnect()
  }, [limit])
  return { ref, narrow }
}
