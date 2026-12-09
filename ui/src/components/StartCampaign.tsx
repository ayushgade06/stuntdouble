import { useEffect, useState, type FormEvent } from 'react'
import { Bot, Dices, Play } from 'lucide-react'
import { api, ApiError, useApi, useHealth } from '../api'
import { go } from '../router'
import { dur } from '../format'
import { ErrorPanel, Frames, Hinted } from './ui'

/** The call sheet: scene × target × SUT × strategy × budget × seed → POST /api/campaigns. */
export function StartCampaign({ compact = false }: { compact?: boolean }) {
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
  const valid = sceneId && targetId && Number.isInteger(b) && b > 0 && b <= 500 && Number.isInteger(sd) && sd >= 0 && !keyBlocked

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    setBusy(true); setErr(null)
    try {
      const r = await api.startCampaign({ scene_id: sceneId, target_id: targetId, strategy, budget: b, seed: sd, sut: sut || undefined })
      go('campaigns', r.campaign_id)
    } catch (e2) { setErr(e2 as ApiError) } finally { setBusy(false) }
  }

  if (scenes.loading && !scenes.data || targets.loading && !targets.data) return <Frames n={2} h={44} label="Loading call sheet" />
  if (scenes.error) return <ErrorPanel error={scenes.error} onRetry={scenes.reload} />
  if (targets.error) return <ErrorPanel error={targets.error} onRetry={targets.reload} />
  if (!scenes.data?.length) return <p className="muted">No scenes on the host yet. Create one with <code>sd scene new aeb-highway</code>, then come back.</p>
  if (!targets.data?.length) return <p className="muted">Add a target first — a QNX box running <code>sdd</code>, or the host simulator.</p>

  return (
    <form className={`callsheet ${compact ? 'callsheet-compact' : ''}`} onSubmit={submit} aria-label="Start campaign">
      <div className="callsheet-grid">
        <div className="field">
          <label htmlFor="cs-scene">Scene</label>
          <select id="cs-scene" className="select" value={sceneId} onChange={(e) => setSceneId(e.target.value)}>
            {scenes.data.map((s) => <option key={s.id} value={s.id}>{s.name} · {dur(s.duration_ms)} · {s.source}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cs-target">Target</label>
          <select id="cs-target" className="select" value={targetId} onChange={(e) => { setTargetId(e.target.value); setSut('') }}>
            {targets.data.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {t.kind === 'sim' ? 'SIMULATED (virtual time)' : t.kind === 'qnx' ? `QNX ${t.qnx ?? ''}` : 'unknown'} · {t.status}
              </option>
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
        <div className="field">
          <label id="cs-strat">Strategy</label>
          <div className="seg" role="group" aria-labelledby="cs-strat">
            <button type="button" aria-pressed={strategy === 'agent'} onClick={() => setStrategy('agent')}><Bot aria-hidden />Stunt Coordinator</button>
            <button type="button" aria-pressed={strategy === 'random'} onClick={() => setStrategy('random')}><Dices aria-hidden />Random</button>
          </div>
        </div>
        <div className="field field-narrow">
          <label htmlFor="cs-budget">Budget · takes</label>
          <input id="cs-budget" className="input mono" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} />
        </div>
        <div className="field field-narrow">
          <label htmlFor="cs-seed">Seed</label>
          <input id="cs-seed" className="input mono" inputMode="numeric" value={seed} onChange={(e) => setSeed(e.target.value)} />
        </div>
      </div>

      {target?.kind === 'sim' && (
        <p className="note note-sim">
          <b>Simulated target.</b> Takes run in the host simulator on virtual time — not on QNX. Results are labelled as such everywhere.
        </p>
      )}
      {target && target.status === 'offline' && (
        <p className="note">This target was offline at its last ping. Ping it on the Set before rolling, or the campaign will fail fast.</p>
      )}
      {keyBlocked && (
        <div className="note note-key" role="status">
          <div>
            <b>The Stunt Coordinator needs an Anthropic API key.</b>{' '}
            {err?.hint ? <Hinted text={err.hint} /> : <>Set <code>ANTHROPIC_API_KEY</code> on the host and restart <code>sd serve</code> — or search the same fault space with the seeded random strategy now. The oracle and minimizer are identical either way.</>}
          </div>
          <button type="button" className="btn btn-sm" onClick={() => { setStrategy('random'); setErr(null) }}><Dices aria-hidden />Use random strategy</button>
        </div>
      )}
      {err && err.code !== 'E_NO_API_KEY' && <ErrorPanel error={err} title={err.code === 'E_BUSY' ? 'Target is busy' : 'Could not start campaign'} />}

      <div className="callsheet-foot">
        <p className="faint small">
          {strategy === 'agent'
            ? <>The Coordinator ({health?.default_model ?? 'model'}) states a hypothesis before each take. The oracle — not the AI — decides pass or fail.</>
            : <>Seeded random sampling over the scene’s search space. Reproducible from the seed.</>}
        </p>
        <button className="btn btn-primary btn-lg mut" disabled={!valid || busy} aria-busy={busy}>
          <Play aria-hidden />{busy ? 'Rolling…' : 'Start campaign'}
        </button>
      </div>
    </form>
  )
}
