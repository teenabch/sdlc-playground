import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Dashboard } from '../queries'
import { StageBand } from '../StageBand'
import { niceMax, quarterTicks } from './chartParts'
import { FunnelChart } from './FunnelChart'
import { RevenuePanel } from './RevenuePanel'
import { WonLostChart } from './WonLostChart'

// jsdom does no layout, so the charts would measure 0 by 0 and draw nothing.
const sizes = {
  clientWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth'),
  clientHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight'),
}
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 600 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 400 })
})
afterAll(() => {
  for (const [name, descriptor] of Object.entries(sizes))
    if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor)
})

const month = (m: string, revenue: number, won: number, lost: number, current = false) => ({
  month: m,
  revenue,
  won,
  lost,
  current,
})

function dashboard(overrides: Partial<Dashboard> = {}): Dashboard {
  return {
    range: { key: '6m', label: 'last 6 months', start: '2026-07-01', end: '2026-12-16' },
    today: '2026-12-16',
    revenue: { revenue: 61000, won_count: 7, lost_count: 3 },
    monthly: [
      month('2026-07', 12000, 2, 1),
      month('2026-08', 0, 0, 0),
      month('2026-09', 9000, 1, 0),
      month('2026-10', 15000, 2, 1),
      month('2026-11', 20000, 1, 1),
      month('2026-12', 5000, 1, 0, true),
    ],
    pipeline: { value: 0, count: 0, expected_revenue: 0, expected_share: 0, late_count: 0, stages: [] },
    funnel: [
      { stage: 'new', label: 'New', value: 100000, count: 10, share_of_previous: null },
      { stage: 'qualified', label: 'Qualified', value: 60000, count: 6, share_of_previous: 0.6 },
      { stage: 'proposal', label: 'Proposal', value: 30000, count: 3, share_of_previous: 0.5 },
      { stage: 'negotiation', label: 'Negotiation', value: 20000, count: 2, share_of_previous: 0.667 },
      { stage: 'won', label: 'Won', value: 10000, count: 1, share_of_previous: 0.5 },
    ],
    follow_ups: { overdue: [], today: [], upcoming: [], later_count: 0, overdue_count: 0, upcoming_count: 0 },
    recent: [],
    ...overrides,
  }
}

const table = (caption: RegExp) => screen.getByRole('table', { name: caption })
const rowsOf = (caption: RegExp) =>
  within(table(caption))
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent)

/** Focuses the chart, which shows its first point's tooltip, then moves along with the arrow keys. */
async function readWithKeys(section: HTMLElement, presses = 0, key = 'ArrowRight') {
  const surface = section.querySelector<SVGElement>('svg.recharts-surface')
  expect(surface).not.toBeNull()
  await act(async () => surface?.focus())
  for (let i = 0; i < presses; i++) await act(async () => fireEvent.keyDown(surface as SVGElement, { key }))
}

describe('RevenuePanel', () => {
  it('shows the revenue won and the deal counts for the range', () => {
    render(<RevenuePanel data={dashboard()} />)
    const panel = screen.getByRole('region', { name: 'Revenue won' })
    expect(within(panel).getByRole('heading')).toHaveTextContent('Revenue won, last 6 months')
    expect(panel).toHaveTextContent('$61,000')
    expect(panel).toHaveTextContent('7 deals won, 3 lost')
  })

  it("lists each month's revenue in a table, marking the current month so far", () => {
    render(<RevenuePanel data={dashboard()} />)
    const rows = rowsOf(/Revenue won per month/)
    expect(rows).toHaveLength(6)
    expect(rows[0]).toBe('July 2026$12,000')
    expect(rows[5]).toBe('December 2026$5,000 so far')
  })

  it('draws the chart, with the current month labelled so far', () => {
    render(<RevenuePanel data={dashboard()} />)
    const panel = screen.getByRole('region', { name: 'Revenue won' })
    expect(panel.querySelector('svg.recharts-surface')).not.toBeNull()
    expect(panel).toHaveTextContent(/so far/)
  })

  it('shows a month in the tooltip when read with the keyboard', async () => {
    render(<RevenuePanel data={dashboard()} />)
    const panel = screen.getByRole('region', { name: 'Revenue won' })
    await readWithKeys(panel)
    expect(panel).toHaveTextContent(/July 2026\$12,000won/)
    await readWithKeys(panel, 5)
    expect(panel).toHaveTextContent(/December 2026\$5,000won so far/)
  })

  it('says so when nothing was won, by the range', () => {
    const empty = dashboard({
      revenue: { revenue: 0, won_count: 1, lost_count: 0 },
      monthly: [month('2026-11', 0, 0, 0), month('2026-12', 0, 0, 0, true)],
    })
    const { unmount } = render(<RevenuePanel data={empty} />)
    expect(screen.getByText('No deals won in the last 6 months yet.')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Revenue won' })).toHaveTextContent('1 deal won, 0 lost')
    unmount()
    render(<RevenuePanel data={{ ...empty, range: { ...empty.range, key: 'ytd', label: 'this year' } }} />)
    expect(screen.getByText('No deals won this year yet.')).toBeInTheDocument()
  })

  // Text on the Sea Green fill stays Midnight in both modes; text above it is ink (D4.1, R13.5).
  it('colors each label by what it sits on: Midnight on the fill, ink above it', () => {
    const monthly = dashboard().monthly.map((m) => (m.current ? { ...m, revenue: 15000 } : m))
    render(<RevenuePanel data={dashboard({ monthly })} />)
    const panel = screen.getByRole('region', { name: 'Revenue won' })
    const labels = (axis: string) =>
      [...panel.querySelectorAll(`.recharts-${axis}-tick-labels text`)].map((t) => [
        t.textContent,
        t.getAttribute('fill'),
      ])

    expect(labels('xAxis')).toEqual(['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m) => [m, 'var(--color-midnight)']))
    // This month's $15k is the fill's top at the right-hand edge: a label centred on it is above the fill.
    expect(labels('yAxis')).toEqual([
      ['$0', 'var(--color-midnight)'],
      ['$5k', 'var(--color-midnight)'],
      ['$10k', 'var(--color-midnight)'],
      ['$15k', 'var(--color-ink)'],
      ['$20k', 'var(--color-ink)'],
    ])
    const soFar = [...panel.querySelectorAll('text')].find((t) => / so far$/.test(t.textContent ?? ''))
    expect((soFar as SVGTextElement).style.fill).toBe('var(--color-ink)')
  })

  it('rings the hover dot in the panel color, so it reads in either mode', async () => {
    render(<RevenuePanel data={dashboard()} />)
    const panel = screen.getByRole('region', { name: 'Revenue won' })
    await readWithKeys(panel)
    const dot = panel.querySelector('circle.recharts-dot')
    expect(dot).toHaveAttribute('fill', 'var(--color-midnight)')
    expect(dot).toHaveAttribute('stroke', 'var(--color-panel)')
  })
})

describe('WonLostChart', () => {
  it('lists the deals won and lost each month, marking the current month', () => {
    render(<WonLostChart data={dashboard()} />)
    const rows = rowsOf(/Deals won and lost per month/)
    expect(rows[0]).toBe('July 202621')
    expect(rows[5]).toBe('December 2026 (so far)10')
  })

  it('draws the bars, and labels the current month so far', () => {
    render(<WonLostChart data={dashboard()} />)
    const section = screen.getByRole('region', { name: 'Deals won and lost' })
    expect(section.querySelector('svg.recharts-surface')).not.toBeNull()
    expect(within(section).getByText('so far')).toBeInTheDocument()
    expect(screen.queryByText('No deals won or lost in this range yet.')).not.toBeInTheDocument()
  })

  it('labels every other month over a long range, always keeping this one', () => {
    const monthly = Array.from({ length: 12 }, (_, i) =>
      month(`2026-${String(i + 1).padStart(2, '0')}`, 0, i % 3, 1, i === 11),
    )
    render(<WonLostChart data={dashboard({ monthly })} />)
    const section = screen.getByRole('region', { name: 'Deals won and lost' })
    const svg = section.querySelector('svg.recharts-surface') as unknown as HTMLElement
    expect(within(svg).getByText('Dec')).toBeInTheDocument()
    expect(within(svg).getByText('Oct')).toBeInTheDocument()
    expect(within(svg).queryByText('Nov')).not.toBeInTheDocument()
  })

  it('shows a month in the tooltip when read with the keyboard', async () => {
    render(<WonLostChart data={dashboard()} />)
    const section = screen.getByRole('region', { name: 'Deals won and lost' })
    await readWithKeys(section)
    expect(section).toHaveTextContent(/July 20262won1lost/)
    await readWithKeys(section, 5)
    expect(section).toHaveTextContent(/December 2026, so far/)
  })

  it('says so when no deal was won or lost', () => {
    render(<WonLostChart data={dashboard({ monthly: [month('2026-11', 0, 0, 0), month('2026-12', 0, 0, 0, true)] })} />)
    expect(screen.getByText('No deals won or lost in this range yet.')).toBeInTheDocument()
  })
})

describe('FunnelChart', () => {
  it('lists the value reaching each stage, with its share of the stage above', () => {
    render(<FunnelChart data={dashboard()} />)
    expect(table(/deals created in the last 6 months/)).toBeInTheDocument()
    const rows = rowsOf(/Value reaching each stage/)
    expect(rows[0]).toBe('New$100,00010')
    expect(rows[1]).toBe('Qualified$60,000660%')
  })

  it('draws a segment per stage, with its name and value', () => {
    render(<FunnelChart data={dashboard()} />)
    const section = screen.getByRole('region', { name: 'Sales funnel' })
    const svg = section.querySelector('svg.recharts-surface')
    expect(svg).not.toBeNull()
    expect(within(svg as unknown as HTMLElement).getByText('Negotiation')).toBeInTheDocument()
  })

  it('puts the name and value on one line when the segments are short', () => {
    const funnel = Array.from({ length: 5 }, () => dashboard().funnel).flat()
    render(<FunnelChart data={dashboard({ funnel })} />)
    const svg = screen.getByRole('region', { name: 'Sales funnel' }).querySelector('svg.recharts-surface')
    expect(svg?.querySelectorAll('tspan').length).toBeGreaterThan(0)
  })

  it('shows a stage in the tooltip on focus and on hover', async () => {
    render(<FunnelChart data={dashboard()} />)
    const section = screen.getByRole('region', { name: 'Sales funnel' })
    await readWithKeys(section)
    expect(section).toHaveTextContent(/reached it, in 10 deals/)
    const segments = section.querySelectorAll('.recharts-funnel-trapezoid')

    await act(async () => fireEvent.mouseOver(segments[segments.length - 1]))
    expect(section).toHaveTextContent(/reached it, in 1 deal(?!s)/)
    expect(section).toHaveTextContent(/of the stage above/)
  })

  it('says so when no deal was created in the range', () => {
    const funnel = dashboard().funnel.map((f) => ({ ...f, value: 0, count: 0 }))
    render(<FunnelChart data={dashboard({ funnel, range: { ...dashboard().range, label: 'this year' } })} />)
    expect(screen.getByText('No deals created in this range yet.')).toBeInTheDocument()
    expect(table(/deals created this year/)).toBeInTheDocument()
  })

  it('keeps its text off the fills, in ink, with the shares on page-colored pills', () => {
    render(<FunnelChart data={dashboard()} />)
    const svg = screen.getByRole('region', { name: 'Sales funnel' }).querySelector('svg.recharts-surface') as SVGElement
    const label = within(svg as unknown as HTMLElement).getByText('Negotiation')
    expect((label as unknown as SVGTextElement).style.fill).toBe('var(--color-ink)')
    const pills = svg.querySelectorAll('rect[rx="9"]')
    expect(pills.length).toBeGreaterThan(0)
    for (const pill of pills) expect(pill).toHaveAttribute('fill', 'var(--color-bg)')
  })
})

describe('StageBand', () => {
  it('prints Midnight on the bright fills, white on New and the Negotiation text token on Negotiation', () => {
    const stages = (['new', 'qualified', 'proposal', 'negotiation'] as const).map((stage) => ({
      stage,
      value: 1000,
      count: 1,
    }))
    render(<StageBand stages={stages} />)
    const blocks = within(screen.getByRole('list', { name: 'Open pipeline by stage' })).getAllByRole('listitem')
    expect(blocks.map((b) => b.style.color)).toEqual([
      'var(--color-white)',
      'var(--color-midnight)',
      'var(--color-midnight)',
      'var(--color-negotiation-text)',
    ])
    expect(blocks[3].style.background).toBe('var(--color-negotiation)')
  })
})

describe('the money axis', () => {
  it('rounds up to four round steps', () => {
    expect(niceMax(0)).toBe(1000)
    expect(niceMax(900)).toBe(1000)
    expect(niceMax(61000)).toBe(80000)
    expect(niceMax(3_000_000)).toBe(4_000_000)
    expect(quarterTicks(80000)).toEqual([0, 20000, 40000, 60000, 80000])
  })
})
