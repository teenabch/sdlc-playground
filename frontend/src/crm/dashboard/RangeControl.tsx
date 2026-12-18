// The range for the month-by-month figures (spec R6.1): the last 3, 6 or 12 months, or this
// year. Kept in the address, so a reload or a link keeps it. 12 months is the default.

import { useSearchParams } from 'react-router'
import type { RangeKey } from '../queries'

const RANGES: { key: RangeKey; label: string }[] = [
  { key: '3m', label: '3 months' },
  { key: '6m', label: '6 months' },
  { key: '12m', label: '12 months' },
  { key: 'ytd', label: 'This year' },
]
const DEFAULT: RangeKey = '12m'

/** The range in the address, and a way to change it. */
export function useRange(): [RangeKey, (range: RangeKey) => void] {
  const [params, setParams] = useSearchParams()
  const value = params.get('range')
  const range = RANGES.some((r) => r.key === value) ? (value as RangeKey) : DEFAULT
  const set = (next: RangeKey) =>
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        if (next === DEFAULT) updated.delete('range')
        else updated.set('range', next)
        return updated
      },
      { replace: true },
    )
  return [range, set]
}

export function RangeControl({ range, onChange }: { range: RangeKey; onChange: (range: RangeKey) => void }) {
  return (
    <div role="group" aria-label="Range" className="inline-flex gap-0.5 rounded-control bg-panel p-[3px]">
      {RANGES.map((r) => {
        const on = r.key === range
        return (
          <button
            key={r.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(r.key)}
            className={`rounded-[6px] px-3 py-[5px] text-label font-medium ${on ? 'bg-selected-bg text-selected-text' : 'text-ink-muted hover:text-ink'}`}
          >
            {r.label}
          </button>
        )
      })}
    </div>
  )
}
