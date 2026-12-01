// Soort content die bij publicatie is vastgelegd: artikel, aangepaste pagina of overig (met wat het is).
// Bepaalt ook hoe er gemeten wordt: een aangepaste pagina (en overig op een bestaande pagina) vóór en na,
// een artikel (en overig op een nieuwe URL) tegen het doel en de succesgrens.

import { isPageUpdate } from "./update"

export type ContentType = "artikel" | "pagina" | "overig"

export const CONTENT_TYPES: Record<ContentType, { label: string; plural: string; hint: string }> = {
  artikel: { label: "Artikel", plural: "Artikelen", hint: "Nieuw artikel op een eigen URL" },
  pagina: { label: "Aangepaste pagina", plural: "Aangepaste pagina's", hint: "Bestaande pagina aangevuld of herschreven" },
  overig: { label: "Overig", plural: "Overig", hint: "Iets anders, bijvoorbeeld een FAQ-blok of landingspagina" },
}

// Suggesties voor "wat is het?" bij overig (vrij in te vullen)
export const OTHER_SUGGESTIONS = ["Veelgestelde vragen (FAQ-blok)", "Landingspagina", "Waarschuwing of melding op een pagina", "Rekenhulp of tool", "Nieuwsbericht", "Downloadbare gids", "Video"]

type Typed = { content_type?: string | null; content_type_note?: string | null; advice?: string | null }

export const contentTypeOf = (i: Typed): ContentType =>
  i.content_type === "artikel" || i.content_type === "pagina" || i.content_type === "overig" ? i.content_type : isPageUpdate(i) ? "pagina" : "artikel"

// "Artikel", "Aangepaste pagina" of "Overig: FAQ-blok"
export const contentTypeLabel = (i: Typed) => {
  const t = contentTypeOf(i)
  return t === "overig" ? `Overig: ${i.content_type_note?.trim() || "niet omschreven"}` : CONTENT_TYPES[t].label
}

// Welke soorten passen bij de manier van meten (achteraf wijzigen mag alleen binnen dezelfde meetmethode)
export const typesForMeasure = (pageUpdate: boolean): ContentType[] => (pageUpdate ? ["pagina", "overig"] : ["artikel", "overig"])
