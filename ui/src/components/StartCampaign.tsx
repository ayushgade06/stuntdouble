import { useEffect, useState, type FormEvent } from 'react'
import { Bot, Dices, FlaskConical, Gavel, KeyRound, Play } from 'lucide-react'
import { api, ApiError, REPLAY, useApi, useHealth } from '../api'
import { go, href } from '../router'
import { dur } from '../format'
import { ActionButton, ErrorPanel, Hinted, Skeleton } from './ui'

/** Scene × target × SUT × strategy × budget × seed → POST /api/campaigns. */
export function StartCampaign() {
  const health = useHealth()
  const scenes = useApi(api.scenes, [])
  const targets = useApi(api.targets, [])
  const [sceneId, setSceneId] = useState('')
  const [targetId, setTargetId] = useState('')
  const [sut, setSut] = useState('')
  const [strategy, setStrategy] = useState<'agent' | 'random'>('agent')
  const [budget, setBudget] = useState('30')
  const [seed, setSeed] = useState('42')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)

  useEffect(() => { if (!sceneId && scenes.data?.length) setSceneId(scenes.data[0].id) }, [scenes.data, sceneId])
  useEffect(() => {
    if (targetId || !targets.data?.length) return
    setTargetId((targets.data.find((t) => t.status === 'online') ?? targets.data[0]).id)
  }, [targets.data, targetId])

  const target = targets.data?.find((t) => t.id === targetId)
  const scene = scenes.data?.find((s) => s.id === sceneId)
  const noKey = health ? !health.anthropic_key : false
  const keyBlocked = strategy === 'agent' && (noKey || err?.code === 'E_NO_API_KEY')
  const b = Number(budget), sd = Number(seed)
  const budgetOk = Number.isInteger(b) && b > 0 && b <= 500
  const seedOk = Number.isInteger(sd) && sd >= 0
  const valid = sceneId && targetId && budgetOk && seedOk && !keyBlocked

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid || REPLAY) return
    setBusy(true); setErr(null)
    try {
      const r = await api.startCampaign({ scene_id: sceneId, target_id: targetId, strategy, budget: b, seed: sd, sut: sut || undefined })
      go('campaigns', r.campaign_id)
    } catch (e2) { setErr(e2 as ApiError) } finally { setBusy(false) }
  }

  if ((scenes.loading && !scenes.data) || (targets.loading && !targets.data)) return <Skeleton n={3} h={48} label="Loading scenes and targets" />
  if (scenes.error) return <ErrorPanel error={scenes.error} onRetry={scenes.reload} />
  if (targets.error) return <ErrorPanel error={targets.error} onRetry={targets.reload} />
  if (!scenes.data?.length) return <p className="muted">No scenes on the host yet. Create one with <code>sd scene new aeb-highway</code>, then come back.</p>
  if (!targets.data?.length) return <p className="muted">Add a target first: a QNX box running <code>sdd</code>, or the host simulator. See <a href={href('targets')}>Targets</a>.</p>

  return (
    <form className="callsheet" onSubmit={submit} aria-label="Start campaign">
      <fieldset className="cs-block">
        <legend>What to test</legend>
        <div className="cs-grid">
          <div className="field">
            <label htmlFor="cs-scene">Scene</label>
            <select id="cs-scene" className="select" value={sceneId} onChange={(e) => setSceneId(e.target.value)}>
              {scenes.data.map((s) => <option key={s.id} value={s.id}>{s.name} ({dur(s.duration_ms)}, {s.source})</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cs-target">Target</label>
            <select id="cs-target" className="select" value={targetId} onChange={(e) => { setTargetId(e.target.value); setSut('') }}>
              {targets.data.map((t) => (
                <option key={t.id} value={t.id}>{t.name}: {t.kind === 'sim' ? 'simulated, virtual time' : t.kind === 'qnx' ? `QNX ${t.qnx ?? ''}` : 'unknown'} ({t.status})</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cs-sut">System under test</label>
            <select id="cs-sut" className="select mono" value={sut} onChange={(e) => setSut(e.target.value)}>
              <option value="">Scene default{scene?.sut ? ` (${scene.sut.path})` : ''}</option>
              {(target?.suts ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
        {target?.kind === 'sim' && <p className="note note-sim" style={{ marginTop: 12 }}><FlaskConical aria-hidden /><span><b>Simulated target.</b> Takes run in the host simulator in virtual time, not on QNX. Every result is labelled that way.</span></p>}
        {target?.status === 'offline' && <p className="note" style={{ marginTop: 12 }}>This target was offline at its last ping. Ping it under Targets first, or the campaign will fail fast.</p>}
      </fieldset>

      <fieldset className="cs-block">
        <legend>How to search</legend>
        <div className="strategy-cards" role="radiogroup" aria-label="Search strategy">
          <button type="button" role="radio" aria-checked={strategy === 'agent'} className="strategy-card ai" onClick={() => setStrategy('agent')}>
            <Bot aria-hidden />
            <span><b>Stunt Coordinator</b><span className="faint small">Claude ({health?.default_model ?? 'model'}) reads the scene and the SUT's written spec, states a hypothesis, and aims each stunt.</span></span>
          </button>
          <button type="button" role="radio" aria-checked={strategy === 'random'} className="strategy-card" onClick={() => setStrategy('random')}>
            <Dices aria-hidden />
            <span><b>Seeded random</b><span className="faint small">Uniform sampling over the scene's fault search space. Reproducible from the seed; needs no API key.</span></span>
          </button>
        </div>
        <p className="faint xs row" style={{ marginTop: 10 }}><Gavel aria-hidden width={14} />Either way, the on-target oracle decides every verdict and ddmin builds every Cut.</p>
        {keyBlocked && (
          <div className="note note-ai" role="status" style={{ marginTop: 12 }}>
            <KeyRound aria-hidden />
            <div className="grow">
              <b>The Stunt Coordinator needs an Anthropic API key on the host.</b>{' '}
              {err?.hint ? <Hinted text={err.hint} /> : <>Set <code>ANTHROPIC_API_KEY</code> and restart <code>sd serve</code>, or search the same fault space with the random strategy now.</>}
            </div>
            <button type="button" className="btn btn-sm" onClick={() => { setStrategy('random'); setErr(null) }}><Dices aria-hidden />Use random</button>
          </div>
        )}
      </fieldset>

      <fieldset className="cs-block">
        <legend>Budget</legend>
        <div className="cs-grid cs-grid-narrow">
          <div className="field">
            <label htmlFor="cs-budget">Search takes</label>
            <input id="cs-budget" className="input mono" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} aria-invalid={!budgetOk} />
            {!budgetOk && <span className="xs c-fail">A whole number from 1 to 500.</span>}
          </div>
          <div className="field">
            <label htmlFor="cs-seed">Seed</label>
            <input id="cs-seed" className="input mono" inputMode="numeric" value={seed} onChange={(e) => setSeed(e.target.value)} aria-invalid={!seedOk} />
            {!seedOk && <span className="xs c-fail">A whole number, 0 or more.</span>}
          </div>
        </div>
      </fieldset>

      {err && err.code !== 'E_NO_API_KEY' && <ErrorPanel error={err} title={err.code === 'E_BUSY' ? 'Target is busy' : 'Could not start the campaign'} />}
      <div className="cs-foot">
        <p className="faint xs">Minimisation and 10× verification run after each new failure and do not count against the budget.</p>
        <ActionButton className="btn btn-primary btn-lg" type="submit" disabled={!valid || busy} aria-busy={busy}
          reason={keyBlocked ? 'The Stunt Coordinator needs an API key on the host.' : !valid ? 'Fix the highlighted fields first.' : undefined}>
          <Play aria-hidden />{busy ? 'Starting…' : 'Start campaign'}
        </ActionButton>
      </div>
    </form>
  )
}
