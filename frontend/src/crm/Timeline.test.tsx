import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '../lib/api'
import { dateTime } from '../lib/format'
import type { RecordKind, TimelineEntry } from './queries'
import { Timeline } from './Timeline'

const NOW = new Date(2026, 11, 16, 12, 0)
const DAY = 24 * 60 * 60 * 1000
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString().replace(/\.\d+Z$/, 'Z')

const WEBSITE = { id: 5, name: 'Website rebuild' }
const ANA = { id: 9, name: 'Ana Ruiz' }

const activity = (id: number, extra: Partial<TimelineEntry> = {}): TimelineEntry => ({
  kind: 'activity',
  id,
  at: ago(3),
  type: 'call',
  description: `Activity ${id}`,
  contact: null,
  deal: WEBSITE,
  follow_up_date: null,
  follow_up_done: false,
  ...extra,
})
const stageChange: TimelineEntry = {
  kind: 'stage_change',
  id: 1,
  at: ago(4),
  type: 'stage_change',
  description: 'Moved from Proposal to Negotiation',
  contact: null,
  deal: WEBSITE,
  from_stage: 'proposal',
  to_stage: 'negotiation',
}

let pages: Record<number, { entries: TimelineEntry[]; has_more: boolean }>
let refuseTick = false
let requests: string[] = []
let releaseTick: () => void = () => {}
let tickGate: Promise<void> = Promise.resolve()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  refuseTick = false
  tickGate = Promise.resolve()
  requests = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      requests.push(`${init?.method ?? 'GET'} ${url}`)
      const json = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
      if (init?.method === 'PATCH') await tickGate
      if (init?.method === 'PATCH') return refuseTick ? json(500, { detail: 'No.' }) : json(200, {})
      const offset = Number(new URL(url, 'http://x').searchParams.get('offset'))
      return json(200, pages[offset])
    }),
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function setup(kind: RecordKind = 'organizations', id = 1) {
  const router = createMemoryRouter([{ path: '/', element: <Timeline kind={kind} id={id} /> }])
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

const entries = async () =>
  within(await screen.findByRole('list', { name: 'Timeline entries' })).getAllByRole('listitem')

describe('Timeline', () => {
  it('shows each entry with its type, time, description, follow-up and the record it came from', async () => {
    pages = { 0: { entries: [activity(1, { follow_up_date: '2026-12-20' })], has_more: false } }
    setup()
    const [entry] = await entries()
    expect(within(entry).getByRole('img', { name: 'Call' })).toBeInTheDocument()
    expect(within(entry).getByText('Activity 1')).toBeInTheDocument()
    const time = within(entry).getByText('3 days ago')
    expect(time).toHaveAttribute('title', dateTime(ago(3)))
    expect(within(entry).getByText('Follow up by Dec 20, 2026')).toBeInTheDocument()
    expect(within(entry).getByRole('checkbox', { name: 'Follow-up done: Activity 1' })).not.toBeChecked()
    expect(within(entry).getByRole('link', { name: 'Website rebuild' })).toHaveAttribute('href', '/deals/5')
  })

  it("on an organization page, names the contact an activity was logged on; on a deal's own page, names nothing", async () => {
    pages = { 0: { entries: [activity(1, { deal: null, contact: ANA })], has_more: false } }
    setup('organizations')
    expect(within((await entries())[0]).getByRole('link', { name: 'Ana Ruiz' })).toHaveAttribute('href', '/contacts/9')
  })

  it("on a deal's own page, leaves out the source link", async () => {
    pages = { 0: { entries: [activity(1)], has_more: false } }
    setup('deals', 5)
    expect(within((await entries())[0]).queryByRole('link')).toBeNull()
  })

  it("on a contact page, links a deal's entries to the deal but not the contact's own", async () => {
    pages = { 0: { entries: [activity(1, { deal: null, contact: ANA }), activity(2)], has_more: false } }
    setup('contacts', 9)
    const [own, onDeal] = await entries()
    expect(within(own).queryByRole('link')).toBeNull()
    expect(within(onDeal).getByRole('link', { name: 'Website rebuild' })).toBeInTheDocument()
  })

  it('gives activities Edit and Delete, and stage changes neither', async () => {
    pages = { 0: { entries: [activity(1), stageChange], has_more: false } }
    setup()
    const [act, stage] = await entries()
    expect(within(act).getByRole('button', { name: 'Edit Activity 1' })).toBeInTheDocument()
    expect(within(act).getByRole('button', { name: 'Delete Activity 1' })).toBeInTheDocument()
    expect(within(stage).getByRole('img', { name: 'Stage change' })).toBeInTheDocument()
    expect(within(stage).getByText('Moved from Proposal to Negotiation')).toBeInTheDocument()
    expect(within(stage).queryAllByRole('button')).toHaveLength(0)
  })

  it('shows a done follow-up as done, with its box ticked', async () => {
    pages = { 0: { entries: [activity(1, { follow_up_date: '2026-12-10', follow_up_done: true })], has_more: false } }
    setup()
    const [entry] = await entries()
    expect(within(entry).getByRole('checkbox')).toBeChecked()
    expect(within(entry).getByText('Follow-up done, Dec 10, 2026')).toBeInTheDocument()
  })

  it('marks an overdue follow-up with how late it is', async () => {
    pages = { 0: { entries: [activity(1, { follow_up_date: '2026-12-09' })], has_more: false } }
    setup()
    expect(within((await entries())[0]).getByText('Follow-up 7 days late')).toBeInTheDocument()
  })

  it('shows 50 entries, then Show more reads the next 50 until the end', async () => {
    const first = Array.from({ length: 50 }, (_, i) => activity(100 - i))
    pages = { 0: { entries: first, has_more: true }, 50: { entries: [activity(50), activity(49)], has_more: false } }
    const user = setup()
    expect(await entries()).toHaveLength(50)
    await user.click(screen.getByRole('button', { name: 'Show more' }))
    await waitFor(async () => expect(await entries()).toHaveLength(52))
    expect(requests).toContain('GET /api/organizations/1/timeline?limit=50&offset=50')
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('has no Show more when everything fits on one page', async () => {
    pages = { 0: { entries: [activity(1)], has_more: false } }
    setup()
    await entries()
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('ticks a follow-up at once, and puts it back if the server refuses', async () => {
    pages = { 0: { entries: [activity(1, { follow_up_date: '2026-12-20' })], has_more: false } }
    refuseTick = true
    tickGate = new Promise((resolve) => (releaseTick = resolve))
    const user = setup()
    const box = within((await entries())[0]).getByRole('checkbox')
    await user.click(box)
    // Ticked while the reply is held back.
    expect(box).toBeChecked()
    expect(requests).toContain('PATCH /api/activities/1')
    releaseTick()
    await waitFor(() => expect(box).not.toBeChecked())
  })

  it('invites the first entry when there are none', async () => {
    pages = { 0: { entries: [], has_more: false } }
    setup()
    expect(await screen.findByText('Nothing logged yet.')).toBeInTheDocument()
  })
})
