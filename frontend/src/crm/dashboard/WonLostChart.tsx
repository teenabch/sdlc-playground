// Deals won and lost per month (spec R6.4, D4.1): Won in Sea Green, Lost in neutral grey, with
// 4px rounded tops. The current month is a lighter tint, marked "so far". A month with none
// shows a 2px stub, so a zero reads as zero rather than as missing.

import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Tooltip,
  XAxis,
  YAxis,
  usePlotArea,
  type BarShapeProps,
} from 'recharts'
import type { Dashboard } from '../queries'
import { AXIS_TICK, ChartEmpty, FiguresTable, GRID, longMonth, monthLabel, TooltipBox } from './chartParts'

const WON = { fill: 'var(--color-primary)', current: 'var(--color-won-so-far)' }
const LOST = { fill: 'var(--color-neutral)', current: 'var(--color-lost-so-far)' }

type Row = Dashboard['monthly'][number] & { label: string }

function MonthBar(colors: typeof WON) {
  return function Shape(props: BarShapeProps) {
    const { x = 0, y = 0, width = 0, height = 0, payload } = props as BarShapeProps & { payload: Row }
    const fill = payload.current ? colors.current : colors.fill
    const base = y + height
    if (height <= 0) return <rect x={x} y={base - 2} width={width} height={2} rx={1} fill={GRID} />
    const r = Math.min(4, width / 2, height)
    return (
      <path
        d={`M${x},${base} V${y + r} q0,-${r} ${r},-${r} h${width - 2 * r} q${r},0 ${r},${r} V${base} Z`}
        fill={fill}
      />
    )
  }
}
const WonBar = MonthBar(WON)
const LostBar = MonthBar(LOST)

/** "so far" above the current month, at the top of the plot. */
function SoFar(props: { x?: number | string; width?: number | string; index?: number; rows: Row[] }) {
  const plot = usePlotArea()
  const { x, width, index, rows } = props
  if (!plot || index === undefined || !rows[index]?.current) return null
  // The label sits over the pair of bars, which starts at the Won bar.
  const cx = Number(x) + Number(width) + 1
  return (
    <text
      x={cx}
      y={plot.y - 6}
      textAnchor="middle"
      style={{ fill: 'var(--color-ink)', fontSize: 11, fontFamily: 'var(--font-sans)' }}
    >
      so far
    </text>
  )
}

/** Whole-number steps from 1, at least up to 3, so a quiet month still reads. */
function countTicks(max: number): number[] {
  const top = Math.max(3, max)
  const step = Math.ceil(top / 4)
  const ticks: number[] = []
  for (let t = step; t < top + step; t += step) ticks.push(t)
  return ticks
}

export function WonLostChart({ data }: { data: Dashboard }) {
  const rows: Row[] = data.monthly.map((m) => ({ ...m, label: monthLabel(m.month) }))
  const ticks = countTicks(Math.max(...rows.map((r) => Math.max(r.won, r.lost))))
  const empty = rows.every((r) => r.won === 0 && r.lost === 0)
  // With more than six months, every other month is labelled, always keeping this one.
  const everyOther = rows.length > 6

  return (
    <section
      aria-label="Deals won and lost"
      className="flex min-h-0 min-w-0 flex-col rounded-panel bg-panel px-5 pt-[18px] pb-3"
    >
      <div className="mb-1 flex items-baseline gap-2.5">
        <h2 className="m-0 text-section font-semibold">Deals won and lost</h2>
        <div className="ml-auto flex gap-3.5 text-small text-ink-muted" aria-hidden="true">
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block size-2 rounded-full" style={{ background: WON.fill }} />
            Won
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block size-2 rounded-full" style={{ background: LOST.fill }} />
            Lost
          </span>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        <BarChart
          title={`Deals won and lost per month, ${data.range.label}`}
          desc="Use the left and right arrow keys to read each month. The figures are also in a table."
          data={rows}
          responsive
          style={{ width: '100%', height: '100%' }}
          margin={{ top: 22, right: 0, bottom: 0, left: 0 }}
          barGap={2}
          barSize={10}
        >
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={AXIS_TICK}
            interval={0}
            tickFormatter={(label: string, i: number) => (everyOther && (rows.length - 1 - i) % 2 ? '' : label)}
            tickMargin={6}
          />
          <YAxis
            orientation="right"
            axisLine={false}
            tickLine={false}
            tick={AXIS_TICK}
            width={28}
            ticks={ticks}
            domain={[0, ticks[ticks.length - 1]]}
            allowDecimals={false}
          />
          <Tooltip
            cursor={{ fill: 'var(--color-chart-hover)' }}
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as Row | undefined
              if (!active || !row) return null
              return (
                <TooltipBox
                  title={`${longMonth(row.month)}${row.current ? ', so far' : ''}`}
                  rows={[
                    { label: 'won', value: String(row.won), color: WON.fill },
                    { label: 'lost', value: String(row.lost), color: LOST.fill },
                  ]}
                />
              )
            }}
          />
          <Bar dataKey="won" name="Won" shape={WonBar} isAnimationActive={false}>
            <LabelList dataKey="won" content={(p) => <SoFar x={p.x} width={p.width} index={p.index} rows={rows} />} />
          </Bar>
          <Bar dataKey="lost" name="Lost" shape={LostBar} isAnimationActive={false} />
        </BarChart>
        {empty && <ChartEmpty>No deals won or lost in this range yet.</ChartEmpty>}
      </div>
      <FiguresTable
        caption={`Deals won and lost per month, ${data.range.label}`}
        head={['Month', 'Won', 'Lost']}
        rows={rows.map((r) => [longMonth(r.month) + (r.current ? ' (so far)' : ''), r.won, r.lost])}
      />
    </section>
  )
}
