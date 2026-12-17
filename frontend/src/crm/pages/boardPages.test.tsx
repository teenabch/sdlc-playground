import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { board, contact, dashboard, deal, fakeApi, organization, renderApp, sent } from '../../test/fakeApi'
import type { Moved } from '../queries'
import { greeting } from './DashboardPage'
import { movedMessage } from './PipelinePage'

afterEach(() => vi.unstubAllGlobals())

const moved = (extra: Partial<Moved> = {}): Moved => ({
  ...deal({ stage: 'won' }),
  new_customer: null,
  stage_changed: true,
  close_date_set: false,
  ...extra,
})

describe('movedMessage', () => {
  it('says nothing for a move within the open stages, or within the same column', () => {
    expect(movedMessage(moved({ stage: 'negotiation' }))).toBeNull()
    expect(movedMessage(moved({ stage_changed: false }))).toBeNull()
  })

  it('names what a drop on Won or Lost changed', () => {
    expect(movedMessage(moved())).toBe('Marked as Won.')
    expect(movedMessage(moved({ stage: 'lost', close_date_set: true }))).toBe(
      'Marked as Lost. Close date set to today.',
    )
    expect(movedMessage(moved({ close_date_set: true, new_customer: { id: 2, name: 'Ana Ruiz' } }))).toBe(
      'Marked as Won. Close date set to today. Ana Ruiz is now a customer.',
    )
  })
})

describe('greeting', () => {
  it('greets by the time of day', () => {
    expect(greeting(new Date(2026, 11, 16, 9))).toBe("Good morning. Here's where sales stand.")
    expect(greeting(new Date(2026, 11, 16, 14))).toBe("Good afternoon. Here's where sales stand.")
    expect(greeting(new Date(2026, 11, 16, 20))).toBe("Good evening. Here's where sales stand.")
  })
})

describe('PipelinePage', () => {
  it('shows the summary with the open totals and the band of open stages', async () => {
    fakeApi({
      '/pipeline': {
        body: board([deal(), deal({ id: 7, name: 'Late one', is_late: true, value: 500, close_date: '2026-01-05' })]),
      },
    })
    renderApp('/pipeline')
    const summary = await screen.findByRole('region', { name: 'Pipeline summary' })
    expect(within(summary).getByText('$13,000')).toBeInTheDocument()
    expect(within(summary).getByText('2 open deals')).toBeInTheDocument()
    expect(within(summary).getByText('1 deal running late')).toBeInTheDocument()
    const band = within(summary).getByRole('list', { name: 'Open pipeline by stage' })
    expect(within(band).getAllByRole('listitem')).toHaveLength(4)
    expect(screen.queryByText('No deals yet. Add the first one.')).toBeNull()
  })

  it('invites the first deal on an empty board, and adds one', async () => {
    fakeApi({
      '/pipeline': { body: board([]) },
      '/organizations': { body: [organization()] },
      '/contacts': { body: [contact()] },
      'POST /deals': { status: 201, body: { ...deal(), new_customer: null } },
    })
    const { user } = renderApp('/pipeline')
    expect(await screen.findByText('No deals yet. Add the first one.')).toBeInTheDocument()
    expect(screen.getByText('0 open deals')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Add deal' })[1])
    const dialog = await screen.findByRole('dialog', { name: 'Add deal at New' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it("adds a deal at a column's stage and says so", async () => {
    fakeApi({
      '/pipeline': { body: board() },
      '/organizations': { body: [organization()] },
      '/contacts': { body: [contact()] },
      'POST /deals': { status: 201, body: { ...deal(), new_customer: null } },
    })
    const { user } = renderApp('/pipeline')
    await user.click(await screen.findByRole('button', { name: 'Add deal at Negotiation' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add deal at Negotiation' })
    expect(within(dialog).getByLabelText(/^Stage/)).toHaveValue('negotiation')
    await user.type(within(dialog).getByLabelText(/^Name/), 'Board deal')
    await user.click(within(dialog).getByRole('combobox', { name: /Organization/ }))
    await user.click(await screen.findByRole('option', { name: /^Acme Corp/ }))
    await user.type(within(dialog).getByLabelText(/Value in dollars/), '900')
    await user.clear(within(dialog).getByLabelText(/Expected close date/))
    await user.type(within(dialog).getByLabelText(/Expected close date/), '2027-02-01')
    await user.click(within(dialog).getByRole('button', { name: /Save/ }))
    expect(await screen.findByText('Deal saved.')).toBeInTheDocument()
    expect(sent('POST', '/deals')[0].body).toMatchObject({ name: 'Board deal', stage: 'negotiation' })
  })

  it('opens a deal from its card', async () => {
    fakeApi({ '/pipeline': { body: board() }, '/deals/3': { body: deal() } })
    const { user, router } = renderApp('/pipeline')
    await user.click(await screen.findByRole('button', { name: /^Website rebuild,/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/deals/3'))
  })

  it('moves a card to Won with the keyboard, and says what else changed', async () => {
    fakeApi({
      '/pipeline': { body: board([deal({ stage: 'negotiation' })]) },
      'POST /deals/3/move': {
        body: {
          ...deal({ stage: 'won' }),
          new_customer: { id: 2, name: 'Ana Ruiz' },
          stage_changed: true,
          close_date_set: true,
        },
      },
    })
    const { user } = renderApp('/pipeline')
    ;(await screen.findByRole('button', { name: /^Website rebuild,/ })).focus()
    await user.keyboard('[Space]')
    await screen.findByText(/Picked up Website rebuild/)
    await user.keyboard('[ArrowRight]')
    await user.keyboard('[Space]')
    expect(
      await screen.findByText('Marked as Won. Close date set to today. Ana Ruiz is now a customer.'),
    ).toBeInTheDocument()
    expect(sent('POST', '/deals/3/move')[0].body).toEqual({ stage: 'won', after_id: null })
  })

  it('puts a card back and says so when the server refuses the move', async () => {
    fakeApi({
      '/pipeline': { body: board([deal({ stage: 'negotiation' })]) },
      'POST /deals/3/move': { status: 500, body: { detail: 'No.' } },
    })
    const { user } = renderApp('/pipeline')
    ;(await screen.findByRole('button', { name: /^Website rebuild,/ })).focus()
    await user.keyboard('[Space]')
    await screen.findByText(/Picked up Website rebuild/)
    await user.keyboard('[ArrowRight]')
    await user.keyboard('[Space]')
    expect(
      await screen.findByText("Couldn't move Website rebuild, so it's back where it was. Try again."),
    ).toBeInTheDocument()
  })

  it("says so when the board couldn't be read", async () => {
    fakeApi({ '/pipeline': { status: 500, body: { detail: 'Broken.' } } })
    renderApp('/pipeline')
    expect(await screen.findByText("Couldn't load this.", {}, { timeout: 3000 })).toBeInTheDocument()
  })
})

describe('DashboardPage', () => {
  it('greets, and shows the figures for the range in the address', async () => {
    fakeApi({ '/dashboard': { body: dashboard() } })
    renderApp('/?range=12m')
    expect(await screen.findByText(/Here's where sales stand\./)).toBeInTheDocument()
    expect(await screen.findByText('$48,000')).toBeInTheDocument()
    await waitFor(() => expect(sent('GET', '/dashboard?range=12m')).toHaveLength(1))
  })

  it('reads the dashboard again for a new range', async () => {
    fakeApi({ '/dashboard': { body: dashboard() } })
    const { user, router } = renderApp('/')
    await screen.findByText('$48,000')
    await user.click(within(screen.getByRole('group', { name: 'Range' })).getAllByRole('button')[0])
    await waitFor(() => expect(router.state.location.search).toBe('?range=3m'))
    await waitFor(() => expect(sent('GET', '/dashboard?range=3m')).toHaveLength(1))
  })
})
