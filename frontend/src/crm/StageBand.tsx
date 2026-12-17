// The band of the four open stages (spec R6.2, D4.1, D4.4), on the board's summary strip
// and the dashboard: each block sized by its value, with 2px gaps. Every block prints its
// stage's name, so the color never carries it alone.
//
// A small stage still gets a fair share of the width (96px of a 400px band), as the mockup
// does, so its label fits; when the band is narrower, every block shrinks together.

import { Link } from 'react-router'
import { money, shortMoney } from '../lib/format'
import { STAGE } from './deals'
import type { StageKey } from './queries'

export type BandStage = { stage: StageKey; value: number; count: number }

const deals = (n: number) => `${n} ${n === 1 ? 'deal' : 'deals'}`

/** The share of the band a stage gets at least, whatever its value. */
const FLOOR = 96 / 400

export function StageBand({ stages, linkTo }: { stages: BandStage[]; linkTo?: string }) {
  const total = stages.reduce((sum, s) => sum + s.value, 0)
  return (
    <ul aria-label="Open pipeline by stage" className="m-0 flex h-[76px] min-w-0 list-none gap-0.5 p-0">
      {stages.map(({ stage, value, count }) => {
        const info = STAGE[stage]
        const label = `${info.label}: ${money(value)} in ${deals(count)}`
        const body = (
          <>
            <span className="truncate text-label font-semibold">{info.label}</span>
            <span className="nums truncate text-body font-medium">{shortMoney(value)}</span>
            <span className="truncate text-small">{deals(count)}</span>
          </>
        )
        const className = 'flex h-full flex-col justify-center gap-px overflow-hidden px-2.5'
        return (
          <li
            key={stage}
            title={label}
            className="min-w-0 overflow-hidden first:rounded-l-[6px] last:rounded-r-[6px]"
            // With nothing in the pipeline, the four blocks share the width equally.
            style={{
              flex: `${total === 0 ? 1 : Math.max(value, total * FLOOR)} 1 0`,
              background: info.blockFill,
              color: info.blockText,
            }}
          >
            {linkTo ? (
              <Link to={linkTo} aria-label={label} className={`${className} hover:brightness-95`}>
                {body}
              </Link>
            ) : (
              <div className={className}>{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
