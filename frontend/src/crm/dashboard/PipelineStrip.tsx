// The pipeline strip (spec R6.2, D4.1): open pipeline and its deal count, expected revenue as
// a share of it, and the band of the four open stages, which links to the Pipeline. These are
// figures for now, so the range doesn't apply to them.

import { Link } from 'react-router'
import { money, percent } from '../../lib/format'
import type { Dashboard } from '../queries'
import { StageBand } from '../StageBand'

function Figure({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="min-w-0">
      <div className="text-small font-semibold text-ink-muted">{label}</div>
      <div className="nums truncate text-figure font-medium">{value}</div>
      <div className="truncate text-small text-ink-muted">{sub}</div>
    </div>
  )
}

export function PipelineStrip({ pipeline }: { pipeline: Dashboard['pipeline'] }) {
  return (
    // On a narrow panel the two figures stack, so the band keeps room for its labels.
    <section aria-label="Open pipeline" className="@container flex-none rounded-panel bg-panel px-5 py-4">
      <div className="grid grid-cols-[170px_minmax(0,1fr)] items-center gap-x-5 gap-y-2 @[720px]:grid-cols-[auto_auto_minmax(0,1fr)]">
        <div className="flex flex-col gap-2 @[720px]:contents">
          <Figure
            label="Open pipeline"
            value={money(pipeline.value)}
            sub={`${pipeline.count} open ${pipeline.count === 1 ? 'deal' : 'deals'}`}
          />
          <Figure
            label="Expected revenue"
            value={money(pipeline.expected_revenue)}
            sub={`${percent(pipeline.expected_share)} of the open pipeline`}
          />
        </div>
        {pipeline.count === 0 ? (
          <p className="m-0 font-serif text-greeting">
            No open deals.{' '}
            <Link
              to="/pipeline"
              className="font-sans text-body font-semibold text-primary-text underline underline-offset-2"
            >
              Add one on the Pipeline
            </Link>
          </p>
        ) : (
          <StageBand stages={pipeline.stages} linkTo="/pipeline" />
        )}
      </div>
    </section>
  )
}
