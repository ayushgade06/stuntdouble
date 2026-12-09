import { href } from '../router'
import { StartCampaign } from '../components/StartCampaign'
import { PageHead } from '../components/ui'

export function StartCampaignScreen() {
  return (
    <div className="page">
      <PageHead eyebrow={<><a href={href('campaigns')}>Campaigns</a> / new</>} title="Call sheet" />
      <section className="panel panel-feature" style={{ maxWidth: 1040 }}>
        <div className="panel-body"><StartCampaign /></div>
      </section>
    </div>
  )
}
