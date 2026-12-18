// The sales funnel (spec R6.5, R6.6, D4.1): the value that reached each stage, from New down
// to Won, over the deals created in the range. Segments in stage colors narrow with 2px gaps;
// the stage name and value sit to the right in ink, so there's no small text on the fills;
// the share carried forward from the stage above sits in a pale pill between segments.

import { Funnel, FunnelChart as RechartsFunnel, Tooltip, useChartWidth, type FunnelTrapezoidItem } from 'recharts'
import { money, percent, shortMoney } from '../../lib/format'
import { STAGE } from '../deals'
import type { Dashboard } from '../queries'
import { ChartEmpty, FiguresTable, TooltipBox } from './chartParts'

const LABEL_WIDTH = 150
const PILL_WIDTH = 40
const GAP = 2

type Row = Dashboard['funnel'][number] & { index: number; last: boolean }

function Segment(props: FunnelTrapezoidItem) {
  const width = useChartWidth() ?? 0
  const { x = 0, y = 0, upperWidth = 0, height = 0 } = props
  const payload = props.payload as Row | undefined
  if (!payload) return null
  const funnelRight = width - LABEL_WIDTH - 12
  const cx = x + upperWidth / 2
  const top = upperWidth
  // The last segment tapers a little, so the funnel ends in a point rather than a block.
  const bottom = payload.last ? top * 0.78 : (props.lowerWidth ?? 0)
  const y0 = y + (payload.index > 0 ? GAP / 2 : 0)
  const y1 = y + height - (payload.last ? 0 : GAP / 2)
  const r = Math.min(4, top / 2)
  const mid = (y0 + y1) / 2
  const labelX = funnelRight + 12
  // A short segment can't hold the name above the value, so they share a line.
  const oneLine = y1 - y0 < 34
  return (
    <g>
      {top > 0 && (
        <path
          d={`M${cx - top / 2 + r},${y0} H${cx + top / 2 - r} Q${cx + top / 2},${y0} ${cx + top / 2 - 0.6},${y0 + r} L${cx + bottom / 2},${y1} H${cx - bottom / 2} L${cx - top / 2 + 0.6},${y0 + r} Q${cx - top / 2},${y0} ${cx - top / 2 + r},${y0} Z`}
          style={{ fill: STAGE[payload.stage].color }}
        />
      )}
      <line
        x1={cx + (top + bottom) / 4 + 6}
        x2={funnelRight + 6}
        y1={mid}
        y2={mid}
        stroke="var(--color-funnel-edge)"
        strokeDasharray="1 3"
      />
      {oneLine ? (
        <text
          x={labelX}
          y={mid + 4}
          style={{
            fill: 'var(--color-ink)',
            fontSize: 12,
            fontFamily: 'var(--font-sans)',
          }}
        >
          <tspan style={{ fontWeight: 600 }}>{payload.label}</tspan>
          <tspan dx={6} style={{ fontFamily: 'var(--font-mono)' }}>
            {shortMoney(payload.value)}
          </tspan>
        </text>
      ) : (
        <>
          <text
            x={labelX}
            y={mid - 3}
            style={{
              fill: 'var(--color-ink)',
              fontSize: 13,
              fontWeight: 600,
              fontFamily: 'var(--font-sans)',
            }}
          >
            {payload.label}
          </text>
          <text
            x={labelX}
            y={mid + 13}
            style={{
              fill: 'var(--color-ink)',
              fontSize: 12,
              fontFamily: 'var(--font-mono)',
            }}
          >
            {money(payload.value)}
          </text>
        </>
      )}
      {/* A short funnel has no room for the pills; the share is in the tooltip and the table. */}
      {payload.share_of_previous !== null && !oneLine && (
        <g>
          <rect x={width - PILL_WIDTH} y={y - 9} width={PILL_WIDTH} height={18} rx={9} fill="var(--color-bg)" />
          <text
            x={width - PILL_WIDTH / 2}
            y={y + 4}
            textAnchor="middle"
            style={{
              fill: 'var(--color-ink-muted)',
              fontSize: 11,
              fontFamily: 'var(--font-mono)',
            }}
          >
            {percent(payload.share_of_previous)}
          </text>
        </g>
      )}
    </g>
  )
}

export function FunnelChart({ data }: { data: Dashboard }) {
  const rows: Row[] = data.funnel.map((f, index, all) => ({
    ...f,
    index,
    last: index === all.length - 1,
  }))
  const empty = rows[0]?.value === 0

  return (
    <section
      aria-label="Sales funnel"
      className="flex min-h-0 min-w-0 flex-col rounded-panel bg-panel px-5 pt-[18px] pb-4"
    >
      <div className="mb-2 flex items-baseline gap-2.5">
        <h2 className="m-0 text-section font-semibold">Sales funnel</h2>
        <span className="ml-auto text-label text-ink-muted">Created in the range</span>
      </div>
      <div className="relative min-h-0 flex-1">
        {!empty && (
          <RechartsFunnel
            title="Sales funnel: the value reaching each stage"
            desc="Use the arrow keys to read each stage. The figures are also in a table."
            responsive
            style={{ width: '100%', height: '100%' }}
            margin={{ top: 0, right: LABEL_WIDTH + 12, bottom: 0, left: 0 }}
          >
            <Funnel
              data={rows}
              dataKey="value"
              nameKey="label"
              lastShapeType="rectangle"
              shape={(p: FunnelTrapezoidItem) => <Segment {...p} />}
              isAnimationActive={false}
            />
            <Tooltip
              cursor={false}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as Row | undefined
                if (!active || !row) return null
                return (
                  <TooltipBox
                    title={row.label}
                    rows={[
                      {
                        label: `reached it, in ${row.count} ${row.count === 1 ? 'deal' : 'deals'}`,
                        value: money(row.value),
                        color: STAGE[row.stage].color,
                      },
                      ...(row.share_of_previous === null
                        ? []
                        : [{ label: 'of the stage above', value: percent(row.share_of_previous) }]),
                    ]}
                  />
                )
              }}
            />
          </RechartsFunnel>
        )}
        {empty && <ChartEmpty>No deals created in this range yet.</ChartEmpty>}
      </div>
      <FiguresTable
        caption={`Value reaching each stage, deals created ${data.range.label === 'this year' ? 'this year' : `in the ${data.range.label}`}`}
        head={['Stage', 'Value', 'Deals', 'Share of the stage above']}
        rows={rows.map((r) => [
          r.label,
          money(r.value),
          r.count,
          r.share_of_previous === null ? '' : percent(r.share_of_previous),
        ])}
      />
    </section>
  )
}
