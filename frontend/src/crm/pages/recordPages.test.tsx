import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { contact, deal, fakeApi, organization, renderApp, sent } from '../../test/fakeApi'

afterEach(() => vi.unstubAllGlobals())

const panel = (name: string) => screen.findByRole('region', { name })

describe('OrganizationPage', () => {
  const detail = { ...organization(), contacts: [contact()], deals: [deal({ is_late: true })] }

  it('shows its details, contacts and deals', async () => {
    fakeApi({ '/organizations/1': { body: detail } })
    renderApp('/organizations/1')
    expect(await screen.findByRole('heading', { name: 'Acme Corp', level: 1 })).toBeInTheDocument()
    const details = await panel('Details')
    expect(within(details).getByRole('link', { name: 'acme.example.com/' })).toHaveAttribute(
      'href',
      'https://acme.example.com/',
    )
    expect(within(details).getByText('Long-time partner')).toBeInTheDocument()
    const contacts = await panel('Contacts')
    expect(within(contacts).getByRole('link', { name: 'Ana Ruiz' })).toHaveAttribute('href', '/contacts/2')
    expect(within(contacts).getByText('Buyer')).toBeInTheDocument()
    const deals = await panel('Deals')
    expect(within(deals).getByRole('link', { name: 'Website rebuild' })).toHaveAttribute('href', '/deals/3')
    expect(within(deals).getByText('Late')).toBeInTheDocument()
    expect(within(deals).getByText('$12,500')).toBeInTheDocument()
  })

  it('shows None for blank details, and says when there are no contacts or deals', async () => {
    fakeApi({
      '/organizations/1': {
        body: { ...organization({ website: null, industry: null, notes: null }), contacts: [], deals: [] },
      },
    })
    renderApp('/organizations/1')
    const details = await panel('Details')
    expect(within(details).getAllByText('None')).toHaveLength(3)
    expect(screen.getByText('No contacts here yet.')).toBeInTheDocument()
    expect(screen.getByText('No deals here yet.')).toBeInTheDocument()
  })

  it('says an organization that no longer exists is gone, with a link back', async () => {
    fakeApi({})
    renderApp('/organizations/99')
    expect(await screen.findByText('This organization no longer exists.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Organizations' })).toHaveAttribute('href', '/organizations')
  })

  it("says an address that can't be an id is gone, without asking the server", async () => {
    fakeApi({})
    renderApp('/organizations/abc')
    expect(await screen.findByText('This organization no longer exists.')).toBeInTheDocument()
    expect(sent('GET', '/organizations/abc')).toHaveLength(0)
  })

  it('opens Edit, Add contact and Add deal', async () => {
    fakeApi({
      '/organizations/1': { body: detail },
      '/organizations': { body: [organization()] },
      '/contacts': { body: [] },
    })
    const { user } = renderApp('/organizations/1')
    await user.click(await screen.findByRole('button', { name: 'Edit organization' }))
    expect(await screen.findByRole('dialog', { name: 'Edit organization' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Add contact' }))
    expect(await screen.findByRole('dialog', { name: 'Add contact' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Add deal' }))
    expect(await screen.findByRole('dialog', { name: 'Add deal' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('saves an edit and says so', async () => {
    fakeApi({ '/organizations/1': { body: detail }, 'PATCH /organizations/1': { body: organization() } })
    const { user } = renderApp('/organizations/1')
    await user.click(await screen.findByRole('button', { name: 'Edit organization' }))
    await user.click(await screen.findByRole('button', { name: 'Save organization' }))
    expect(await screen.findByText('Organization saved.')).toBeInTheDocument()
  })

  it('adds a contact and a deal here, and says so', async () => {
    fakeApi({
      '/organizations/1': { body: detail },
      '/organizations': { body: [organization()] },
      '/contacts': { body: [contact()] },
      'POST /contacts': { status: 201, body: contact({ id: 8, name: 'Cy Doe' }) },
      'POST /deals': { status: 201, body: { ...deal({ id: 9 }), new_customer: null } },
    })
    const { user } = renderApp('/organizations/1')
    await user.click(await screen.findByRole('button', { name: 'Add contact' }))
    let dialog = await screen.findByRole('dialog', { name: 'Add contact' })
    await user.type(within(dialog).getByLabelText(/Name/), 'Cy Doe')
    await user.click(within(dialog).getByRole('button', { name: /Save/ }))
    expect(await screen.findByText('Contact saved.')).toBeInTheDocument()
    expect(sent('POST', '/contacts')[0].body).toMatchObject({ name: 'Cy Doe', organization_id: 1 })

    await user.click(screen.getByRole('button', { name: 'Add deal' }))
    dialog = await screen.findByRole('dialog', { name: 'Add deal' })
    await user.type(within(dialog).getByLabelText(/Name/), 'New deal')
    await user.type(within(dialog).getByLabelText(/Value in dollars/), '1000')
    await user.type(within(dialog).getByLabelText(/Expected close date/), '2027-02-01')
    await user.click(within(dialog).getByRole('button', { name: /Save/ }))
    expect(await screen.findByText('Deal saved.')).toBeInTheDocument()
    expect(sent('POST', '/deals')[0].body).toMatchObject({ name: 'New deal', organization_id: 1 })
  })

  it('deletes the organization and goes back to the list', async () => {
    fakeApi({
      '/organizations/1': { body: detail },
      '/organizations': { body: [] },
      '/organizations/1/delete-impact': { body: { contacts: 0, deals: 0 } },
      'DELETE /organizations/1': { status: 204 },
    })
    const { user, router } = renderApp('/organizations/1')
    await user.click(await screen.findByRole('button', { name: 'Delete organization' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete Acme Corp?' })
    await user.click(await within(dialog).findByRole('button', { name: 'Delete Acme Corp' }))
    expect(await screen.findByText('Organization deleted.')).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.pathname).toBe('/organizations'))
  })
})

describe('ContactPage', () => {
  const detail = { ...contact(), deals: [deal()] }

  it('shows their details and deals', async () => {
    fakeApi({ '/contacts/2': { body: detail } })
    renderApp('/contacts/2')
    expect(await screen.findByRole('heading', { name: 'Ana Ruiz', level: 1 })).toBeInTheDocument()
    const details = await panel('Details')
    expect(within(details).getByRole('link', { name: 'Acme Corp' })).toHaveAttribute('href', '/organizations/1')
    expect(within(details).getByRole('link', { name: 'ana@acme.example.com' })).toHaveAttribute(
      'href',
      'mailto:ana@acme.example.com',
    )
    expect(within(details).getByText('555-0100')).toBeInTheDocument()
    expect(within(await panel('Deals')).getByRole('link', { name: 'Website rebuild' })).toBeInTheDocument()
    expect(screen.getByText('Lead')).toBeInTheDocument()
  })

  it('shows None for blank details, and says when they are no deal’s main contact', async () => {
    fakeApi({
      '/contacts/2': {
        body: {
          ...contact({ organization_id: null, organization_name: null, email: null, phone: null, job_title: null }),
          deals: [],
        },
      },
    })
    renderApp('/contacts/2')
    expect(within(await panel('Details')).getAllByText('None')).toHaveLength(4)
    expect(screen.getByText("Ana Ruiz isn't the main contact on any deal yet.")).toBeInTheDocument()
  })

  it('says a contact that no longer exists is gone', async () => {
    fakeApi({})
    renderApp('/contacts/99')
    expect(await screen.findByText('This contact no longer exists.')).toBeInTheDocument()
    renderApp('/contacts/0')
    expect(await screen.findAllByText('This contact no longer exists.')).toHaveLength(2)
  })

  it('edits the contact and adds a deal for them', async () => {
    fakeApi({
      '/contacts/2': { body: detail },
      '/organizations': { body: [organization()] },
      '/contacts': { body: [contact()] },
      'PATCH /contacts/2': { body: contact() },
      'POST /deals': { status: 201, body: { ...deal({ id: 9 }), new_customer: null } },
    })
    const { user } = renderApp('/contacts/2')
    await user.click(await screen.findByRole('button', { name: 'Edit contact' }))
    let dialog = await screen.findByRole('dialog', { name: 'Edit contact' })
    await user.click(within(dialog).getByRole('button', { name: /Save/ }))
    expect(await screen.findByText('Contact saved.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add deal' }))
    dialog = await screen.findByRole('dialog', { name: 'Add deal' })
    await user.type(within(dialog).getByLabelText(/Name/), 'Their deal')
    await user.type(within(dialog).getByLabelText(/Value in dollars/), '500')
    await user.type(within(dialog).getByLabelText(/Expected close date/), '2027-02-01')
    await user.click(within(dialog).getByRole('button', { name: /Save/ }))
    expect(await screen.findByText('Deal saved.')).toBeInTheDocument()
    expect(sent('POST', '/deals')[0].body).toMatchObject({ main_contact_id: 2, organization_id: 1 })
  })

  it('cancels the forms', async () => {
    fakeApi({ '/contacts/2': { body: detail }, '/organizations': { body: [] }, '/contacts': { body: [] } })
    const { user } = renderApp('/contacts/2')
    await user.click(await screen.findByRole('button', { name: 'Edit contact' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Add deal' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('deletes the contact and goes back to the list', async () => {
    fakeApi({
      '/contacts/2': { body: detail },
      '/contacts': { body: [] },
      '/contacts/2/delete-impact': { body: { deals: 1, activities: 0 } },
      'DELETE /contacts/2': { status: 204 },
    })
    const { user, router } = renderApp('/contacts/2')
    await user.click(await screen.findByRole('button', { name: 'Delete contact' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete Ana Ruiz?' })
    await user.click(await within(dialog).findByRole('button', { name: 'Delete Ana Ruiz' }))
    expect(await screen.findByText('Contact deleted.')).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.pathname).toBe('/contacts'))
  })
})

describe('DealPage', () => {
  it('shows an open deal with its expected revenue, links and Late chip', async () => {
    fakeApi({ '/deals/3': { body: deal({ is_late: true }) } })
    renderApp('/deals/3')
    expect(await screen.findByRole('heading', { name: 'Website rebuild', level: 1 })).toBeInTheDocument()
    const details = await panel('Details')
    expect(within(details).getByText('$5,000')).toBeInTheDocument()
    expect(within(details).getByText('Expected close date')).toBeInTheDocument()
    expect(within(details).getByText('Late')).toBeInTheDocument()
    expect(within(details).getByRole('link', { name: 'Acme Corp' })).toHaveAttribute('href', '/organizations/1')
    expect(within(details).getByRole('link', { name: 'Ana Ruiz' })).toHaveAttribute('href', '/contacts/2')
  })

  it('shows a closed deal as not counted, with its close date and no links when unlinked', async () => {
    fakeApi({
      '/deals/3': {
        body: deal({
          stage: 'won',
          organization_id: null,
          organization_name: null,
          main_contact_id: null,
          main_contact_name: null,
        }),
      },
    })
    renderApp('/deals/3')
    const details = await panel('Details')
    expect(within(details).getByText('Closed, so not counted')).toBeInTheDocument()
    expect(within(details).getByText('Closed on')).toBeInTheDocument()
    expect(within(details).getAllByText('None')).toHaveLength(2)
  })

  it('says a deal that no longer exists is gone', async () => {
    fakeApi({})
    renderApp('/deals/99')
    expect(await screen.findByText('This deal no longer exists.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Deals' })).toHaveAttribute('href', '/deals')
  })

  it('edits the deal', async () => {
    fakeApi({
      '/deals/3': { body: deal() },
      '/organizations': { body: [organization()] },
      '/contacts': { body: [contact()] },
      'PATCH /deals/3': { body: { ...deal(), new_customer: null } },
    })
    const { user } = renderApp('/deals/3')
    await user.click(await screen.findByRole('button', { name: 'Edit deal' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit deal' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Edit deal' }))
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Edit deal' })).getByRole('button', { name: /Save/ }),
    )
    expect(await screen.findByText('Deal saved.')).toBeInTheDocument()
  })

  it('deletes the deal and goes back to the list', async () => {
    fakeApi({
      '/deals/3': { body: deal() },
      '/deals': { body: [] },
      '/deals/3/delete-impact': { body: { timeline_entries: 0, won: true, value: 12500 } },
      'DELETE /deals/3': { status: 204 },
    })
    const { user, router } = renderApp('/deals/3')
    await user.click(await screen.findByRole('button', { name: 'Delete deal' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete Website rebuild?' })
    expect(
      await within(dialog).findByText("It was won, so its $12,500 will leave the dashboard's revenue."),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Delete Website rebuild' }))
    expect(await screen.findByText('Deal deleted.')).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.pathname).toBe('/deals'))
  })
})
