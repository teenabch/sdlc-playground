import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation } from 'react-router'
import { Toaster, toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '../../lib/api'
import type { Dashboard, FollowUpItem, RangeKey, TimelineEntry } from '../queries'
import { FollowUps } from './FollowUps'
import { PipelineStrip } from './PipelineStrip'
import { RangeControl, useRange } from './RangeControl'
import { RecentActivity } from './RecentActivity'

let sent: { method: string; path: string; body: unknown }[] = []
let refuse = false

beforeEach(() => {
  sent = []
  refuse = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      sent.push({ method: init?.method ?? 'GET', path: url.replace(/^\/api/, ''), body })
      if (refuse) return new Response(JSON.stringify({ detail: 'No.' }), { status: 500 })
      return new Response(JSON.stringify({ id: 1, ...body }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
})
afterEach(() => {
  toast.dismiss()
  vi.unstubAllGlobals()
})

function renderWith(ui: ReactNode, path = '/') {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        {ui}
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const followUp = (id: number, description: string, extra: Partial<FollowUpItem> = {}): FollowUpItem => ({
  id,
  type: 'call',
  description,
  follow_up_date: '2026-12-16',
  days_late: 0,
  contact: null,
  deal: null,
  ...extra,
})

const noFollowUps: Dashboard['follow_ups'] = {
  overdue: [],
  today: [],
  upcoming: [],
  later_count: 0,
  overdue_count: 0,
  upcoming_count: 0,
}

describe('FollowUps', () => {
  const followUps: Dashboard['follow_ups'] = {
    overdue: [
      followUp(1, 'Chase the contract', {
        days_late: 3,
        follow_up_date: '2026-12-13',
        deal: { id: 5, name: 'Big deal' },
      }),
      followUp(2, 'Send the deck', { days_late: 1, follow_up_date: '2026-12-15' }),
    ],
    today: [followUp(3, 'Call Ana', { contact: { id: 9, name: 'Ana Ruiz' } })],
    upcoming: [followUp(4, 'Check in', { follow_up_date: '2026-12-20' })],
    later_count: 2,
    overdue_count: 2,
    upcoming_count: 2,
  }

  it('lists overdue follow-ups with how late they are, then today, then upcoming, linked to their record', () => {
    renderWith(<FollowUps followUps={followUps} />)
    const list = screen.getByRole('list', { name: 'Follow-ups due' })
    const items = within(list).getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual([
      'Chase the contract3 days lateBig deal',
      'Send the deck1 day late',
      'Call AnaTodayAna Ruiz',
      expect.stringMatching(/^Check in/),
    ])
    expect(within(items[0]).getByRole('link', { name: 'Big deal' })).toHaveAttribute('href', '/deals/5')
    expect(within(items[2]).getByRole('link', { name: 'Ana Ruiz' })).toHaveAttribute('href', '/contacts/9')
    expect(screen.getByText('2 overdue, 2 upcoming')).toBeInTheDocument()
    expect(screen.getByText('2 more upcoming')).toBeInTheDocument()
  })

  it('marks one done, says so, and can undo it', async () => {
    const user = userEvent.setup()
    renderWith(<FollowUps followUps={followUps} />)
    await user.click(screen.getByRole('checkbox', { name: 'Mark done: Call Ana' }))
    expect(await screen.findByText('Marked done')).toBeInTheDocument()
    expect(sent).toContainEqual({ method: 'PATCH', path: '/activities/3', body: { follow_up_done: true } })
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() =>
      expect(sent).toContainEqual({ method: 'PATCH', path: '/activities/3', body: { follow_up_done: false } }),
    )
  })

  it("says so when the server won't mark it done", async () => {
    refuse = true
    const user = userEvent.setup()
    renderWith(<FollowUps followUps={followUps} />)
    await user.click(screen.getByRole('checkbox', { name: 'Mark done: Send the deck' }))
    expect(await screen.findByText(/Couldn't mark “Send the deck” as done/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Mark done: Send the deck' })).not.toBeChecked()
  })

  it("says so when the undo doesn't go through", async () => {
    const user = userEvent.setup()
    renderWith(<FollowUps followUps={followUps} />)
    await user.click(screen.getByRole('checkbox', { name: 'Mark done: Check in' }))
    await screen.findByText('Marked done')
    refuse = true
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText(/Couldn't undo that. “Check in” is still marked done./)).toBeInTheDocument()
  })

  it('says when nothing is due, or nothing in the next 14 days', () => {
    const { unmount } = renderWith(<FollowUps followUps={noFollowUps} />)
    expect(screen.getByText('No follow-ups due.')).toBeInTheDocument()
    expect(screen.queryByText(/more upcoming/)).not.toBeInTheDocument()
    unmount()
    renderWith(<FollowUps followUps={{ ...noFollowUps, later_count: 1 }} />)
    expect(screen.getByText('Nothing due in the next 14 days.')).toBeInTheDocument()
    expect(screen.getByText('1 more upcoming')).toBeInTheDocument()
  })
})

describe('PipelineStrip', () => {
  const pipeline: Dashboard['pipeline'] = {
    value: 90000,
    count: 3,
    expected_revenue: 36000,
    expected_share: 0.4,
    late_count: 0,
    stages: [
      { stage: 'new', label: 'New', value: 10000, count: 1 },
      { stage: 'qualified', label: 'Qualified', value: 20000, count: 1 },
      { stage: 'proposal', label: 'Proposal', value: 60000, count: 1 },
      { stage: 'negotiation', label: 'Negotiation', value: 0, count: 0 },
    ],
  }

  it('shows the open pipeline, the expected revenue, and the band of stages', () => {
    renderWith(<PipelineStrip pipeline={pipeline} />)
    const strip = screen.getByRole('region', { name: 'Open pipeline' })
    expect(strip).toHaveTextContent('$90,0003 open deals')
    expect(strip).toHaveTextContent('$36,00040% of the open pipeline')
    expect(within(strip).getByRole('list', { name: 'Open pipeline by stage' })).toBeInTheDocument()
  })

  it('with no open deals, points to the Pipeline', () => {
    renderWith(<PipelineStrip pipeline={{ ...pipeline, count: 0, value: 0, stages: [] }} />)
    expect(screen.getByText(/No open deals/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add one on the Pipeline' })).toHaveAttribute('href', '/pipeline')
  })

  it('says deal for one open deal', () => {
    renderWith(<PipelineStrip pipeline={{ ...pipeline, count: 1 }} />)
    expect(screen.getByText('1 open deal')).toBeInTheDocument()
  })
})

function RangeHarness() {
  const [range, setRange] = useRange()
  const location = useLocation()
  return (
    <>
      <RangeControl range={range} onChange={setRange} />
      <output aria-label="address">{location.search}</output>
    </>
  )
}

describe('RangeControl', () => {
  const pressed = () =>
    within(screen.getByRole('group', { name: 'Range' }))
      .getAllByRole('button')
      .filter((b) => b.getAttribute('aria-pressed') === 'true')
      .map((b) => b.textContent)

  it('starts at 12 months, and keeps a chosen range in the address', async () => {
    const user = userEvent.setup()
    renderWith(<RangeHarness />)
    expect(pressed()).toEqual(['12 months'])
    await user.click(screen.getByRole('button', { name: '3 months' }))
    expect(pressed()).toEqual(['3 months'])
    expect(screen.getByLabelText('address')).toHaveTextContent('?range=3m')
    await user.click(screen.getByRole('button', { name: '12 months' }))
    expect(screen.getByLabelText('address')).toBeEmptyDOMElement()
  })

  it.each<[string, RangeKey | '12m']>([
    ['/?range=ytd', 'ytd'],
    ['/?range=nonsense', '12m'],
  ])('reads %s from the address', (path, expected) => {
    renderWith(<RangeHarness />, path)
    const labels: Record<string, string> = { ytd: 'This year', '12m': '12 months' }
    expect(pressed()).toEqual([labels[expected]])
  })
})

describe('RecentActivity', () => {
  const entry = (id: number, extra: Partial<TimelineEntry>): TimelineEntry => ({
    kind: 'activity',
    id,
    at: '2026-12-15T15:30:00Z',
    type: 'note',
    description: `Entry ${id}`,
    contact: null,
    deal: null,
    ...extra,
  })

  it('lists each entry with its type, the record it is on, and when', () => {
    renderWith(
      <RecentActivity
        entries={[
          entry(1, { type: 'call', deal: { id: 4, name: 'Big deal' } }),
          entry(2, { type: 'email', contact: { id: 7, name: 'Ana Ruiz' } }),
          entry(3, { kind: 'stage_change', type: 'stage_change' }),
        ]}
      />,
    )
    const items = within(screen.getByRole('list', { name: 'Recent activity entries' })).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(within(items[0]).getByRole('link', { name: 'Big deal' })).toHaveAttribute('href', '/deals/4')
    expect(within(items[1]).getByRole('link', { name: 'Ana Ruiz' })).toHaveAttribute('href', '/contacts/7')
    expect(within(items[2]).queryByRole('link')).not.toBeInTheDocument()
    expect(items[0].querySelector('time')).toHaveAttribute('datetime', '2026-12-15T15:30:00Z')
  })

  it('says so when nothing has happened', () => {
    renderWith(<RecentActivity entries={[]} />)
    expect(screen.getByText('Nothing has happened yet.')).toBeInTheDocument()
  })
})
