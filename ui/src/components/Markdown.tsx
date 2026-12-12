import { useMemo, type MouseEvent } from 'react'
import { Info, TriangleAlert } from 'lucide-react'
import { parseMd, type Inline } from '../md'
import { slug } from '../derive'
import { CodeBlock } from './ui'

const text = (c: Inline[]): string => c.map((n) => ('v' in n ? n.v : text(n.c))).join('')

function Inl({ c, onAnchor }: { c: Inline[]; onAnchor?: (id: string) => void }) {
  return (
    <>
      {c.map((n, i) => {
        switch (n.t) {
          case 'text': return n.v
          case 'code': return <code key={i}>{n.v}</code>
          case 'strong': return <strong key={i}><Inl c={n.c} onAnchor={onAnchor} /></strong>
          case 'em': return <em key={i}><Inl c={n.c} onAnchor={onAnchor} /></em>
          case 'link': {
            // In-page anchors (#section) must not touch the hash router.
            if (n.href.startsWith('#') && !n.href.startsWith('#/')) {
              const id = n.href.slice(1)
              const go = (e: MouseEvent) => {
                e.preventDefault()
                if (onAnchor) onAnchor(id)
                else document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              return <a key={i} href={n.href} onClick={go}><Inl c={n.c} onAnchor={onAnchor} /></a>
            }
            return <a key={i} href={n.href} {...(/^https?:/.test(n.href) ? { target: '_blank', rel: 'noreferrer' } : {})}><Inl c={n.c} onAnchor={onAnchor} /></a>
          }
        }
      })}
    </>
  )
}

/** Safe Markdown: parsed to data, rendered as React elements. No raw HTML ever reaches the DOM. */
export function Markdown({ src, onAnchor, headingOffset = 1 }: { src: string; onAnchor?: (id: string) => void; headingOffset?: number }) {
  const blocks = useMemo(() => parseMd(src), [src])
  return (
    <div className="md">
      {blocks.map((b, i) => {
        switch (b.t) {
          case 'h': {
            const H = `h${Math.min(b.level + headingOffset, 6)}` as 'h2'
            return <H key={i} id={slug(text(b.c))} className={`md-h${b.level}`}><Inl c={b.c} onAnchor={onAnchor} /></H>
          }
          case 'p': return <p key={i}><Inl c={b.c} onAnchor={onAnchor} /></p>
          case 'ul': return <ul key={i}>{b.items.map((it, j) => <li key={j}><Inl c={it} onAnchor={onAnchor} /></li>)}</ul>
          case 'ol': return <ol key={i}>{b.items.map((it, j) => <li key={j}><Inl c={it} onAnchor={onAnchor} /></li>)}</ol>
          case 'code': return <CodeBlock key={i} code={b.v} lang={b.lang || undefined} />
          case 'quote': return <blockquote key={i}><Inl c={b.c} onAnchor={onAnchor} /></blockquote>
          case 'aside': return (
            <div key={i} className={`aside aside-${b.kind}`} role="note">
              {b.kind === 'negative' ? <TriangleAlert aria-hidden /> : <Info aria-hidden />}
              <div><Inl c={b.c} onAnchor={onAnchor} /></div>
            </div>
          )
          case 'hr': return <hr key={i} />
          case 'table': return (
            <div key={i} className="md-table"><table className="dtable">
              <thead><tr>{b.head.map((h, j) => <th key={j} style={{ textAlign: b.align[j] }}><Inl c={h} /></th>)}</tr></thead>
              <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((cell, k) => <td key={k} style={{ textAlign: b.align[k] }}><Inl c={cell} onAnchor={onAnchor} /></td>)}</tr>)}</tbody>
            </table></div>
          )
        }
      })}
    </div>
  )
}
