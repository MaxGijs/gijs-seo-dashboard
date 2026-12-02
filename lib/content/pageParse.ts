// Inhoudelijke inventaris van een pagina van groeninjestraat.nl (alleen lezen): H1, kopjes H2/H3 met de tekst
// eronder, en publicatie-/wijzigingsdatum als de pagina die vermeldt. Basis voor de overlapcontrole:
// "wordt deze klantvraag al beantwoord, en waar precies?". Geen AI; de passages zijn letterlijk van de pagina.

export interface PageSection {
  level: 1 | 2 | 3
  heading: string
  text: string      // letterlijke tekst onder het kopje tot het volgende kopje van hetzelfde of hoger niveau (max 1.200 tekens)
  words: number     // aantal woorden van de volledige tekst onder het kopje (ook als de tekst is ingekort)
}
export interface ParsedPage {
  title: string | null
  h1: string | null
  description: string | null
  sections: PageSection[]
  published: string | null
  modified: string | null
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", euro: "€", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…", eacute: "é", euml: "ë", iuml: "ï", ouml: "ö", uuml: "ü", egrave: "è", agrave: "à" }
export const decode = (t: string) => t
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
const clean = (t: string) => decode(t.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()

const TEXT_MAX = 1200

export function parsePage(html: string): ParsedPage {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]
  const description = (html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i) || html.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i) || [])[1]
  // Datums: meta article:published_time / modified_time, of JSON-LD datePublished / dateModified
  const meta = (p: string) => (html.match(new RegExp(`<meta[^>]+property=["']${p}["'][^>]*content=["']([^"']+)["']`, "i")) || [])[1] || null
  const ld = (k: string) => (html.match(new RegExp(`"${k}"\\s*:\\s*"([^"]+)"`)) || [])[1] || null
  const published = (meta("article:published_time") || ld("datePublished"))?.slice(0, 10) || null
  const modified = (meta("article:modified_time") || ld("dateModified"))?.slice(0, 10) || null

  // Alleen de hoofdinhoud: geen scripts, navigatie, kop- en voettekst
  const body = (html.split(/<body[^>]*>/i)[1] || html)
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(nav|footer|header|aside|form)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
  const main = (body.match(/<main[^>]*>([\s\S]*?)<\/main>/i) || [])[1] || body

  // Opdelen op kopjes H1–H3; tekst tussen twee kopjes hoort bij het eerste
  const parts = main.split(/(<h[1-3][^>]*>[\s\S]*?<\/h[1-3]>)/i)
  const raw: { level: 1 | 2 | 3; heading: string; text: string }[] = []
  let cur: { level: 1 | 2 | 3; heading: string; text: string } | null = null
  for (const p of parts) {
    const h = p.match(/^<h([1-3])[^>]*>([\s\S]*?)<\/h\1>$/i)
    if (h) {
      const heading = clean(h[2])
      if (heading.length < 3 || heading.length > 200) continue
      cur = { level: Number(h[1]) as 1 | 2 | 3, heading, text: "" }
      raw.push(cur)
      continue
    }
    if (!cur) continue
    const t = clean(p.replace(/<\/(p|li|div|section|td|br|dd|dt)>/gi, ". ")).replace(/(\.\s*){2,}/g, ". ").replace(/^\.\s*/, "")
    if (t) cur.text = `${cur.text} ${t}`.trim()
  }
  // Tekst van een kopje = eigen tekst plus de tekst van onderliggende kopjes (H3 onder een H2)
  const sections: PageSection[] = raw.map((s, i) => {
    let text = s.text
    for (let j = i + 1; j < raw.length && raw[j].level > s.level; j++) text += ` ${raw[j].heading}. ${raw[j].text}`
    text = text.trim()
    const words = text ? text.split(/\s+/).length : 0
    return { level: s.level, heading: s.heading, text: text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX).replace(/\s+\S*$/, "")} …` : text, words }
  })
  const h1 = sections.find(s => s.level === 1)?.heading || null
  return { title: title ? clean(title) : null, h1, description: description ? clean(description) : null, sections, published, modified }
}
