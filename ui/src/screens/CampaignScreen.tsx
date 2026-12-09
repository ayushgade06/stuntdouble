import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Bot, Dices, ExternalLink, FileText, PanelRightClose, PanelRightOpen, RefreshCw, Scissors, Square } from 'lucide-react'
import { api, ApiError, campaignEventsUrl, subscribe, useApi } from '../api'
import type { Campaign, Finding, MinimizeStep, Stunt, Take, Verdict as V } from '../types'
import { href } from '../router'
import { margin, stuntSentence, takeNo, when, worstMargin } from '../format'
import { SimBanner, Slate } from '../components/Slate'
import { Sparkline } from '../components/Sparkline'
import { CampaignStatus } from '../components/Tables'
import { CopyButton, Empty, ErrorPanel, Frames, KindBadge, StuntChip, StuntChips, Verdict } from '../components/ui'

type Card = Pick<Take, 'id' | 'index' | 'purpose' | 'stunts' | 'hypothesis' | 'verdict'> & { props: Take['props'] }
type LogEntry =
  | { k: 'hypothesis'; index: number; text: string }
  | { k: 'note'; text: string }
  | { k: 'take'; index: number; verdict: V | null; detail: string }
  | { k: 'step'; text: string }
  | { k: 'cut'; text: string }
  | { k: 'end'; text: string }
  | { k: 'error'; text: string }

export function CampaignScreen({ id }: { id: string }) {
  const camp = useApi(() => api.campaign(id), [id])
  const targets = useApi(api.targets, [])
  const [cards, setCards] = useState<Map<string, Card>>(new Map())
  const [hyps, setHyps] = useState<Record<number, string>>({})
  const [log, setLog] = useState<LogEntry[]>([])
  const [steps, setSteps] = useState<MinimizeStep[] | null>(null)
  const [findings, setFindings] = useState<Finding[]>([])
  const [status, setStatus] = useState<Campaign['status'] | null>(null)
  const [banner, setBanner] = useState<{ index: number; prop: string } | null>(null)
  const [dropped, setDropped] = useState(false)
  const [nonce, setNonce] = useState(0)
  const [stopping, setStopping] = useState(false)
  const [stopErr, setStopErr] = useState<ApiError | null>(null)
  const [drawer, setDrawer] = useState(false)
  const [prop, setProp] = useState<string | null>(null)
  const [newest, setNewest] = useState<string | null>(null)

  // Seed from the REST snapshot, then follow the SSE stream (which replays history first).
  const loaded = camp.data
  useEffect(() => {
    if (!loaded) return
    setCards(new Map(loaded.takes.map((t) => [t.id, t])))
    setFindings(loaded.findings)
    setStatus(loaded.status)
    setLog([]); setSteps(null); setDropped(false)
    const live = loaded.status === 'running'
    let bannerShown = loaded.takes.some((t) => t.verdict === 'fail')
    const add = (e: LogEntry) => setLog((l) => [...l, e])

    const close = subscribe(campaignEventsUrl(id), {
      take_started: (d: { take_id: string; index: number; purpose: Take['purpose']; stunts: Stunt[]; hypothesis: string | null }) => {
        setCards((m) => {
          if (m.get(d.take_id)?.verdict) return m
          const n = new Map(m)
          n.set(d.take_id, { id: d.take_id, index: d.index, purpose: d.purpose, stunts: d.stunts ?? [], hypothesis: d.hypothesis, verdict: null, props: [] })
          return n
        })
        setNewest(d.take_id)
      },
      take_done: (d: { take: Take }) => {
        const t = d.take
        setCards((m) => new Map(m).set(t.id, t))
        const w = worstMargin(t, null)
        add({ k: 'take', index: t.index, verdict: t.verdict, detail: w ? `${w.name} ${margin(w.margin, w.margin_unit)}` : '' })
        if (live && !bannerShown && t.verdict === 'fail') {
          bannerShown = true
          setBanner({ index: t.index, prop: t.props.find((p) => p.verdict === 'fail')?.name ?? '' })
        }
      },
      hypothesis: (d: { index: number; text: string }) => {
        setHyps((h) => ({ ...h, [d.index]: d.text }))
        add({ k: 'hypothesis', index: d.index, text: d.text })
      },
      agent_note: (d: { text: string }) => add({ k: 'note', text: d.text }),
      minimize_step: (d: MinimizeStep) => {
        setSteps((s) => [...(s ?? []), d])
        add({ k: 'step', text: d.phase === 'verify' && d.n != null ? `verify · reproduced ${d.k ?? 0}/${d.n}` : `${d.phase} · ${d.n_stunts} stunt${d.n_stunts === 1 ? '' : 's'} → ${d.verdict === 'fail' ? 'still CUT!' : d.verdict ?? '…'}` })
      },
      cut_ready: (d: { finding: Finding }) => {
        setFindings((f) => [...f.filter((x) => x.id !== d.finding.id), d.finding])
        add({ k: 'cut', text: `The Cut is ready: ${d.finding.minimal_stunts.length} stunt${d.finding.minimal_stunts.length === 1 ? '' : 's'}, reproduced ${d.finding.repro_k}/${d.finding.repro_n}.` })
      },
      finished: (d: { status: Campaign['status'] }) => {
        setStatus(d.status)
        add({ k: 'end', text: `Campaign ${d.status === 'finished' ? 'wrapped' : d.status}.` })
        close()
        camp.reload()
      },
      error: (d: { message?: string }) => add({ k: 'error', text: d?.message ?? String(d) }),
    }, () => setDropped(true))
    return close
  }, [loaded?.id, nonce]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!banner) return; const t = setTimeout(() => setBanner(null), 2600); return () => clearTimeout(t) }, [banner])

  const ordered = useMemo(() => [...cards.values()].sort((a, b) => b.index - a.index), [cards])
  const propNames = useMemo(() => [...new Set(ordered.flatMap((c) => c.props?.map((p) => p.name) ?? []))], [ordered])
  const activeProp = prop ?? findings[0]?.prop ?? propNames[0] ?? null
  const spark = useMemo(() => ordered
    .filter((c) => c.verdict && (c.purpose === 'baseline' || c.purpose === 'search' || c.purpose === 'manual'))
    .map((c) => ({ c, w: worstMargin(c, activeProp) }))
    .filter((x) => x.w)
    .map(({ c, w }) => ({ index: c.index, margin: w!.margin as number, failed: c.verdict === 'fail', unit: w!.margin_unit }))
    .reverse(), [ordered, activeProp])

  if (camp.loading && !camp.data) return <div className="page"><Frames n={1} h={120} label="Loading campaign" /><Frames n={4} h={88} /></div>
  if (camp.error) return <div className="page"><ErrorPanel error={camp.error} onRetry={camp.reload} /></div>
  const c = camp.data!
  const st = status ?? c.status
  const running = st === 'running'
  const target = targets.data?.find((t) => t.id === c.target_id)
  const sim = c.target_kind === 'sim'
  const nDone = ordered.filter((x) => x.verdict).length
  const nFail = ordered.filter((x) => x.verdict === 'fail').length
  const nSearch = ordered.filter((x) => x.verdict && x.purpose === 'search').length // the budget counts search takes only
  const rolling = ordered.find((x) => !x.verdict)
  const allSteps = steps ?? findings[findings.length - 1]?.minimize_steps ?? []

  const stop = async () => {
    setStopping(true); setStopErr(null)
    try { await api.stopCampaign(id) } catch (e) { setStopErr(e as ApiError); setStopping(false) }
  }

  const statusLine = running
    ? stopping ? 'Stopping after the current take…'
      : rolling ? `Rolling take ${takeNo(rolling.index)} · ${nSearch} of ${c.budget} search takes done${nFail ? ` · ${nFail} CUT!` : ''}`
      : `${nSearch} of ${c.budget} search takes done · ${nDone} takes in all`
    : `${st === 'finished' ? 'Wrapped' : st === 'stopped' ? 'Stopped' : 'Ended with error'} · ${nDone} takes · ${nFail} CUT! · ${findings.length} cut${findings.length === 1 ? '' : 's'}`

  const campaignVerdict = running ? <Verdict v={null} size="lg" />
    : findings.length || nFail ? <Verdict v="fail" size="lg" />
    : st === 'error' ? <Verdict v="error" size="lg" />
    : st === 'stopped' ? <span className="verdict verdict-lg v-invalid"><Square aria-hidden /><span>STOPPED</span></span>
    : <Verdict v="pass" size="lg" />

  return (
    <div className={`camp ${drawer ? 'drawer-open' : ''}`}>
      <div className="camp-main page">
        <Slate
          eyebrow={<><a href={href('campaigns')}>Campaigns</a> / {c.id}</>}
          scene={c.scene_name}
          take={{ label: 'TAKES', value: `${takeNo(nSearch)}/${c.budget}` }}
          cells={[
            { label: 'Strategy', value: <span className="row">{c.strategy === 'agent' ? <Bot aria-hidden className="ico" /> : <Dices aria-hidden className="ico" />}{c.strategy === 'agent' ? `Stunt Coordinator · ${c.model ?? ''}` : 'Random search'}</span> },
            { label: 'Roll', value: <span>{c.target_name} <KindBadge kind={c.target_kind} qnx={target?.qnx} arch={target?.arch} /></span> },
            { label: 'Seed', value: <span className="mono">{c.seed}</span> },
            { label: 'Started', value: <span className="mono">{when(c.started_at)}</span> },
            { label: 'Status', value: <CampaignStatus status={st} /> },
          ]}
          verdict={campaignVerdict}
        />
        <div className="budget" aria-hidden><span style={{ width: `${Math.min(100, (nSearch / Math.max(c.budget, 1)) * 100)}%` }} /></div>

        <div className="camp-bar">
          <p className="camp-status" role="status" aria-live="polite">{running && <span className="rec-dot" />}{statusLine}</p>
          <div className="row">
            {running && <button className="btn btn-danger mut" onClick={stop} disabled={stopping}><Square aria-hidden />{stopping ? 'Stopping…' : 'Stop'}</button>}
            {!running && <a className="btn" href={href('campaigns', id, 'report')}><FileText aria-hidden />Report</a>}
            <button className="btn drawer-toggle" onClick={() => setDrawer((d) => !d)} aria-expanded={drawer} aria-controls="coord">
              {drawer ? <PanelRightClose aria-hidden /> : <PanelRightOpen aria-hidden />}Coordinator log
            </button>
          </div>
        </div>
        {sim && <SimBanner what="campaign" />}
        {stopErr && <ErrorPanel error={stopErr} title="Stop failed" />}
        {c.error && <ErrorPanel error={new Error(c.error)} title="Campaign error" />}
        {dropped && running && (
          <div className="note row">Live stream interrupted.
            <button className="btn btn-sm" onClick={() => { setDropped(false); setNonce((n) => n + 1) }}><RefreshCw aria-hidden />Reconnect</button></div>
        )}

        {findings.map((f) => <TheCut key={f.id} f={f} campaignId={id} />)}
        {allSteps.length > 0 && <Minimizer steps={allSteps} />}

        <section className="panel spark-panel" aria-labelledby="sp-h">
          <div className="panel-head">
            <div>
              <h2 id="sp-h" className="h3">Closing in</h2>
              <p className="faint xs">Worst margin per search take. Below zero is a CUT!</p>
            </div>
            {propNames.length > 1 && (
              <select className="select select-sm mono" aria-label="Property to chart" value={activeProp ?? ''} onChange={(e) => setProp(e.target.value)}>
                {propNames.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            )}
            {propNames.length === 1 && <span className="mono xs faint">{activeProp}</span>}
          </div>
          <div className="panel-body">
            {spark.length ? <Sparkline points={spark} unit={spark[0].unit} /> : <p className="faint small">Margins appear as takes wrap.</p>}
          </div>
        </section>

        <section aria-labelledby="fs-h">
          <div className="spread section-head">
            <h2 id="fs-h" className="h2">Film strip</h2>
            <span className="faint xs">Newest first · <kbd>↑</kbd><kbd>↓</kbd> to move, <kbd>Enter</kbd> to open</span>
          </div>
          {ordered.length === 0
            ? (running ? <Frames n={3} h={88} label="Waiting for the first take" /> : <Empty title="No takes yet.">Every stunt starts with a baseline.</Empty>)
            : <FilmStrip cards={ordered} hyps={hyps} prop={activeProp} newest={newest} />}
        </section>
      </div>

      <aside id="coord" className="drawer" aria-labelledby="coord-h">
        <div className="drawer-head">
          <div>
            <div className="eyebrow">{c.strategy === 'agent' ? c.model ?? 'agent' : 'seeded random'}</div>
            <h2 id="coord-h" className="h2">Stunt Coordinator</h2>
          </div>
          <button className="btn btn-sm btn-ghost btn-icon drawer-close" onClick={() => setDrawer(false)} aria-label="Close coordinator log"><PanelRightClose aria-hidden /></button>
        </div>
        <p className="drawer-note faint xs">The Coordinator proposes where to look. The on-target oracle alone decides PASS or CUT!.</p>
        <ol className="clog" role="log" aria-live="polite" aria-label="Coordinator log">
          {log.length === 0 && <li className="faint small">{running ? 'Listening…' : 'No log entries.'}</li>}
          {log.map((e, i) => <LogItem key={i} e={e} />)}
        </ol>
      </aside>

      {banner && (
        <div className="cut-banner" role="alert" onClick={() => setBanner(null)}>
          <div className="clapper" aria-hidden><span className="clapper-top" /><span className="clapper-base" /></div>
          <div className="cut-word">CUT!</div>
          <div className="cut-sub mono">TAKE {takeNo(banner.index)}{banner.prop ? ` · ${banner.prop}` : ''}</div>
        </div>
      )}
    </div>
  )
}

function LogItem({ e }: { e: LogEntry }) {
  switch (e.k) {
    case 'hypothesis': return <li className="clog-hyp"><span className="clog-tag">HYPOTHESIS · T{takeNo(e.index)}</span><q>{e.text}</q></li>
    case 'note': return <li className="clog-note"><span className="clog-tag">NOTE</span>{e.text}</li>
    case 'take': return <li className="clog-take mono"><span>T{takeNo(e.index)}</span><Verdict v={e.verdict} /><span className="faint">{e.detail}</span></li>
    case 'step': return <li className="clog-step mono"><Scissors aria-hidden className="ico" />{e.text}</li>
    case 'cut': return <li className="clog-cut"><b>{e.text}</b></li>
    case 'end': return <li className="clog-end mono">{e.text}</li>
    case 'error': return <li className="clog-err" role="alert">{e.text}</li>
  }
}

function FilmStrip({ cards, hyps, prop, newest }: { cards: Card[]; hyps: Record<number, string>; prop: string | null; newest: string | null }) {
  const [active, setActive] = useState(0)
  const refs = useRef<(HTMLAnchorElement | null)[]>([])
  const focus = (i: number) => { const j = Math.max(0, Math.min(cards.length - 1, i)); setActive(j); refs.current[j]?.focus() }
  const onKey = (e: KeyboardEvent) => {
    const k = e.key
    if (k === 'ArrowDown' || k === 'j') { e.preventDefault(); focus(active + 1) }
    else if (k === 'ArrowUp' || k === 'k') { e.preventDefault(); focus(active - 1) }
    else if (k === 'Home') { e.preventDefault(); focus(0) }
    else if (k === 'End') { e.preventDefault(); focus(cards.length - 1) }
  }
  return (
    <ol className="strip" onKeyDown={onKey} aria-label="Takes in this campaign">
      {cards.map((c, i) => {
        const w = worstMargin(c, prop) ?? worstMargin(c, null)
        const hyp = c.hypothesis ?? hyps[c.index]
        return (
          <li key={c.id} className={`frame frame-${c.verdict ?? 'running'} ${c.id === newest ? 'frame-new' : ''}`}>
            <a
              ref={(el) => { refs.current[i] = el }}
              href={href('takes', c.id)}
              className="frame-link"
              tabIndex={i === active ? 0 : -1}
              onFocus={() => setActive(i)}
              aria-label={`Take ${c.index}, ${c.purpose}, ${c.verdict === 'fail' ? 'CUT' : c.verdict ?? 'rolling'}${w ? `, margin ${margin(w.margin, w.margin_unit)}` : ''}`}
            >
              <span className="frame-no num">{takeNo(c.index)}</span>
              <span className="frame-body">
                <span className="row"><span className="purpose">{c.purpose}</span>{c.stunts.length > 0 && <span className="faint xs mono">{c.stunts.length} stunt{c.stunts.length === 1 ? '' : 's'}</span>}</span>
                {hyp && <q className="frame-hyp">{hyp}</q>}
                <StuntChips stunts={c.stunts} />
              </span>
              <span className="frame-result">
                <Verdict v={c.verdict} />
                <span className={`frame-margin num ${w && w.margin! < 0 ? 't-cut' : ''}`}>{w ? margin(w.margin, w.margin_unit) : c.verdict ? '—' : ''}</span>
                {w && <span className="faint xs mono">{w.name}</span>}
              </span>
            </a>
          </li>
        )
      })}
    </ol>
  )
}

function Minimizer({ steps }: { steps: MinimizeStep[] }) {
  const shrink = steps.filter((s) => s.phase !== 'verify')
  const verify = [...steps].reverse().find((s) => s.phase === 'verify' && s.n != null)
  const seq = shrink.map((s) => s.n_stunts).filter((n, i, a) => i === 0 || n !== a[i - 1])
  return (
    <section className="panel minimizer" aria-labelledby="mz-h">
      <div className="panel-head">
        <div>
          <h2 id="mz-h" className="h3">In the edit · delta debugging</h2>
          <p className="faint xs">Remove stunts and shrink their parameters while the failure persists.</p>
        </div>
        {seq.length > 0 && <span className="mz-seq num" aria-label={`Stunt count ${seq.join(' to ')}`}>{seq.join(' → ')}</span>}
      </div>
      <ol className="mz-steps">
        {shrink.map((s, i) => (
          <li key={i} className="mz-step" style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}>
            <span className="purpose">{s.phase}</span>
            <span className="mz-blocks" aria-label={`${s.n_stunts} stunts`}>{Array.from({ length: s.n_stunts }, (_, j) => <i key={j} />)}</span>
            <span className="num faint">{s.n_stunts} stunt{s.n_stunts === 1 ? '' : 's'}</span>
            <span className="grow" />
            <Verdict v={s.verdict} />
            {s.take_id && <a className="btn btn-sm btn-ghost" href={href('takes', s.take_id)} aria-label="Open take">Take<ExternalLink aria-hidden /></a>}
          </li>
        ))}
      </ol>
      {verify && (
        <div className="mz-verify">
          <span className="label">Repro check</span>
          <span className="mz-cells" aria-hidden>
            {Array.from({ length: verify.n! }, (_, j) => <i key={j} className={j < (verify.k ?? 0) ? 'on' : ''} />)}
          </span>
          <span className="num">{verify.k ?? 0}/{verify.n} reproduced</span>
        </div>
      )}
    </section>
  )
}

function TheCut({ f, campaignId }: { f: Finding; campaignId: string }) {
  const solid = f.repro_k === f.repro_n
  return (
    <section className="cut-card" aria-labelledby={`cut-${f.id}`}>
      <div className="cut-head">
        <div>
          <div className="eyebrow">Finding · {f.prop}</div>
          <h2 id={`cut-${f.id}`} className="cut-title"><Scissors aria-hidden />The Cut</h2>
        </div>
        <div className="cut-repro">
          <span className="label">Reproduced</span>
          <span className={`cut-k num ${solid ? '' : 't-hazard'}`}>{f.repro_k}<span className="faint">/{f.repro_n}</span></span>
          <span className="faint xs">{f.original_stunts.length} → {f.minimal_stunts.length} stunt{f.minimal_stunts.length === 1 ? '' : 's'}</span>
        </div>
      </div>
      <div className="cut-sentences">
        {f.minimal_stunts.map((s, i) => <p key={i}>{stuntSentence(s)}</p>)}
        <p className="cut-then">→ <span className="t-cut">CUT!</span> <span className="mono">{f.prop}</span> is violated.</p>
      </div>
      <div className="chips">{f.minimal_stunts.map((s, i) => <StuntChip key={i} s={s} />)}</div>
      {f.mechanism && <p className="cut-mech"><span className="label">Mechanism</span>{f.mechanism}</p>}
      <div className="cut-foot">
        <code className="faint xs">{f.cut_path}</code>
        <div className="row wrap">
          <CopyButton text={f.cut_yaml} label="Copy YAML" className="btn btn-primary" />
          <CopyButton text={f.cut_cli} label="Copy CLI" />
          <a className="btn" href={href('takes', f.original_take)}><ExternalLink aria-hidden />Open take</a>
          <a className="btn" href={href('campaigns', campaignId, 'report')}><FileText aria-hidden />Open report</a>
        </div>
      </div>
    </section>
  )
}
