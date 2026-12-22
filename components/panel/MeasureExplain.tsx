// Bouwstenen voor de uitleg bij een meting (lib/explain.ts): waarom, wat gemeten, wat volgt en hoe zeker.
import type { ReactNode } from "react"
import { CERTAINTY_LABEL, type Certainty } from "@/lib/effects"
import type { CertaintyParts, Explanation, Fact } from "@/lib/explain"

const Group = ({ kind, title, items }: { kind: "up" | "down" | "flat"; title: string; items: string[] }) => items.length ? (
  <div className={`mx-group is-${kind}`}>
    <p className="mx-group-title"><span aria-hidden>{kind === "up" ? "↑" : kind === "down" ? "↓" : "="}</span> {title}</p>
    <ul>{items.map(t => <li key={t}>{t}</li>)}</ul>
  </div>
) : null

export function WhyOutcome({ x }: { x: Pick<Explanation, "up" | "down" | "flat" | "so"> }) {
  return (
    <section className="mx">
      <h4>Waarom deze uitkomst?</h4>
      <div className="mx-groups">
        <Group kind="up" title="Ging vooruit" items={x.up} />
        <Group kind="down" title="Ging achteruit" items={x.down} />
        <Group kind="flat" title="Gelijk of telt niet mee" items={x.flat} />
      </div>
      <p className="mx-so"><b>Daarom deze uitkomst:</b> {x.so}</p>
    </section>
  )
}

export function MeasuredFacts({ facts, children }: { facts: Fact[]; children?: ReactNode }) {
  return (
    <section className="mx">
      <h4>Wat is er gemeten?</h4>
      <dl className="mx-facts">{facts.map(f => <div key={f.label}><dt>{f.label}</dt><dd>{f.text}</dd></div>)}</dl>
      {children}
    </section>
  )
}

export function NextMeasure({ lines }: { lines: string[] }) {
  return lines.length ? <section className="mx"><h4>Wat wordt er nog gemeten?</h4>{lines.map(l => <p key={l}>{l}</p>)}</section> : null
}

export function CertaintyWhy({ certainty, parts }: { certainty: Certainty; parts: CertaintyParts }) {
  return (
    <section className="mx">
      <h4>Hoe zeker is dit? <span className="mx-level">{CERTAINTY_LABEL[certainty].replace("zekerheid ", "")}</span></h4>
      <ul className="mx-signs">
        {parts.plus.map(t => <li key={t} className="is-plus"><span aria-hidden>+</span><span className="sr-only">Zekerder: </span>{t}</li>)}
        {parts.minus.map(t => <li key={t} className="is-minus"><span aria-hidden>−</span><span className="sr-only">Minder zeker: </span>{t}</li>)}
      </ul>
      <p className="subtle">Search Console laat zien wat er gebeurde, niet waardoor. Seizoen, concurrenten en Google-updates kunnen altijd meespelen.</p>
    </section>
  )
}
