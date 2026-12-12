import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Clock, ExternalLink } from 'lucide-react'
import labMd from '../../../docs/codelab/fake-a-sensor.md?raw'
import { go, href } from '../router'
import { durationSec, parseCodelab, slug } from '../derive'
import { Markdown } from '../components/Markdown'

const KEY = 'sd.codelab.fake-a-sensor.done'
const load = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { return [] } }
const mins = (s: number) => `${Math.round(s / 60)} min`

export function CodelabScreen({ step }: { step?: string }) {
  const lab = useMemo(() => parseCodelab(labMd), [])
  const idx = Math.max(0, lab.steps.findIndex((s) => s.slug === step))
  const cur = lab.steps[idx]
  const [done, setDone] = useState<string[]>(load)
  const total = lab.steps.reduce((a, s) => a + durationSec(s.duration), 0)
  const left = lab.steps.slice(idx).reduce((a, s) => a + durationSec(s.duration), 0)

  useEffect(() => { document.querySelector('.stage')?.scrollTo(0, 0) }, [idx])
  const mark = (s: string) => setDone((d) => { const n = d.includes(s) ? d : [...d, s]; localStorage.setItem(KEY, JSON.stringify(n)); return n })
  const next = () => { mark(cur.slug); if (idx < lab.steps.length - 1) go('codelab', lab.steps[idx + 1].slug) }
  // In-document anchors (e.g. #verification-notes) may live in another step.
  const onAnchor = (id: string) => {
    const owner = lab.steps.find((s) => s.slug === id || s.body.split('\n').some((l) => /^#{2,6}\s/.test(l) && slug(l.replace(/^#+\s*/, '')) === id))
    if (owner && owner !== cur) go('codelab', owner.slug)
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }
  const pct = Math.round((done.length / lab.steps.length) * 100)

  return (
    <div className="page page-wide codelab">
      <aside className="lab-nav" aria-label="Codelab steps">
        <div className="lab-meta">
          <span className="label">Codelab · {lab.meta.tags ?? 'intermediate'} · {lab.meta.platforms}</span>
          <h1 className="lab-title">{lab.title.split(':')[0]}</h1>
          <p className="faint xs">{lab.title.split(':').slice(1).join(':').trim()}</p>
          <div className="lab-progress" aria-label={`${done.length} of ${lab.steps.length} steps done`}>
            <div className="lab-bar"><span style={{ width: `${pct}%` }} /></div>
            <span className="xs faint">{done.length}/{lab.steps.length} done · {mins(total)} total</span>
          </div>
        </div>
        <ol className="lab-steps">
          {lab.steps.map((s, i) => (
            <li key={s.slug}>
              <a href={href('codelab', s.slug)} aria-current={i === idx ? 'step' : undefined} className={done.includes(s.slug) ? 'done' : ''}>
                <span className="lab-n">{done.includes(s.slug) ? <Check aria-hidden /> : i + 1}</span>
                <span className="grow">{s.title}</span>
                {s.duration && <span className="mono xs faint">{s.duration}</span>}
              </a>
            </li>
          ))}
        </ol>
      </aside>

      <article className="lab-body" aria-labelledby="step-h">
        <div className="row wrap xs faint" style={{ gap: 12, marginBottom: 10 }}>
          <span>Step {idx + 1} of {lab.steps.length}</span>
          {cur.duration && <span className="row" style={{ gap: 4 }}><Clock aria-hidden width={13} />{cur.duration}</span>}
          <span>About {mins(left)} left</span>
          {lab.meta.status && <span className="tag">{lab.meta.status}</span>}
        </div>
        <h2 id="step-h" className="t-title">{cur.title}</h2>
        <div className="lab-content"><Markdown src={cur.body} onAnchor={onAnchor} headingOffset={0} /></div>

        <nav className="lab-pager" aria-label="Step navigation">
          {idx > 0
            ? <a className="btn btn-lg" href={href('codelab', lab.steps[idx - 1].slug)}><ArrowLeft aria-hidden />{lab.steps[idx - 1].title}</a>
            : <span />}
          {idx < lab.steps.length - 1
            ? <button className="btn btn-primary btn-lg" onClick={next}>Done, next: {lab.steps[idx + 1].title}<ArrowRight aria-hidden /></button>
            : <button className="btn btn-primary btn-lg" onClick={() => mark(cur.slug)} disabled={done.includes(cur.slug)}><Check aria-hidden />{done.includes(cur.slug) ? 'Codelab complete' : 'Finish codelab'}</button>}
        </nav>
        {lab.meta.feedback_link && <p className="faint xs" style={{ marginTop: 16 }}>Found a problem? <a href={lab.meta.feedback_link} target="_blank" rel="noreferrer">Report it<ExternalLink aria-hidden width={11} /></a></p>}
      </article>
    </div>
  )
}
