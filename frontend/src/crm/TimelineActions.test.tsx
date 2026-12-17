// The timeline on a record page: logging, editing and deleting activities from it.

import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isoDate } from '../lib/format'
import { contact, deal, fakeApi, renderApp, sent, type Reply } from '../test/fakeApi'
import type { TimelineEntry } from './queries'

afterEach(() => vi.unstubAllGlobals())

const dayFrom = (days: number) => {
  const day = new Date()
  day.setDate(day.getDate() + days)
  return isoDate(day)
}

const activity = (id: number, extra: Partial<TimelineEntry> = {}): TimelineEntry => ({
  kind: 'activity',
  id,
  at: '2026-12-01T10:00:00Z',
  type: 'note',
  description: `Activity ${id}`,
  contact: null,
  deal: { id: 3, name: 'Website rebuild' },
  follow_up_date: null,
  follow_up_done: false,
  ...extra,
})

function onDealPage(entries: TimelineEntry[], replies: Record<string, Reply> = {}) {
  fakeApi({
    '/deals/3': { body: deal() },
    '/deals/3/timeline': { body: { entries, has_more: false } },
    ...replies,
  })
  return renderApp('/deals/3')
}

const entryList = async () =>
  within(await screen.findByRole('list', { name: 'Timeline entries' })).getAllByRole('listitem')

describe('Timeline on a record page', () => {
  it('words follow-ups due today and one day late', async () => {
    onDealPage([
      activity(1, { follow_up_date: dayFrom(0) }),
      activity(2, { follow_up_date: dayFrom(-1) }),
      activity(3, { follow_up_date: dayFrom(-3), follow_up_done: true }),
    ])
    const [today, late, done] = await entryList()
    expect(within(today).getByText('Follow up today')).toBeInTheDocument()
    expect(within(late).getByText('Follow-up 1 day late')).toBeInTheDocument()
    expect(within(done).getByText(/^Follow-up done, /)).toBeInTheDocument()
  })

  it('shows an entry once when two pages both hold it', async () => {
    fakeApi({
      '/deals/3': { body: deal() },
      '/deals/3/timeline?limit=50&offset=0': { body: { entries: [activity(1)], has_more: true } },
      '/deals/3/timeline?limit=50&offset=50': { body: { entries: [activity(1), activity(2)], has_more: false } },
    })
    const { user } = renderApp('/deals/3')
    await entryList()
    await user.click(screen.getByRole('button', { name: 'Show more' }))
    await waitFor(async () => expect(await entryList()).toHaveLength(2))
  })

  it('logs an activity on the deal, from the form above the entries', async () => {
    const { user } = onDealPage([], { 'POST /activities': { status: 201, body: { id: 9 } } })
    expect(await screen.findByText('Nothing logged yet. Log the first activity above.')).toBeInTheDocument()
    await user.type(screen.getByLabelText(/Description/), 'Called about the brief')
    await user.click(screen.getByRole('button', { name: 'Log activity' }))
    expect(await screen.findByText('Activity logged.')).toBeInTheDocument()
    expect(sent('POST', '/activities')[0].body).toMatchObject({ description: 'Called about the brief', deal_id: 3 })
  })

  it('edits an activity in a dialog', async () => {
    const { user } = onDealPage([activity(1, { follow_up_date: dayFrom(5) })], {
      'PATCH /activities/1': { body: { id: 1 } },
    })
    await entryList()
    await user.click(screen.getByRole('button', { name: 'Edit Activity 1' }))
    let dialog = await screen.findByRole('dialog', { name: 'Edit activity' })
    expect(within(dialog).getByLabelText(/Description/)).toHaveValue('Activity 1')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    await user.click(screen.getByRole('button', { name: 'Edit Activity 1' }))
    dialog = await screen.findByRole('dialog', { name: 'Edit activity' })
    await user.clear(within(dialog).getByLabelText(/Description/))
    await user.type(within(dialog).getByLabelText(/Description/), 'Renamed')
    await user.click(within(dialog).getByRole('button', { name: 'Save activity' }))
    expect(await screen.findByText('Activity saved.')).toBeInTheDocument()
    expect(sent('PATCH', '/activities/1')[0].body).toMatchObject({ description: 'Renamed' })
  })

  it('deletes an activity after asking', async () => {
    const { user } = onDealPage([activity(1)], { 'DELETE /activities/1': { status: 204 } })
    await entryList()
    await user.click(screen.getByRole('button', { name: 'Delete Activity 1' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^Delete/ }))
    expect(await screen.findByText('Activity deleted.')).toBeInTheDocument()
    expect(sent('DELETE', '/activities/1')).toHaveLength(1)
  })

  it('says so when a delete fails, and keeps the dialog open', async () => {
    const { user } = onDealPage([activity(1)], { 'DELETE /activities/1': { status: 500, body: { detail: 'No.' } } })
    await entryList()
    await user.click(screen.getByRole('button', { name: 'Delete Activity 1' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^Delete/ }))
    expect(
      await within(dialog).findByText("Couldn't delete this. Check that Accountable is still running, then try again."),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('logs on the contact from their page', async () => {
    fakeApi({
      '/contacts/2': { body: { ...contact(), deals: [] } },
      'POST /activities': { status: 201, body: { id: 9 } },
    })
    const { user } = renderApp('/contacts/2')
    await user.type(await screen.findByLabelText(/Description/), 'Emailed')
    await user.click(screen.getByRole('button', { name: 'Log activity' }))
    await waitFor(() => expect(sent('POST', '/activities')[0]?.body).toMatchObject({ contact_id: 2 }))
  })
})
