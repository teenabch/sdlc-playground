// Revenue won (spec R6.2, R6.3, D4.1): the largest figure on the screen, over a solid Sea
// Green area that runs to the panel's edges, under a 2px Midnight line. The current month is
// a dashed segment marked "so far", so an unfinished month doesn't look like a fall.

import {
  AreaRevealShape,
  ComposedChart,
  Area,
  CartesianGrid,
  Line,
  Text,
  Tooltip,
  XAxis,
  YAxis,
  useChartHeight,
  useChartWidth,
  useYAxisScale,
  type AreaRevealShapeProps,
  type TextProps,
} from 'recharts'
import { axisMoney, money } from '../../lib/format'
import type { Dashboard } from '../queries'
import {
  AXIS_TICK,
  ChartEmpty,
  FiguresTable,
  longMonth,
  monthLabel,
  niceMax,
  quarterTicks,
  TooltipBox,
} from './chartParts'
import { moneyLabelColor } from './revenueLabels'

const MIDNIGHT = 'var(--color-midnight)'
// The month labels are always on the fill (D4.1).
const MONTH_TICK = { ...AXIS_TICK, fill: MIDNIGHT }

/** The area, stretched from the panel's left edge to its right and down to its foot. */
function EdgeArea(props: AreaRevealShapeProps) {
  const width = useChartWidth() ?? 0
  const height = useChartHeight() ?? 0
  const points = (props.points ?? []).filter((p): p is { x: number; y: number } => p.x !== null && p.y !== null)
  if (points.length === 0) return null
  const stretched = [{ x: 0, y: points[0].y }, ...points, { x: width, y: points[points.length - 1].y }]
  return <AreaRevealShape {...props} points={stretched} baseLine={height} />
}

type Row = Dashboard['monthly'][number] & { label: string; solid: number | null; soFar: number | null }

/** The current month's dot and its "so far" label, above whichever end of the dashed segment is higher, so the line never crosses it. */
function SoFarDot(props: { cx?: number; cy?: number; index?: number; payload?: Row; last: number; previous?: number }) {
  const { cx, cy, index, payload, last, previous } = props
  const yScale = useYAxisScale()
  if (index !== last || cx === undefined || cy === undefined || !payload) return <g />
  const previousY = previous === undefined ? undefined : yScale?.(previous)
  const labelY = Math.min(cy, previousY ?? cy) - 10
  return (
    <g>
      <circle cx={cx} cy={cy} r={4} fill={MIDNIGHT} />
      {/* Always above the line, so on the panel. */}
      <text x={cx - 8} y={labelY} textAnchor="end" style={AXIS_TICK}>
        {axisMoney(payload.revenue)} so far
      </text>
    </g>
  )
}

type MoneyTickProps = TextProps & {
  payload?: { value: number }
  index?: number
  tickFormatter?: (value: number, index: number) => string
  /** This month's revenue, where the fill's top meets the right-hand edge. */
  lastRevenue: number
}

/** A money label, in Midnight on the fill or ink above it (D4.1). */
function MoneyTick({ payload, index = 0, tickFormatter, lastRevenue, ...props }: MoneyTickProps) {
  const yScale = useYAxisScale()
  const fillTop = yScale?.(lastRevenue)
  const value = payload?.value ?? 0
  const fill = fillTop === undefined ? AXIS_TICK.fill : moneyLabelColor(Number(props.y), fillTop)
  return (
    <Text {...props} {...AXIS_TICK} fill={fill}>
      {tickFormatter ? tickFormatter(value, index) : String(value)}
    </Text>
  )
}

export function RevenuePanel({ data }: { data: Dashboard }) {
  const last = data.monthly.length - 1
  const rows: Row[] = data.monthly.map((m, i) => ({
    ...m,
    label: monthLabel(m.month),
    solid: i < last ? m.revenue : null,
    // The dashed segment runs from the last full month into this one.
    soFar: i >= last - 1 ? m.revenue : null,
  }))
  const { revenue, won_count, lost_count } = data.revenue
  const top = niceMax(Math.max(...rows.map((r) => r.revenue)))

  return (
    <section aria-label="Revenue won" className="relative min-h-0 flex-1 overflow-hidden rounded-panel bg-panel">
      <div className="relative z-10 inline-block rounded-br-[12px] bg-panel pt-5 pr-3 pb-2 pl-6">
        <h2 className="m-0 text-body font-semibold text-ink-muted">Revenue won, {data.range.label}</h2>
        <div className="font-mono text-hero font-medium tracking-[-1px]">{money(revenue)}</div>
        <div className="text-label text-ink-muted">
          <span className="nums text-ink">{won_count}</span> {won_count === 1 ? 'deal' : 'deals'} won,{' '}
          <span className="nums text-ink">{lost_count}</span> lost
        </div>
      </div>
      <div className="absolute inset-0">
        <ComposedChart
          title={`Revenue won per month, ${data.range.label}`}
          desc="Use the left and right arrow keys to read each month. The figures are also in a table."
          data={rows}
          responsive
          style={{ width: '100%', height: '100%' }}
          margin={{ top: 118, right: 0, bottom: 30, left: 26 }}
        >
          <Area
            dataKey="revenue"
            type="linear"
            stroke="none"
            fill="var(--color-primary)"
            fillOpacity={1}
            shape={(p: AreaRevealShapeProps) => <EdgeArea {...p} />}
            activeDot={false}
            isAnimationActive="auto"
          />
          {/* Over the fill, grid lines and month labels are in Midnight: muted ink is too faint on Sea Green. */}
          <CartesianGrid vertical={false} stroke="var(--color-revenue-grid)" zIndex={600} />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={MONTH_TICK}
            interval="preserveStartEnd"
            padding={{ left: 0, right: 0 }}
            tickMargin={10}
          />
          <YAxis
            orientation="right"
            axisLine={false}
            tickLine={false}
            tick={<MoneyTick lastRevenue={rows[last]?.revenue ?? 0} />}
            tickFormatter={axisMoney}
            width={56}
            ticks={quarterTicks(top)}
            domain={[0, top]}
          />
          <Line
            dataKey="solid"
            type="linear"
            stroke={MIDNIGHT}
            strokeWidth={2}
            strokeLinejoin="round"
            dot={false}
            activeDot={{ r: 4, fill: MIDNIGHT, stroke: 'var(--color-panel)', strokeWidth: 2 }}
            isAnimationActive="auto"
          />
          <Line
            dataKey="soFar"
            type="linear"
            stroke={MIDNIGHT}
            strokeWidth={2}
            strokeDasharray="5 4"
            dot={(p) => <SoFarDot key="so-far" {...p} last={last} previous={rows[last - 1]?.revenue} />}
            activeDot={false}
            isAnimationActive="auto"
          />
          <Tooltip
            cursor={{ stroke: MIDNIGHT, strokeWidth: 1 }}
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as Row | undefined
              if (!active || !row) return null
              return (
                <TooltipBox
                  title={longMonth(row.month)}
                  rows={[{ label: row.current ? 'won so far' : 'won', value: money(row.revenue), color: MIDNIGHT }]}
                />
              )
            }}
          />
        </ComposedChart>
      </div>
      {revenue === 0 && (
        <ChartEmpty>
          No deals won {data.range.label === 'this year' ? 'this year' : `in the ${data.range.label}`} yet.
        </ChartEmpty>
      )}
      <FiguresTable
        caption={`Revenue won per month, ${data.range.label}`}
        head={['Month', 'Revenue won']}
        rows={rows.map((r) => [longMonth(r.month), money(r.revenue) + (r.current ? ' so far' : '')])}
      />
    </section>
  )
}
