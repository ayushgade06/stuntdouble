// Tiny, safe Markdown subset parser → plain data (rendered as React elements; never innerHTML).
// Supports: ATX headings, paragraphs, -/*/1. lists, ``` fences, pipe tables, > quotes, ---, and inline
// `code`, **bold**, *em*, [links](http… or /…).

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'code'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'link'; href: string; c: Inline[] }

export type Block =
  | { t: 'h'; level: number; c: Inline[] }
  | { t: 'p'; c: Inline[] }
  | { t: 'ul' | 'ol'; items: Inline[][] }
  | { t: 'code'; lang: string; v: string }
  | { t: 'table'; head: Inline[][]; rows: Inline[][][]; align: ('left' | 'right' | 'center' | undefined)[] }
  | { t: 'quote'; c: Inline[] }
  | { t: 'aside'; kind: 'positive' | 'negative'; c: Inline[] }
  | { t: 'hr' }

const SAFE_HREF = /^(https?:\/\/|\/|#)/i

export function inline(src: string): Inline[] {
  const out: Inline[] = []
  let buf = ''
  const flush = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = '' } }
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (ch === '\\' && i + 1 < src.length) { buf += src[i + 1]; i += 2; continue }
    if (ch === '`') {
      const end = src.indexOf('`', i + 1)
      if (end > i) { flush(); out.push({ t: 'code', v: src.slice(i + 1, end) }); i = end + 1; continue }
    }
    if (src.startsWith('**', i)) {
      const end = src.indexOf('**', i + 2)
      if (end > i + 2) { flush(); out.push({ t: 'strong', c: inline(src.slice(i + 2, end)) }); i = end + 2; continue }
    }
    if ((ch === '*' || ch === '_') && src[i + 1] && src[i + 1] !== ' ') {
      const end = src.indexOf(ch, i + 1)
      const prev = src[i - 1]
      if (end > i + 1 && (ch === '*' || !prev || /\W/.test(prev))) {
        flush(); out.push({ t: 'em', c: inline(src.slice(i + 1, end)) }); i = end + 1; continue
      }
    }
    if (ch === '[') {
      const m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(src.slice(i))
      if (m) {
        flush()
        if (SAFE_HREF.test(m[2])) out.push({ t: 'link', href: m[2], c: inline(m[1]) })
        else out.push(...inline(m[1]))
        i += m[0].length
        continue
      }
    }
    buf += ch
    i++
  }
  flush()
  return out
}

const cells = (line: string) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
const isTableSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l)

export function parseMd(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    const fence = /^```\s*(\S*)/.exec(line)
    if (fence) {
      const body: string[] = []
      i++
      while (i < lines.length && !/^```/.test(lines[i])) body.push(lines[i++])
      i++
      blocks.push({ t: 'code', lang: fence[1], v: body.join('\n') })
      continue
    }
    const h = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line)
    if (h) { blocks.push({ t: 'h', level: h[1].length, c: inline(h[2]) }); i++; continue }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { blocks.push({ t: 'hr' }); i++; continue }
    if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(line).map(inline)
      const align = cells(lines[i + 1]).map((c) =>
        c.startsWith(':') && c.endsWith(':') ? 'center' as const : c.endsWith(':') ? 'right' as const : c.startsWith(':') ? 'left' as const : undefined)
      i += 2
      const rows: Inline[][][] = []
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]).map(inline))
      blocks.push({ t: 'table', head, rows, align })
      continue
    }
    const li = /^\s*([-*+]|\d+[.)])\s+/.exec(line)
    if (li) {
      const ordered = /\d/.test(li[1])
      const items: Inline[][] = []
      while (i < lines.length) {
        const m = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i])
        if (m && /\d/.test(m[1]) === ordered) { items.push(inline(m[2])); i++; continue }
        if (lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && items.length) {
          items[items.length - 1].push({ t: 'text', v: ' ' }, ...inline(lines[i].trim())); i++; continue
        }
        break
      }
      blocks.push({ t: ordered ? 'ol' : 'ul', items })
      continue
    }
    if (/^\s*>/.test(line)) {
      const q: string[] = []
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''))
      const aside = /^aside (positive|negative)\s*/.exec(q.join(' ').trim())
      if (aside) blocks.push({ t: 'aside', kind: aside[1] as 'positive' | 'negative', c: inline(q.join(' ').trim().slice(aside[0].length)) })
      else blocks.push({ t: 'quote', c: inline(q.join(' ')) })
      continue
    }
    const para: string[] = []
    while (
      i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|\s*>)/.test(lines[i]) &&
      !/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]))
    ) para.push(lines[i++].trim())
    blocks.push({ t: 'p', c: inline(para.join(' ')) })
  }
  return blocks
}
