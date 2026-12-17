import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { contact, deal, fakeApi, organization, renderApp, sent } from '../../test/fakeApi'

afterEach(() => vi.unstubAllGlobals())

const table = () => screen.findByRole('table')

describe('OrganizationsPage', () => {
  it('lists organizations with their website, counts and open value', async () => {
    fakeApi({ '/organizations': { body: [organization(), organization({ id: 4, name: 'Bolt Ltd', website: null })] } })
    renderApp('/organizations')
    const rows = within(await table()).getAllByRole('row')
    expect(rows).toHaveLength(3)
    expect(screen.getByRole('link', { name: 'acme.example.com' })).toHaveAttribute('href', 'https://acme.example.com/')
    expect(within(rows[1]).getByText('$12,500')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Organizations' }).parentElement).toHaveTextContent('2')
  })

  it('invites the first organization when there are none', async () => {
    fakeApi({ '/organizations': { body: [] } })
    renderApp('/organizations')
    expect(await screen.findByText('No organizations yet. Add the first one.')).toBeInTheDocument()
  })

  it('adds an organization and says so', async () => {
    fakeApi({
      '/organizations': { body: [] },
      'POST /organizations': ({ body }) => ({ status: 201, body: { ...organization(), ...(body as object) } }),
    })
    const { user } = renderApp('/organizations')
    await screen.findByText('No organizations yet. Add the first one.')
    await user.click(screen.getAllByRole('button', { name: 'Add organization' })[0])
    const dialog = await screen.findByRole('dialog', { name: 'Add organization' })
    await user.type(within(dialog).getByLabelText(/Name/), 'Zed Inc')
    await user.click(within(dialog).getByRole('button', { name: 'Save organization' }))
    expect(await screen.findByText('Organization saved.')).toBeInTheDocument()
    expect(sent('POST', '/organizations')[0].body).toMatchObject({ name: 'Zed Inc' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('edits an organization from its row', async () => {
    fakeApi({ '/organizations': { body: [organization()] } })
    const { user } = renderApp('/organizations')
    await table()
    await user.click(screen.getByRole('button', { name: 'Edit Acme Corp' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit organization' })
    expect(within(dialog).getByLabelText(/Name/)).toHaveValue('Acme Corp')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('deletes an organization after saying what stays', async () => {
    fakeApi({
      '/organizations': { body: [organization()] },
      '/organizations/1/delete-impact': { body: { contacts: 1, deals: 2 } },
      'DELETE /organizations/1': { status: 204 },
    })
    const { user } = renderApp('/organizations')
    await table()
    await user.click(screen.getByRole('button', { name: 'Delete Acme Corp' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete Acme Corp?' })
    expect(await within(dialog).findByText('Its 1 contact and 2 deals will stay, with no organization.')).toBeVisible()
    await user.click(within(dialog).getByRole('button', { name: 'Delete Acme Corp' }))
    expect(await screen.findByText('Organization deleted.')).toBeInTheDocument()
    expect(sent('DELETE', '/organizations/1')).toHaveLength(1)
  })

  it("says so when the list couldn't be read, and reads it again on Try again", async () => {
    fakeApi({ '/organizations': { status: 500, body: { detail: 'Broken.' } } })
    const { user } = renderApp('/organizations')
    const alert = await screen.findByRole('alert', {}, { timeout: 3000 })
    expect(alert).toHaveTextContent("Couldn't load this.")
    const before = sent('GET', '/organizations').length
    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(sent('GET', '/organizations').length).toBeGreaterThan(before))
  })
})

describe('ContactsPage', () => {
  const contacts = [
    contact(),
    contact({
      id: 5,
      name: 'Ben Ode',
      status: 'customer',
      organization_id: null,
      organization_name: null,
      phone: null,
    }),
  ]

  it('lists contacts and filters them by status, keeping the filter in the address', async () => {
    fakeApi({ '/contacts': { body: contacts } })
    const { user, router } = renderApp('/contacts')
    await table()
    const filter = screen.getByRole('group', { name: 'Status' })
    expect(within(filter).getByRole('button', { name: 'All 2' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(filter).getByRole('button', { name: 'Customer 1' }))
    expect(router.state.location.search).toBe('?status=customer')
    expect(screen.queryByText('Ana Ruiz')).toBeNull()
    expect(screen.getByText('Ben Ode')).toBeInTheDocument()
    await user.click(within(filter).getByRole('button', { name: 'All 2' }))
    expect(router.state.location.search).toBe('')
  })

  it('starts with the filter in the address', async () => {
    fakeApi({ '/contacts': { body: contacts } })
    renderApp('/contacts?status=lead')
    await table()
    expect(screen.getByRole('button', { name: 'Lead 1' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('Ben Ode')).toBeNull()
  })

  it('invites the first contact when there are none', async () => {
    fakeApi({ '/contacts': { body: [] } })
    renderApp('/contacts')
    expect(await screen.findByText('No contacts yet. Add the first one.')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Status' })).toBeNull()
  })

  it('opens the add and edit forms', async () => {
    fakeApi({ '/contacts': { body: contacts }, '/organizations': { body: [organization()] } })
    const { user } = renderApp('/contacts')
    await table()
    await user.click(screen.getByRole('button', { name: 'Add contact' }))
    expect(await screen.findByRole('dialog', { name: 'Add contact' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Edit Ana Ruiz' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit contact' })
    expect(within(dialog).getByLabelText(/Name/)).toHaveValue('Ana Ruiz')
  })

  it('saves an edited contact and says so', async () => {
    fakeApi({
      '/contacts': { body: contacts },
      '/organizations': { body: [organization()] },
      'PATCH /contacts/2': { body: contact({ name: 'Ana R' }) },
    })
    const { user } = renderApp('/contacts')
    await table()
    await user.click(screen.getByRole('button', { name: 'Edit Ana Ruiz' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit contact' })
    await user.click(within(dialog).getByRole('button', { name: /Save/ }))
    expect(await screen.findByText('Contact saved.')).toBeInTheDocument()
  })

  it('deletes a contact', async () => {
    fakeApi({
      '/contacts': { body: contacts },
      '/contacts/2/delete-impact': { body: { deals: 1, activities: 2 } },
      'DELETE /contacts/2': { status: 204 },
    })
    const { user } = renderApp('/contacts')
    await table()
    await user.click(screen.getByRole('button', { name: 'Delete Ana Ruiz' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete Ana Ruiz?' })
    await user.click(await within(dialog).findByRole('button', { name: 'Delete Ana Ruiz' }))
    expect(await screen.findByText('Contact deleted.')).toBeInTheDocument()
  })
})

describe('DealsPage', () => {
  const deals = [
    deal({ is_late: true }),
    deal({ id: 6, name: 'Old win', stage: 'won', organization_name: null, main_contact_name: null }),
  ]

  it('lists deals, with expected revenue only for open ones and Late where running late', async () => {
    fakeApi({ '/deals': { body: deals } })
    renderApp('/deals')
    const rows = within(await table()).getAllByRole('row')
    const open = rows.find((r) => r.textContent?.includes('Website rebuild'))!
    const won = rows.find((r) => r.textContent?.includes('Old win'))!
    expect(within(open).getByText('$5,000')).toBeInTheDocument()
    expect(within(open).getByText('Late')).toBeInTheDocument()
    expect(within(open).getByText('40%')).toBeInTheDocument()
    expect(within(won).getByText('—')).toBeInTheDocument()
  })

  it('invites the first deal when there are none', async () => {
    fakeApi({ '/deals': { body: [] } })
    renderApp('/deals')
    expect(await screen.findByText('No deals yet. Add the first one.')).toBeInTheDocument()
  })

  it('opens the add and edit forms', async () => {
    fakeApi({ '/deals': { body: deals }, '/organizations': { body: [] }, '/contacts': { body: [] } })
    const { user } = renderApp('/deals')
    await table()
    await user.click(screen.getByRole('button', { name: 'Add deal' }))
    expect(await screen.findByRole('dialog', { name: 'Add deal' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Edit Website rebuild' }))
    expect(await screen.findByRole('dialog', { name: 'Edit deal' })).toBeInTheDocument()
  })

  it('saves an edited deal and names a contact who became a customer', async () => {
    fakeApi({
      '/deals': { body: deals },
      '/organizations': { body: [organization()] },
      '/contacts': { body: [contact()] },
      'PATCH /deals/3': { body: { ...deal(), new_customer: { id: 2, name: 'Ana Ruiz' } } },
    })
    const { user } = renderApp('/deals')
    await table()
    await user.click(screen.getByRole('button', { name: 'Edit Website rebuild' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit deal' })
    await user.click(within(dialog).getByRole('button', { name: /Save/ }))
    expect(await screen.findByText('Deal saved. Ana Ruiz is now a customer.')).toBeInTheDocument()
  })

  it('deletes a deal', async () => {
    fakeApi({
      '/deals': { body: deals },
      '/deals/3/delete-impact': { body: { timeline_entries: 2, won: false, value: 12500 } },
      'DELETE /deals/3': { status: 204 },
    })
    const { user } = renderApp('/deals')
    await table()
    await user.click(screen.getByRole('button', { name: 'Delete Website rebuild' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete Website rebuild?' })
    await user.click(await within(dialog).findByRole('button', { name: 'Delete Website rebuild' }))
    expect(await screen.findByText('Deal deleted.')).toBeInTheDocument()
  })
})

/** The first column of each body row, in order. */
const names = async () =>
  within(await table())
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent)

describe('sorting the lists', () => {
  it('sorts organizations by any column, blanks last', async () => {
    fakeApi({
      '/organizations': {
        body: [
          organization(),
          organization({
            id: 4,
            name: 'Bolt Ltd',
            website: null,
            industry: null,
            contact_count: 0,
            open_deal_count: 5,
            open_value: 100,
          }),
        ],
      },
    })
    const { user } = renderApp('/organizations')
    expect(await names()).toEqual(['Acme Corp', 'Bolt Ltd'])
    for (const [header, first] of [
      ['Industry', 'Acme Corp'],
      ['Website', 'Acme Corp'],
      ['Contacts', 'Bolt Ltd'],
      ['Open deals', 'Acme Corp'],
      ['Open value', 'Bolt Ltd'],
    ]) {
      await user.click(screen.getByRole('button', { name: header }))
      expect((await names())[0]).toBe(first)
    }
  })

  it('sorts contacts by organization, job title, email, phone and status', async () => {
    fakeApi({
      '/contacts': {
        body: [
          contact(),
          contact({
            id: 5,
            name: 'Ben Ode',
            status: 'customer',
            organization_name: 'Zeta',
            job_title: 'Analyst',
            email: 'aaa@zeta.example.com',
            phone: '555-0001',
          }),
        ],
      },
    })
    const { user } = renderApp('/contacts')
    for (const [header, first] of [
      ['Organization', 'Ana Ruiz'],
      ['Job title', 'Ben Ode'],
      ['Email', 'Ben Ode'],
      ['Phone', 'Ben Ode'],
      ['Status', 'Ana Ruiz'],
    ]) {
      await user.click(await screen.findByRole('button', { name: header }))
      expect((await names())[0]).toBe(first)
    }
  })

  it('sorts deals by every column, stages in pipeline order', async () => {
    fakeApi({
      '/deals': {
        body: [
          deal(),
          deal({
            id: 6,
            name: 'Big new',
            stage: 'new',
            value: 90000,
            probability: 5,
            expected_revenue: 4500,
            close_date: '2027-03-01',
            organization_name: 'Zeta',
            main_contact_name: 'Zoe',
          }),
        ],
      },
    })
    const { user } = renderApp('/deals')
    expect(await names()).toEqual(['Website rebuild', 'Big new'])
    for (const [header, first] of [
      ['Name', 'Big new'],
      ['Organization', 'Website rebuild'],
      ['Main contact', 'Website rebuild'],
      ['Stage', 'Big new'],
      ['Value', 'Website rebuild'],
      ['Probability', 'Big new'],
      ['Expected revenue', 'Big new'],
    ]) {
      await user.click(await screen.findByRole('button', { name: header }))
      expect((await names())[0]).toBe(first)
    }
  })

  it("opens an organization's website without opening its page", async () => {
    fakeApi({ '/organizations': { body: [organization()] } })
    const { user, router } = renderApp('/organizations')
    const link = await screen.findByRole('link', { name: 'acme.example.com' })
    link.addEventListener('click', (event) => event.preventDefault())
    await user.click(link)
    expect(router.state.location.pathname).toBe('/organizations')
  })
})
