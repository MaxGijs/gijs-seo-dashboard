// Overlapcontrole: wordt deze klantvraag al door bestaande content beantwoord? Vóór de score.
//
// Vergelijkt de klantvraag met elke kop (H1–H3) van de gelezen pagina's van groeninjestraat.nl en de tekst
// eronder, en met kansen die al lopen, zijn samengevoegd, uitgesteld of afgewezen. Geen AI: woorden, onderwerpen
// (maatregel, thema) en informatiebehoefte (kosten, effect, symptoom, …). Passages zijn letterlijk van de pagina.
//
// Mate van overlap
//   exact        de kop stelt (vrijwel) dezelfde vraag
//   semantisch   andere woorden, zelfde onderwerp én zelfde informatiebehoefte
//   gedeeltelijk het onderwerp en de behoefte komen in de tekst voor, maar niet als eigen antwoord
//   verwant      zelfde maatregel of thema, andere informatiebehoefte
//   geen         geen bestaande content die de vraag behandelt
//
// Contentactie
//   monitoren         goed beantwoord: bestaande content behouden en prestaties volgen
//   optimaliseren     de vraag staat er, maar het antwoord is te kort
//   sectie-toevoegen  past als eigen sectie op een pagina over hetzelfde onderwerp
//   consolideren      twee eigen pagina's beantwoorden dezelfde vraag: SEO-overlap onderzoeken
//   nieuw-overwegen   verwante content, andere zoekintentie (of een uitzondering, met uitleg)
//   nieuw             nog geen passend antwoord

import type { PageSection } from "./pageParse"
import { aspectLabel, aspectsOf, conceptLabel, conceptsIn, sameMainQuestion, type Kind } from "./customer"

export interface SitePage {
  path: string
  title: string | null
  h1?: string | null
  type?: string | null
  sections: PageSection[] | null
  outline?: string | null
  published?: string | null
  modified?: string | null
}
export type OverlapLevel = "exact" | "semantisch" | "gedeeltelijk" | "verwant" | "geen"
export type ContentAction = "monitoren" | "optimaliseren" | "sectie-toevoegen" | "consolideren" | "nieuw-overwegen" | "nieuw"

export interface OverlapMatch {
  level: Exclude<OverlapLevel, "geen">
  path: string
  pageTitle: string
  pageType: string | null
  heading: string | null          // gevonden H1/H2/H3 (letterlijk)
  headingLevel: number | null
  passage: string | null          // letterlijk stuk tekst van de pagina
  words: number | null            // lengte van het bestaande antwoord (woorden onder de kop)
  sufficient: boolean | null      // null = tekst niet gelezen
  why: string
}
export interface IdeaMatch { id: string; title: string; status: string; why: string; path: string | null; note: string | null }
export interface OverlapCheck {
  question: string
  level: OverlapLevel
  matches: OverlapMatch[]         // beste overeenkomsten op de site (max 3)
  ideas: IdeaMatch[]              // kansen met dezelfde vraag (lopend, samengevoegd, uitgesteld, afgewezen)
  action: ContentAction
  newArticle: "nee" | "overwegen" | "ja"
  motivation: string
  exception: string | null        // waarom toch een nieuw artikel (als dat zo is)
  checkedPages: number
  textRead: boolean               // waren de teksten onder de kopjes beschikbaar?
}

export const ACTION_META: Record<ContentAction, { label: string; advice: "nieuw" | "bijwerken" | "niets"; points: number; cap: number | null }> = {
  monitoren: { label: "Bestaande content behouden en prestaties monitoren", advice: "niets", points: 0, cap: 40 },
  optimaliseren: { label: "Bestaande pagina optimaliseren", advice: "bijwerken", points: 2, cap: 70 },
  "sectie-toevoegen": { label: "Sectie toevoegen aan bestaande pagina", advice: "bijwerken", points: 4, cap: null },
  consolideren: { label: "SEO-overlap onderzoeken en eventueel samenvoegen", advice: "bijwerken", points: 0, cap: 50 },
  "nieuw-overwegen": { label: "Nieuw kennisartikel overwegen", advice: "nieuw", points: 7, cap: null },
  nieuw: { label: "Nieuw kennisartikel", advice: "nieuw", points: 10, cap: null },
}
export const ACTION_SHORT: Record<ContentAction, string> = { monitoren: "Al beantwoord", optimaliseren: "Pagina verbeteren", "sectie-toevoegen": "Sectie toevoegen", consolideren: "Dubbel op de site", "nieuw-overwegen": "Verwant op de site", nieuw: "Nieuw" }
export const LEVEL_LABEL: Record<OverlapLevel, string> = { exact: "Exact", semantisch: "Semantisch", gedeeltelijk: "Gedeeltelijk", verwant: "Verwant onderwerp", geen: "Geen overlap" }

// Voldoende antwoord: minstens zoveel woorden onder de kop
export const SUFFICIENT_WORDS = 60

const norm = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
const STOP = new Set("de het een en of je jij jouw jullie mijn ik u uw we wij ons onze wat hoe is zijn was van voor op in met bij aan te dat die dit deze er om ook nog wel niet geen naar tot over door als dan maar kan kun kunt moet moeten wordt worden heeft hebben heb hoeveel welke welk waarom wanneer waar zegt zeggen eigenlijk echt precies even meer minder zo al".split(" "))
const stem = (w: string) => w.replace(/(heden|ingen|en|es|s|e)$/, "").replace(/(.)\1$/, "$1")
export const tokens = (t: string) => new Set(norm(t).replace(/[^a-z0-9+ ]+/g, " ").split(/\s+/).filter(w => w.length > 1 && !STOP.has(w)).map(stem).filter(w => w.length > 1))
const jaccard = (a: Set<string>, b: Set<string>) => { const i = [...a].filter(x => b.has(x)).length; return i / Math.max(1, new Set([...a, ...b]).size) }
const cover = (a: Set<string>, b: Set<string>) => [...a].filter(x => b.has(x)).length / Math.max(1, a.size)
const MEASURES = new Set(["warmtepomp", "cv-ketel", "vloerverwarming", "zonnepanelen", "thuisbatterij", "ems", "slimme-apparaten", "spouwmuur", "dak", "vloer", "glas", "kozijnen", "isolatie"])
const INTENT = new Set(["kosten", "subsidie"])
const measuresOf = (c: string[]) => c.filter(x => MEASURES.has(x))
const themesOf = (c: string[]) => c.filter(x => !MEASURES.has(x) && !INTENT.has(x))
const snippet = (t: string, max = 260) => (t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, "")} …` : t)
// Zin uit de tekst die het onderwerp én de behoefte bevat (letterlijk)
function sentenceWith(text: string, test: (s: string) => boolean) {
  const s = text.split(/(?<=[.?!])\s+/).find(x => test(x))
  return s ? snippet(s.trim(), 240) : null
}

// Kopjes van een pagina; zonder gelezen tekst (oude inventaris) alleen de kopjes uit de outline
function sectionsOf(p: SitePage): { sections: PageSection[]; textRead: boolean } {
  if (p.sections?.length) return { sections: p.sections, textRead: true }
  const heads = (p.outline || "").split(/\.\s+/).map(h => h.trim()).filter(h => h.length > 3 && h.length < 200)
  return { sections: heads.map((h, i) => ({ level: (i === 0 ? 1 : 2) as 1 | 2, heading: h, text: "", words: 0 })), textRead: false }
}

export interface OverlapIdea { id: string; title: string; status: string; insight?: { question?: string } | null; published_url?: string | null; target_page?: string | null; decision_note?: string | null; feedback?: { note?: string }[] | null; created_at?: string }
export interface OverlapOpts { demand?: number; kind?: Kind; excludeId?: string; now?: number }

const ALREADY_ON_SITE = /staat al op de site|al op de site|wordt al beantwoord|bestaande pagina/i
const notePath = (t: string) => { const m = t.match(/(?:https?:\/\/(?:www\.)?groeninjestraat\.nl)?(\/(?:kennis|maatregelen|regio|over|veelgestelde)[a-z0-9\-/]*)/i); return m ? m[1].replace(/\/$/, "") : null }

export function checkOverlap(question: string, pages: SitePage[], ideas: OverlapIdea[] = [], opts: OverlapOpts = {}): OverlapCheck {
  const qt = tokens(question)
  const qc = conceptsIn(question)
  const qm = measuresOf(qc)
  const qth = themesOf(qc)
  const qa = aspectsOf(question)
  const found: OverlapMatch[] = []
  let textRead = false

  for (const p of pages) {
    if (!p.path || p.path === "/") continue
    const { sections, textRead: tr } = sectionsOf(p)
    textRead = textRead || tr
    const pageTitle = (p.h1 || p.title || p.path).split("|")[0].trim()
    const pageConcepts = conceptsIn(`${p.title || ""} ${p.h1 || ""}`)
    let best: OverlapMatch | null = null
    // Sterkste mate van overlap wint; daarbinnen de kop die het meest op de vraag lijkt, dan het langste antwoord
    const rank = (m: OverlapMatch) => ({ exact: 4, semantisch: 3, gedeeltelijk: 2, verwant: 1 })[m.level] * 10000 + Math.round(jaccard(qt, tokens(m.heading || "")) * 1000) + Math.min(999, m.words || 0) / 1000
    const consider = (m: OverlapMatch) => { if (!best || rank(m) > rank(best)) best = m }
    for (const s of sections) {
      const ht = tokens(s.heading)
      // Onderwerp van de sectie: de kop, aangevuld met het onderwerp van de pagina als de kop geen maatregel noemt
      const hc = conceptsIn(s.heading)
      const sc = measuresOf(hc).length ? hc : [...new Set([...hc, ...pageConcepts])]
      const ha = aspectsOf(s.heading)
      const base = { path: p.path, pageTitle, pageType: p.type || null, heading: s.heading, headingLevel: s.level, words: tr ? s.words : null, sufficient: tr ? s.words >= SUFFICIENT_WORDS : null }
      const measureOk = !qm.length || qm.every(m => sc.includes(m) || (m === "glas" && /glas|ramen|ruit/.test(norm(s.heading))))
      const themeOk = !qth.length || qth.some(t => sc.includes(t))
      // 1. Exact: de kop stelt (vrijwel) dezelfde vraag
      if (measureOk && (jaccard(qt, ht) >= 0.7 || (qt.size >= 3 && cover(qt, ht) >= 0.85))) {
        consider({ ...base, level: "exact", passage: s.text ? snippet(s.text) : null, why: `De kop "${s.heading}" stelt dezelfde vraag.` }); continue
      }
      // 2. Semantisch: zelfde onderwerp en zelfde informatiebehoefte, andere woorden
      const aspectOk = qa.length ? qa.some(a => ha.includes(a)) : jaccard(qt, ht) >= 0.4
      if (measureOk && themeOk && aspectOk && (qm.length || qth.length)) {
        consider({ ...base, level: "semantisch", passage: s.text ? snippet(s.text) : null, why: `Zelfde onderwerp (${[...qm, ...qth].map(conceptLabel).join(", ")})${qa.length ? ` en zelfde informatiebehoefte (${qa.filter(a => ha.includes(a)).map(aspectLabel).join(", ")})` : ""}, in andere woorden.` }); continue
      }
      // 3a. Gedeeltelijk: de kop gaat over hetzelfde onderwerp én thema (bv. thuisbatterij en noodstroom), maar stelt
      //     niet dezelfde vraag: het onderwerp wordt behandeld, de specifieke vraag misschien niet
      if (measureOk && qth.length && qth.some(t => hc.includes(t)) && !aspectOk) {
        consider({ ...base, level: "gedeeltelijk", passage: s.text ? snippet(s.text) : null, sufficient: false, why: `Het thema (${qth.filter(t => hc.includes(t)).map(conceptLabel).join(", ")}) wordt behandeld onder "${s.heading}", maar die kop beantwoordt niet precies deze vraag${qa.length ? ` (${qa.map(aspectLabel).join(", ")})` : ""}.` }); continue
      }
      // 3b. Gedeeltelijk: onderwerp en behoefte staan in de tekst onder een andere kop
      if (tr && s.text && measureOk && qa.length) {
        const textA = aspectsOf(s.text)
        if (qa.some(a => textA.includes(a))) {
          const passage = sentenceWith(s.text, x => qa.some(a => aspectsOf(x).includes(a)))
          if (passage) { consider({ ...base, level: "gedeeltelijk", passage, sufficient: false, why: `Het onderwerp en de vraag (${qa.map(aspectLabel).join(", ")}) komen voor onder "${s.heading}", maar niet als eigen antwoord.` }); continue }
        }
      }
      // 4. Verwant: zelfde maatregel of thema, andere informatiebehoefte
      if ((qm.length && measureOk && hc.some(c => qm.includes(c))) || (!qm.length && themeOk && qth.length && hc.some(c => qth.includes(c)))) {
        consider({ ...base, level: "verwant", passage: null, sufficient: null, why: `Zelfde onderwerp (${[...qm, ...qth].filter(c => sc.includes(c)).map(conceptLabel).join(", ")}), maar een andere vraag${ha.length ? ` (${ha.map(aspectLabel).join(", ")})` : ""}.` })
      }
    }
    if (best) found.push(best)
  }
  const order = { exact: 4, semantisch: 3, gedeeltelijk: 2, verwant: 1 } as const
  found.sort((a, b) => order[b.level] - order[a.level] || (b.words || 0) - (a.words || 0))

  // Kansen met dezelfde vraag: lopend, samengevoegd, uitgesteld of afgewezen (met reden)
  const now = opts.now ?? Date.now()
  const ideaMatches: IdeaMatch[] = []
  for (const i of ideas) {
    if (i.id === opts.excludeId || i.status === "verlopen" || i.status === "gepubliceerd") continue
    if (i.status === "afgewezen" && i.created_at && now - new Date(i.created_at).getTime() > 180 * 864e5) continue
    const other = i.insight?.question || i.title
    const m = sameMainQuestion({ title: question }, { title: other })
    if (!m.same) continue
    const note = [i.decision_note, ...(i.feedback || []).map(f => f.note)].filter(Boolean).join(" ") || null
    const path = note && ALREADY_ON_SITE.test(note) ? notePath(note) : null
    const st = ({ afgewezen: "eerder afgewezen", later: "uitgesteld", samengevoegd: "samengevoegd met een andere kans", geaccepteerd: "geaccepteerd", briefing: "in productie", concept: "concept in productie", review: "in review", goedgekeurd: "goedgekeurd" } as Record<string, string>)[i.status] || i.status
    ideaMatches.push({ id: i.id, title: i.title, status: i.status, why: `Zelfde vraag als "${i.title}" (${st}).`, path, note: note ? snippet(note, 200) : null })
  }

  const strong = found.filter(m => m.level === "exact" || m.level === "semantisch")
  const level: OverlapLevel = found[0]?.level || "geen"
  const fmt = (m: OverlapMatch) => `${m.path}${m.heading ? ` ("${m.heading}")` : ""}`
  let action: ContentAction, motivation: string, exception: string | null = null
  const distinct = [...new Set(strong.map(m => m.path))]
  const fromFeedback = ideaMatches.find(m => m.path && ["afgewezen", "later"].includes(m.status))
  if (distinct.length >= 2) {
    action = "consolideren"
    motivation = `Twee eigen pagina's beantwoorden dezelfde vraag: ${strong.slice(0, 2).map(fmt).join(" en ")}. Een nieuw artikel zou de overlap groter maken; kijk eerst welke pagina de vraag moet dragen.`
  } else if (strong.length) {
    const m = strong[0]
    if (m.sufficient === false) {
      // Uitzondering: kort antwoord op een maatregelpagina, terwijl de vraag diepgang vraagt en duidelijk gezocht wordt
      const deep = ["A", "B", "D"].includes(opts.kind || "") && (opts.demand || 0) >= 100 && m.pageType === "maatregel"
      if (deep) {
        action = "nieuw-overwegen"
        exception = `Het bestaande antwoord op ${fmt(m)} is kort (${m.words} woorden) en staat op een maatregelpagina. De vraag vraagt meer uitleg en wordt duidelijk gezocht (${opts.demand} vertoningen). Een kennisartikel met een link van en naar ${m.path} past beter dan de maatregelpagina verder uitbreiden.`
        motivation = exception
      } else {
        action = "optimaliseren"
        motivation = `De vraag staat al op ${fmt(m)}, maar het antwoord is kort (${m.words} woorden). Vul die passage aan in plaats van een nieuw artikel te schrijven.`
      }
    } else {
      action = "monitoren"
      motivation = m.sufficient === null
        ? `De vraag staat al als kop op ${fmt(m)}. De tekst eronder is nog niet gelezen; controleer of het antwoord volledig is. Een nieuw artikel is waarschijnlijk niet nodig.`
        : `De vraag wordt al beantwoord op ${fmt(m)} (${m.words} woorden). Een nieuw artikel voegt weinig toe en kan met die pagina concurreren. Houd de prestaties in de gaten; zoekvertoningen kunnen wel aanleiding zijn om die passage te verbeteren.`
    }
  } else if (fromFeedback) {
    action = "monitoren"
    motivation = `Eerder ${fromFeedback.status === "later" ? "uitgesteld" : "afgewezen"} met de reden dat het al op de site staat (${fromFeedback.path}). ${fromFeedback.note ? `Toelichting: "${fromFeedback.note}"` : ""}`.trim()
  } else if (found[0]?.level === "gedeeltelijk") {
    const m = found[0]
    const samePageTopic = qm.length ? conceptsIn(`${m.pageTitle}`).some(c => qm.includes(c)) : false
    if (samePageTopic) {
      action = "sectie-toevoegen"
      motivation = `De vraag wordt op ${m.path} alleen zijdelings genoemd (onder "${m.heading}"). Die pagina gaat over hetzelfde onderwerp: geef de vraag daar een eigen kop en antwoord.`
    } else {
      action = "nieuw-overwegen"
      motivation = `De vraag wordt op ${m.path} alleen zijdelings genoemd (onder "${m.heading}"); die pagina gaat over iets anders. Een eigen artikel kan, met een link vanaf ${m.path}.`
    }
  } else if (found[0]?.level === "verwant") {
    action = "nieuw-overwegen"
    motivation = `Er is verwante content (${found.slice(0, 2).map(fmt).join(", ")}), maar met een andere zoekintentie${qa.length ? `; deze vraag gaat over ${qa.map(aspectLabel).join(", ")}` : ""}. Een nieuw kennisartikel kan, als het die vraag beter beantwoordt dan een extra sectie zou doen. Link naar de verwante pagina.`
  } else {
    action = "nieuw"
    motivation = pages.length ? `Geen van de ${pages.length} gelezen pagina's behandelt deze vraag.` : "Nog geen pagina's van de site gelezen; de overlapcontrole kon niet worden gedaan."
  }
  const newArticle = action === "nieuw" ? "ja" : action === "nieuw-overwegen" ? "overwegen" : "nee"
  return { question, level, matches: found.slice(0, 3), ideas: ideaMatches.slice(0, 3), action, newArticle, motivation, exception, checkedPages: pages.length, textRead }
}
