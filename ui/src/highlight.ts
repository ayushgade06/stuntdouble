// Tiny, dependency-free highlighter for the code the UI shows: C (codelab), shell (commands), YAML (scenes).
// Output is plain tokens rendered as React text, so nothing is ever injected as HTML.
export interface Tok { v: string; c?: 'com' | 'str' | 'num' | 'kw' | 'pre' | 'key' | 'fn' | 'prompt' }

const C_KW = new Set(('auto break case char const continue default do double else enum extern float for goto if inline int long ' +
  'register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false ' +
  'NULL uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t size_t ssize_t').split(' '))
const SH_KW = new Set('cd export source if then fi for do done in echo set make uv npm sd sudo cmake'.split(' '))

function run(src: string, rules: [RegExp, Tok['c'] | ((m: string) => Tok['c'])][]): Tok[] {
  const out: Tok[] = []
  let i = 0, plain = ''
  outer: while (i < src.length) {
    for (const [re, cls] of rules) {
      re.lastIndex = i
      const m = re.exec(src)
      if (m && m.index === i && m[0].length) {
        if (plain) { out.push({ v: plain }); plain = '' }
        const c = typeof cls === 'function' ? cls(m[0]) : cls
        out.push(c ? { v: m[0], c } : { v: m[0] })
        i += m[0].length
        continue outer
      }
    }
    plain += src[i++]
  }
  if (plain) out.push({ v: plain })
  return out
}

const y = (re: RegExp) => new RegExp(re.source, 'y' + re.flags.replace('y', ''))

export function highlight(code: string, lang?: string): Tok[] {
  const l = (lang ?? '').toLowerCase()
  if (l === 'c' || l === 'h' || l === 'cpp') {
    return run(code, [
      [y(/\/\*[\s\S]*?\*\//), 'com'], [y(/\/\/[^\n]*/), 'com'],
      [y(/^[ \t]*#[a-z]+[^\n]*/m), 'pre'],
      [y(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])'/), 'str'],
      [y(/\b0x[0-9a-fA-F]+[uUlL]*\b|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?[uUlLfF]*\b/), 'num'],
      [y(/[A-Za-z_]\w*(?=\s*\()/), (m) => (C_KW.has(m) ? 'kw' : 'fn')],
      [y(/[A-Za-z_]\w*/), (m) => (C_KW.has(m) ? 'kw' : undefined)],
    ])
  }
  if (l === 'yaml' || l === 'yml') {
    return run(code, [
      [y(/#[^\n]*/), 'com'],
      [y(/[A-Za-z_][\w.-]*(?=\s*:(\s|$))/), 'key'],
      [y(/"(?:\\.|[^"\\\n])*"|'[^'\n]*'/), 'str'],
      [y(/-?\b0x[0-9a-fA-F]+\b|-?\b\d+(?:\.\d+)?\b/), 'num'],
      [y(/\b(?:true|false|null)\b/), 'kw'],
    ])
  }
  if (['sh', 'bash', 'shell', 'console', 'sd'].includes(l)) {
    return run(code, [
      [y(/^\$ /m), 'prompt'],
      [y(/#[^\n]*/), 'com'],
      [y(/"(?:\\.|[^"\\])*"|'[^']*'/), 'str'],
      [y(/(?<=\s)--?[A-Za-z][\w-]*/), 'kw'],
      [y(/[A-Za-z_][\w.-]*/), (m) => (SH_KW.has(m) ? 'fn' : undefined)],
    ])
  }
  return [{ v: code }]
}
