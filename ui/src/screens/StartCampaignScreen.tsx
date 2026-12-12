import { StartCampaign } from '../components/StartCampaign'
import { PageHead } from '../components/ui'

export function StartCampaignScreen() {
  return (
    <div className="page page-narrow">
      <PageHead crumbs={[['Campaigns', ['campaigns']], ['New']]} title="Start a campaign"
        lede="Pick a scene and a target, choose how to search, and set a budget. Every failure found is minimised into a Cut and verified ten times." />
      <section className="panel"><div className="panel-body"><StartCampaign /></div></section>
    </div>
  )
}
