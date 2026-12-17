// The dashboard (spec R6, D4.1): how sales are going at a glance. Revenue is the one bold
// thing on the screen. It fits 1440 by 900 with no page scroll, and the Follow-ups and Recent
// activity panels scroll on their own.

import { PageHeader } from '../../components/PageHeader'
import { QueryState } from '../../components/QueryState'
import { FollowUps } from '../dashboard/FollowUps'
import { FunnelChart } from '../dashboard/FunnelChart'
import { PipelineStrip } from '../dashboard/PipelineStrip'
import { RangeControl, useRange } from '../dashboard/RangeControl'
import { RecentActivity } from '../dashboard/RecentActivity'
import { RevenuePanel } from '../dashboard/RevenuePanel'
import { WonLostChart } from '../dashboard/WonLostChart'
import { useDashboard } from '../queries'

/** "Good morning", "Good afternoon" or "Good evening", by the computer's clock. */
export function greeting(now: Date = new Date()): string {
  const hour = now.getHours()
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  return `Good ${part}. Here's where sales stand.`
}

export function DashboardPage() {
  const [range, setRange] = useRange()
  const dashboard = useDashboard(range)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="Dashboard" actions={<RangeControl range={range} onChange={setRange} />}>
        <span className="ml-1 font-serif text-greeting">{greeting()}</span>
      </PageHeader>
      <QueryState query={dashboard}>
        {(data) => (
          // While a new range loads, the old figures stay, faded, so nothing jumps.
          <div
            className={`grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_372px] gap-3 transition-opacity ${dashboard.isPlaceholderData ? 'opacity-60' : ''}`}
          >
            <div className="flex min-h-0 flex-col gap-3">
              <div className="flex min-h-[230px] flex-[1.3] flex-col">
                <RevenuePanel data={data} />
              </div>
              <PipelineStrip pipeline={data.pipeline} />
              <div className="grid min-h-[150px] flex-1 grid-cols-2 gap-3">
                <WonLostChart data={data} />
                <FunnelChart data={data} />
              </div>
            </div>
            <div className="flex min-h-0 flex-col gap-3">
              <FollowUps followUps={data.follow_ups} />
              <RecentActivity entries={data.recent} />
            </div>
          </div>
        )}
      </QueryState>
    </div>
  )
}
