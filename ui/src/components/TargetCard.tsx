import { useState, type FormEvent } from 'react'
import { Dialog } from 'radix-ui'
import { Plus, Radio, Trash2, X } from 'lucide-react'
import { api, ApiError } from '../api'
import type { Target } from '../types'
import { num, when } from '../format'
import { ActionButton, CmdLine, ErrorPanel, Hinted, KindBadge, StatusDot } from './ui'

export function TargetCard({ t, onChanged }: { t: Target; onChanged: () => void }) {
  const [pinging, setPinging] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  const [rtt, setRtt] = useState<number | null>(null)
  const [confirm, setConfirm] = useState(false)

  const ping = async () => {
    setPinging(true); setErr(null)
    try { setRtt((await api.pingTarget(t.id)).rtt_ms) } catch (e) { setErr(e as ApiError); setRtt(null) }
    finally { setPinging(false); onChanged() }
  }
  const remove = async () => {
    try { await api.deleteTarget(t.id); setConfirm(false); onChanged() } catch (e) { setErr(e as ApiError); setConfirm(false) }
  }

  const unreachable = t.status === 'offline' || (err != null && err.status === 502)
  const shownRtt = rtt ?? t.rtt_ms
  return (
    <article className={`target ${t.kind === 'sim' ? 'target-sim' : ''}`} aria-label={`Target ${t.name}`}>
      <div className="spread">
        <div className="row"><StatusDot status={t.status} /><h3 className="t-h2 mono">{t.name}</h3><KindBadge kind={t.kind} qnx={t.qnx} arch={t.arch} /></div>
        <div className="row">
          <ActionButton className="btn btn-sm" onClick={ping} disabled={pinging} aria-busy={pinging}><Radio aria-hidden />{pinging ? 'Pinging…' : 'Ping'}</ActionButton>
          <ActionButton className="btn btn-sm btn-ghost btn-icon" onClick={() => setConfirm(true)} aria-label={`Remove target ${t.name}`}><Trash2 aria-hidden /></ActionButton>
        </div>
      </div>
      <dl className="meta">
        <dt>Address</dt><dd className="mono">{t.host}:{t.port}</dd>
        <dt>RTT</dt><dd className="mono">{shownRtt != null ? `${num(shownRtt, 1)} ms` : '—'}</dd>
        <dt>CPUs</dt><dd className="mono">{t.cpus ?? '—'}</dd>
        <dt>Last seen</dt><dd className="mono">{when(t.last_seen)}</dd>
        {t.devices?.length > 0 && <><dt>Devices</dt><dd className="mono small">{t.devices.join('  ')}</dd></>}
        {t.suts?.length > 0 && <><dt>SUT allowlist</dt><dd className="mono small">{t.suts.map((s) => <div key={s}>{s}</div>)}</dd></>}
      </dl>
      {err && err.status !== 502 && <ErrorPanel error={err} />}
      {unreachable && (
        <div className="stack-sm trouble" role="status">
          <b>Target unreachable{err ? <span className="faint"> ({err.message})</span> : null}</b>
          {err?.hint && <p className="small muted"><Hinted text={err.hint} /></p>}
          <p className="small muted">Check it from a terminal on this host:</p>
          <CmdLine cmd={`sd target ping ${t.name}`} />
          <p className="small muted">QNX in QEMU? Forward the bridge port when you boot the guest:</p>
          <CmdLine cmd="-netdev user,id=net0,hostfwd=tcp::7357-:7357" label="Copy QEMU option" />
        </div>
      )}

      <Dialog.Root open={confirm} onOpenChange={setConfirm}>
        <Dialog.Portal>
          <Dialog.Overlay className="overlay" />
          <Dialog.Content className="dialog" style={{ top: '24vh' }}>
            <div className="panel-body stack">
              <Dialog.Title className="t-h2">Remove target “{t.name}”?</Dialog.Title>
              <Dialog.Description className="muted small">The host forgets its address and token. Takes and campaigns already recorded on it are kept.</Dialog.Description>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <Dialog.Close className="btn">Cancel</Dialog.Close>
                <button className="btn btn-danger" onClick={remove}><Trash2 aria-hidden />Remove target</button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </article>
  )
}

export function AddTarget({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ name: '', host: '127.0.0.1', port: '7357', token: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  if (!open) return <ActionButton className="btn add-target" onClick={() => setOpen(true)}><Plus aria-hidden />Add target</ActionButton>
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
    <form className="target" onSubmit={submit} aria-label="Add target">
      <div className="spread">
        <h3 className="t-h2">New target</h3>
        <button type="button" className="btn btn-sm btn-ghost btn-icon" onClick={() => setOpen(false)} aria-label="Cancel"><X aria-hidden /></button>
      </div>
      <div className="form-grid">
        <div className="field"><label htmlFor="t-name">Name</label><input id="t-name" className="input mono" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="qemu" autoFocus required /></div>
        <div className="field"><label htmlFor="t-host">Host</label><input id="t-host" className="input mono" value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} required /></div>
        <div className="field"><label htmlFor="t-port">Port</label><input id="t-port" className="input mono" inputMode="numeric" value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} required /></div>
        <div className="field"><label htmlFor="t-token">Bridge token</label><input id="t-token" className="input mono" type="password" autoComplete="off" value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} required /></div>
      </div>
      <p className="faint xs">The token must match the one <code>sdd</code> was started with. It is stored on this host only.</p>
      {err && <ErrorPanel error={err} title="Could not add target" />}
      <div className="row"><button className="btn btn-primary" disabled={!valid || busy}>{busy ? 'Adding…' : 'Add target'}</button></div>
    </form>
  )
}
