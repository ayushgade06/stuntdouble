import { useMemo } from 'react'
import { parseMd, type Inline } from '../md'

function Inl({ c }: { c: Inline[] }) {
  return (
    <>
      {c.map((n, i) => {
        switch (n.t) {
          case 'text': return n.v
          case 'code': return <code key={i}>{n.v}</code>
          case 'strong': return <strong key={i}><Inl c={n.c} /></strong>
          case 'em': return <em key={i}><Inl c={n.c} /></em>
          case 'link': return <a key={i} href={n.href} {...(/^https?:/.test(n.href) ? { target: '_blank', rel: 'noreferrer' } : {})}><Inl c={n.c} /></a>
        }
      })}
    </>
  )
}

/** Safe Markdown: parsed to data, rendered as React elements. No raw HTML ever reaches the DOM. */
export function Markdown({ src }: { src: string }) {
  const blocks = useMemo(() => parseMd(src), [src])
  return (
    <div className="md">
      {blocks.map((b, i) => {
        switch (b.t) {
          case 'h': {
            const H = `h${Math.min(b.level + 1, 6)}` as 'h2'
            return <H key={i} className={`md-h${b.level}`}><Inl c={b.c} /></H>
          }
          case 'p': return <p key={i}><Inl c={b.c} /></p>
          case 'ul': return <ul key={i}>{b.items.map((it, j) => <li key={j}><Inl c={it} /></li>)}</ul>
          case 'ol': return <ol key={i}>{b.items.map((it, j) => <li key={j}><Inl c={it} /></li>)}</ol>
          case 'code': return <pre key={i} data-lang={b.lang || undefined}><code>{b.v}</code></pre>
          case 'quote': return <blockquote key={i}><Inl c={b.c} /></blockquote>
          case 'hr': return <hr key={i} />
          case 'table': return (
            <div key={i} className="md-table"><table className="edl">
              <thead><tr>{b.head.map((h, j) => <th key={j} style={{ textAlign: b.align[j] }}><Inl c={h} /></th>)}</tr></thead>
              <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((cell, k) => <td key={k} style={{ textAlign: b.align[k] }}><Inl c={cell} /></td>)}</tr>)}</tbody>
            </table></div>
          )
        }
      })}
    </div>
  )
}
