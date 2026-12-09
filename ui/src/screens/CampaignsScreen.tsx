import { Plus } from 'lucide-react'
import { api, useApi } from '../api'
import { href } from '../router'
import { CampaignTable } from '../components/Tables'
import { Empty, ErrorPanel, Frames, PageHead } from '../components/ui'

export function CampaignsScreen() {
  const campaigns = useApi(api.campaigns, [])
  return (
    <div className="page">
      <PageHead eyebrow="Fault searches" title="Campaigns">
        <a className="btn btn-primary mut" href={href('campaigns', 'new')}><Plus aria-hidden />New campaign</a>
      </PageHead>
      <section className="panel">
        {campaigns.loading && !campaigns.data ? <div className="panel-body"><Frames n={4} h={40} /></div>
          : campaigns.error ? <div className="panel-body"><ErrorPanel error={campaigns.error} onRetry={campaigns.reload} /></div>
          : !campaigns.data!.length ? <Empty title="No campaigns yet." action={<a className="btn mut" href={href('campaigns', 'new')}>Start one</a>}>A campaign rolls take after take, hunting for the stunt that makes your app miss a requirement.</Empty>
          : <CampaignTable rows={campaigns.data!} />}
      </section>
    </div>
  )
}
