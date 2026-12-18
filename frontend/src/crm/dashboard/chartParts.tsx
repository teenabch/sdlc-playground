// What the dashboard's charts share: month labels, the tooltip box, axis text, and a table of
// each chart's figures for screen readers, so no value is only in a picture or on hover.

import type { ReactNode } from 'react'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** "2026-03" as "Mar". */
export const monthLabel = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1]
/** "2026-03" as "March 2026". */
export const longMonth = (month: string) => `${LONG_MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`

/** Chart text is in ink, in JetBrains Mono at 12px (D2.1, D4.1). */
export const AXIS_TICK = {
  fill: 'var(--color-ink)',
  fontSize: 12,
  fontFamily: 'var(--font-mono)',
}
/**
 * A round top for a money axis, so its four steps read as round amounts: $20k, $40k, $60k, $80k.
 * Zero gives a small axis, so an empty chart still has one.
 */
export function niceMax(value: number): number {
  if (value <= 0) return 1000
  // The smallest round step whose four steps reach the value.
  for (let scale = 1; ; scale *= 10) {
    for (const step of [250, 500, 1000, 2000, 2500, 5000].map((s) => s * scale)) if (value <= step * 4) return step * 4
  }
}

/** The four steps of an axis from zero to its top. */
export const quarterTicks = (max: number) => [0, max / 4, max / 2, (max * 3) / 4, max]

/** Pale horizontal grid lines only (D4.1). */
export const GRID = 'var(--color-grid)'

/** The hover readout: the value first and strong, then what it is (dataviz, interaction). */
export function TooltipBox({
  title,
  rows,
}: {
  title: string
  rows: { label: string; value: string; color?: string }[]
}) {
  return (
    <div className="rounded-control bg-panel px-3 py-2 text-small shadow-(--shadow-dialog)">
      <div className="mb-1 font-semibold">{title}</div>
      {rows.map((row) => (
        <div key={row.label} className="flex items-center gap-2">
          {row.color && (
            <span className="inline-block h-0.5 w-3 flex-none" style={{ background: row.color }} aria-hidden="true" />
          )}
          <span className="nums font-medium">{row.value}</span>
          <span className="text-ink-muted">{row.label}</span>
        </div>
      ))}
    </div>
  )
}

/**
 * The chart's figures as a table, for screen readers. The hiding goes on a wrapper: a table
 * doesn't clip its own rows, which would otherwise stretch the page.
 */
export function FiguresTable({ caption, head, rows }: { caption: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i}>
              {cells.map((cell, j) =>
                j === 0 ? (
                  <th key={j} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={j}>{cell}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A chart's designed empty state: one line in Instrument Serif, over the empty chart (R6.10). */
export function ChartEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="pointer-events-none absolute inset-x-0 top-1/2 m-0 -translate-y-1/2 px-6 text-center font-serif text-greeting text-ink">
      {children}
    </p>
  )
}
