import { ArrowRight } from 'lucide-react'
import { api, useApi } from '../api'
import { href } from '../router'
import { AddTarget, TargetCard } from '../components/TargetCard'
import { StartCampaign } from '../components/StartCampaign'
import { CampaignTable } from '../components/Tables'
import { Empty, ErrorPanel, Frames, PageHead } from '../components/ui'

export function SetScreen() {
  const targets = useApi(api.targets, [])
  const campaigns = useApi(api.campaigns, [])
  const recent = campaigns.data?.slice(0, 6)

  return (
    <div className="page">
      <PageHead eyebrow="Stage · targets and call sheet" title="The Set" />
      <div className="set-grid">
        <div className="stack">
          <section className="panel panel-feature" aria-labelledby="cs-h">
            <div className="panel-head">
              <div>
                <h2 id="cs-h" className="h2">Call sheet</h2>
                <p className="faint small">Start a campaign: the Stunt Coordinator searches for the fault that breaks your app.</p>
              </div>
            </div>
            <div className="panel-body"><StartCampaign /></div>
          </section>

          <section className="panel" aria-labelledby="rc-h">
            <div className="panel-head">
              <h2 id="rc-h" className="h2">Recent campaigns</h2>
              {!!campaigns.data?.length && <a className="btn btn-sm btn-ghost" href={href('campaigns')}>All campaigns<ArrowRight aria-hidden /></a>}
            </div>
            {campaigns.loading && !campaigns.data ? <div className="panel-body"><Frames n={3} h={36} /></div>
              : campaigns.error ? <div className="panel-body"><ErrorPanel error={campaigns.error} onRetry={campaigns.reload} /></div>
              : !recent?.length ? <Empty title="No campaigns yet.">Every stunt starts with a baseline. Fill in the call sheet above to roll the first one.</Empty>
              : <CampaignTable rows={recent} />}
          </section>
        </div>

        <section aria-labelledby="tg-h" className="targets">
          <div className="spread section-head">
            <h2 id="tg-h" className="h2">Targets</h2>
            <span className="faint small mono">{targets.data ? `${targets.data.filter((t) => t.status === 'online').length}/${targets.data.length} online` : ''}</span>
          </div>
          {targets.loading && !targets.data ? <Frames n={2} h={150} label="Loading targets" />
            : targets.error ? <ErrorPanel error={targets.error} onRetry={targets.reload} />
            : (
              <div className="stack">
                {targets.data!.length === 0 && (
                  <Empty title="No targets on set.">
                    Boot QNX with <code>sdd</code> (QEMU or a Pi 5) and add it here, or add the host simulator.
                  </Empty>
                )}
                {targets.data!.map((t) => <TargetCard key={t.id} t={t} onChanged={targets.reload} />)}
                <AddTarget onAdded={targets.reload} />
              </div>
            )}
        </section>
      </div>
    </div>
  )
}
