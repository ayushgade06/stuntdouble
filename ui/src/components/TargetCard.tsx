import { useState, type FormEvent } from 'react'
import { Plus, Radio, Trash, X } from 'lucide-react'
import { api, ApiError } from '../api'
import type { Target } from '../types'
import { num, when } from '../format'
import { CopyButton, ErrorPanel, Hinted, KindBadge, StatusDot } from './ui'

export function TargetCard({ t, onChanged }: { t: Target; onChanged: () => void }) {
  const [pinging, setPinging] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  const [rtt, setRtt] = useState<number | null>(null)

  const ping = async () => {
    setPinging(true); setErr(null)
    try {
      const r = await api.pingTarget(t.id)
      setRtt(r.rtt_ms)
      onChanged()
    } catch (e) {
      setErr(e as ApiError); setRtt(null)
      onChanged()
    } finally { setPinging(false) }
  }
  const remove = async () => {
    if (!confirm(`Remove target "${t.name}" from the host? Takes already recorded are kept.`)) return
    try { await api.deleteTarget(t.id); onChanged() } catch (e) { setErr(e as ApiError) }
  }

  const unreachable = t.status === 'offline' || (err != null && err.status === 502)
  const shownRtt = rtt ?? t.rtt_ms
  return (
    <article className={`target ${t.kind === 'sim' ? 'target-sim' : ''}`} aria-label={`Target ${t.name}`}>
      <div className="target-head">
        <StatusDot status={t.status} />
        <h3 className="target-name">{t.name}</h3>
        <span className="grow" />
        <button className="btn btn-sm mut" onClick={ping} disabled={pinging} aria-busy={pinging}>
          <Radio aria-hidden />{pinging ? 'Pinging…' : 'Ping'}
        </button>
        <button className="btn btn-sm btn-ghost btn-icon mut" onClick={remove} aria-label={`Remove target ${t.name}`} title="Remove target">
          <Trash aria-hidden />
        </button>
      </div>
      <KindBadge kind={t.kind} qnx={t.qnx} arch={t.arch} />
      <dl className="target-meta">
        <div><dt>Address</dt><dd className="mono">{t.host}:{t.port}</dd></div>
        <div><dt>RTT</dt><dd className="mono">{shownRtt != null ? `${num(shownRtt, 1)} ms` : '—'}</dd></div>
        <div><dt>CPUs</dt><dd className="mono">{t.cpus ?? '—'}</dd></div>
        <div><dt>Last seen</dt><dd className="mono">{when(t.last_seen)}</dd></div>
      </dl>
      {t.devices?.length > 0 && (
        <div className="target-devs">
          <div className="label">Devices</div>
          <ul>{t.devices.map((d) => <li key={d} className="mono">{d}</li>)}</ul>
        </div>
      )}
      {t.suts?.length > 0 && (
        <div className="target-devs">
          <div className="label">SUT allowlist</div>
          <ul>{t.suts.map((d) => <li key={d} className="mono">{d}</li>)}</ul>
        </div>
      )}
      {err && err.status !== 502 && <ErrorPanel error={err} />}
      {unreachable && (
        <div className="trouble" role="status">
          <div className="trouble-title">Target unreachable{err ? <span className="faint"> — {err.message}</span> : null}</div>
          {err?.hint && <p className="hint"><Hinted text={err.hint} /></p>}
          <p className="muted small">Check it from a terminal on this host:</p>
          <div className="cmd">
            <code>sd target ping {t.name}</code>
            <CopyButton text={`sd target ping ${t.name}`} label="Copy" className="btn btn-sm btn-ghost" />
          </div>
          <p className="muted small">
            QNX in QEMU? Forward the bridge port when you boot the guest:
          </p>
          <div className="cmd">
            <code>-netdev user,id=net0,hostfwd=tcp::7357-:7357</code>
            <CopyButton text="hostfwd=tcp::7357-:7357" label="Copy" className="btn btn-sm btn-ghost" />
          </div>
        </div>
      )}
    </article>
  )
}

export function AddTarget({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ name: '', host: '127.0.0.1', port: '7357', token: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  if (!open) {
    return <button className="btn add-target mut" onClick={() => setOpen(true)}><Plus aria-hidden />Add target</button>
  }
  const port = Number(f.port)
  const valid = f.name.trim() && f.host.trim() && Number.isInteger(port) && port > 0 && port < 65536 && f.token
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    setBusy(true); setErr(null)
    try {
      await api.addTarget({ name: f.name.trim(), host: f.host.trim(), port, token: f.token })
      setF({ name: '', host: '127.0.0.1', port: '7357', token: '' }); setOpen(false); onAdded()
    } catch (e2) { setErr(e2 as ApiError) } finally { setBusy(false) }
  }
  return (
    <form className="target target-form mut" onSubmit={submit} aria-label="Add target">
      <div className="spread">
        <h3 className="h3">New target</h3>
        <button type="button" className="btn btn-sm btn-ghost btn-icon" onClick={() => setOpen(false)} aria-label="Cancel"><X aria-hidden /></button>
      </div>
      <div className="form-grid">
        <div className="field"><label htmlFor="t-name">Name</label>
          <input id="t-name" className="input mono" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="qemu" autoFocus required /></div>
        <div className="field"><label htmlFor="t-host">Host</label>
          <input id="t-host" className="input mono" value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} required /></div>
        <div className="field"><label htmlFor="t-port">Port</label>
          <input id="t-port" className="input mono" inputMode="numeric" value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} required /></div>
        <div className="field"><label htmlFor="t-token">Bridge token</label>
          <input id="t-token" className="input mono" type="password" autoComplete="off" value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} required /></div>
      </div>
      <p className="hint">The token must match the one <code>sdd</code> was started with. It is stored on this host only.</p>
      {err && <ErrorPanel error={err} title="Could not add target" />}
      <div className="row"><button className="btn btn-primary" disabled={!valid || busy}>{busy ? 'Adding…' : 'Add target'}</button></div>
    </form>
  )
}
