import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '../../lib/api'
import type { Contact, Deal, OrganizationRow } from '../queries'
import { DealForm } from './DealForm'

const TODAY = '2026-12-16'

const org = (id: number, name: string): OrganizationRow => ({
  id,
  name,
  website: null,
  industry: null,
  notes: null,
  created_at: '',
  updated_at: '',
  contact_count: 0,
  open_deal_count: 0,
  open_value: 0,
})
const person = (id: number, name: string, organization: OrganizationRow | null): Contact => ({
  id,
  name,
  email: null,
  phone: null,
  job_title: null,
  status: 'lead',
  organization_id: organization?.id ?? null,
  organization_name: organization?.name ?? null,
  created_at: '',
  updated_at: '',
})

const NORTHWIND = org(1, 'Northwind Ltd')
const GLOBEX = org(2, 'Globex')
const CONTACTS = [
  person(10, 'Zoe Adams', GLOBEX),
  person(11, 'Ana Ruiz', NORTHWIND),
  person(12, 'Bea Lone', null),
  person(13, 'Yuri Ng', NORTHWIND),
]

let sent: { method: string; path: string; body: unknown }[] = []
let reply422: Record<string, string> | null = null

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
  sent = []
  reply422 = null
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.replace(/^\/api/, '')
      const json = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
      if (path === '/organizations') return json(200, [NORTHWIND, GLOBEX])
      if (path === '/contacts') return json(200, CONTACTS)
      if (path === '/meta') return json(200, { stages: [], statuses: [], activity_types: [], industries: [] })
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      sent.push({ method: init?.method ?? 'GET', path, body })
      if (reply422) return json(422, { detail: 'Check the fields marked.', errors: reply422 })
      return json(201, { ...body, id: 77, new_customer: null })
    }),
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function setup(props: Partial<Parameters<typeof DealForm>[0]> = {}) {
  const onSaved = vi.fn()
  const onCancel = vi.fn()
  render(
    <QueryClientProvider client={createQueryClient()}>
      <DealForm onSaved={onSaved} onCancel={onCancel} {...props} />
    </QueryClientProvider>,
  )
  return { onSaved, onCancel, user: userEvent.setup() }
}

const field = (name: RegExp) => screen.getByLabelText(name)
const picker = (name: RegExp) => screen.getByRole('combobox', { name })
const optionsShown = () =>
  within(screen.getByRole('listbox'))
    .getAllByRole('option')
    .map((o) => o.textContent)

async function choose(user: ReturnType<typeof userEvent.setup>, label: RegExp, option: string) {
  await user.click(picker(label))
  await user.click(await screen.findByRole('option', { name: new RegExp(`^${option}`) }))
}

describe('DealForm', () => {
  it("takes the column's stage as its default, with that stage's probability", async () => {
    setup({ initial: { stage: 'proposal' } })
    expect(field(/^Stage/)).toHaveValue('proposal')
    expect(field(/^Probability/)).toHaveValue('40')
  })

  it('at Won, starts with 100% and today', () => {
    setup({ initial: { stage: 'won' } })
    expect(field(/^Probability/)).toHaveValue('100')
    expect(field(/^Close date/)).toHaveValue(TODAY)
  })

  it('a stage change shows the new probability and date, and keeps what was overtyped until the stage changes again', async () => {
    const { user } = setup()
    await user.selectOptions(field(/^Stage/), 'negotiation')
    expect(field(/^Probability/)).toHaveValue('70')
    await user.clear(field(/^Probability/))
    await user.type(field(/^Probability/), '85')
    await user.selectOptions(field(/^Stage/), 'won')
    expect(field(/^Probability/)).toHaveValue('100')
    expect(field(/^Close date/)).toHaveValue(TODAY)
  })

  it('picking Won, then an open stage again before saving, brings back the close date from before', async () => {
    const deal: Deal = {
      id: 6,
      name: 'Back and forth',
      stage: 'proposal',
      value: 1000,
      probability: 40,
      expected_revenue: 400,
      close_date: '2027-01-10',
      is_late: false,
      position: 1,
      organization_id: 1,
      organization_name: null,
      main_contact_id: null,
      main_contact_name: null,
      created_at: '',
      updated_at: '',
    }
    const { user } = setup({ deal })
    await user.selectOptions(field(/^Stage/), 'won')
    expect(field(/^Close date/)).toHaveValue(TODAY)
    await user.selectOptions(field(/^Stage/), 'negotiation')
    expect(field(/Expected close date/)).toHaveValue('2027-01-10')
  })

  it("lists the chosen organization's contacts first", async () => {
    const { user } = setup()
    await screen.findByRole('combobox', { name: /Organization/ })
    await choose(user, /Organization/, 'Northwind Ltd')
    await user.click(picker(/Main contact/))
    const list = await screen.findByRole('listbox')
    expect(within(list).getByText('At Northwind Ltd')).toBeInTheDocument()
    expect(optionsShown()).toEqual(['None', 'Ana Ruiz', 'Yuri Ng', 'Bea Lone', 'Zoe AdamsGlobex'])
  })

  it('choosing a contact fills in a blank organization with theirs', async () => {
    const { user } = setup()
    await choose(user, /Main contact/, 'Zoe Adams')
    expect(picker(/Organization/)).toHaveTextContent('Globex')
  })

  it("choosing a contact doesn't replace an organization already chosen", async () => {
    const { user } = setup()
    await choose(user, /Organization/, 'Northwind Ltd')
    await choose(user, /Main contact/, 'Zoe Adams')
    expect(picker(/Organization/)).toHaveTextContent('Northwind Ltd')
  })

  it('a blank main contact stays None, and saves as blank', async () => {
    const { user, onSaved } = setup()
    expect(picker(/Main contact/)).toHaveTextContent('None')
    await user.type(field(/^Name/), 'Fleet tracking')
    await choose(user, /Organization/, 'Globex')
    await user.type(field(/^Value/), '12500')
    await user.type(field(/Expected close date/), '2027-02-01')
    await user.click(screen.getByRole('button', { name: 'Save deal' }))
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/deals',
        body: {
          name: 'Fleet tracking',
          organization_id: 2,
          main_contact_id: null,
          stage: 'new',
          value: 12500,
          probability: 5,
          close_date: '2027-02-01',
        },
      },
    ])
    expect(onSaved).toHaveBeenCalled()
  })

  it('an edit of a deal whose organization was deleted can leave it blank', async () => {
    const deal: Deal = {
      id: 5,
      name: 'Orphan',
      stage: 'proposal',
      value: 1000,
      probability: 40,
      expected_revenue: 400,
      close_date: '2027-01-10',
      is_late: false,
      position: 1,
      organization_id: null,
      organization_name: null,
      main_contact_id: null,
      main_contact_name: null,
      created_at: '',
      updated_at: '',
    }
    const { user } = setup({ deal })
    await user.clear(field(/^Name/))
    await user.type(field(/^Name/), 'Renamed')
    await user.click(screen.getByRole('button', { name: 'Save deal' }))
    expect(sent[0]).toMatchObject({
      method: 'PATCH',
      path: '/deals/5',
      body: { name: 'Renamed', organization_id: null },
    })
  })

  it('uses the D2.4 wording for its errors, beside each field, and sends nothing', async () => {
    const { user } = setup()
    await user.selectOptions(field(/^Stage/), 'won')
    await user.clear(field(/^Close date/))
    await user.type(field(/^Close date/), '2026-12-20')
    await user.type(field(/^Value/), '12.5')
    await user.click(screen.getByRole('button', { name: 'Save deal' }))
    const alerts = screen.getAllByRole('alert').map((a) => a.textContent)
    expect(alerts).toEqual([
      'Enter a name.',
      'Choose an organization.',
      'Enter a value of zero or more, in whole dollars.',
      "A won or lost deal can't close in the future. Enter today or an earlier date.",
    ])
    expect(sent).toEqual([])
  })

  it("shows the server's messages beside their fields, and stays open with what was typed", async () => {
    reply422 = { organization_id: 'That organization no longer exists. Choose another.' }
    const { user, onSaved } = setup()
    await user.type(field(/^Name/), 'Fleet tracking')
    await choose(user, /Organization/, 'Globex')
    await user.type(field(/^Value/), '500')
    await user.type(field(/Expected close date/), '2027-02-01')
    await user.click(screen.getByRole('button', { name: 'Save deal' }))
    expect(await screen.findByText('That organization no longer exists. Choose another.')).toBeInTheDocument()
    expect(field(/^Name/)).toHaveValue('Fleet tracking')
    expect(onSaved).not.toHaveBeenCalled()
  })
})
