import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { Toaster, toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '../../lib/api'
import type { Contact, OrganizationRow } from '../queries'
import { ActivityForm } from './ActivityForm'
import { ContactForm } from './ContactForm'
import { OrganizationForm } from './OrganizationForm'
import { ContactPicker, contactOptions, OrganizationPicker, organizationOptions } from './pickers'

const NORTHWIND: OrganizationRow = {
  id: 1,
  name: 'Northwind Ltd',
  website: null,
  industry: 'Retail',
  notes: null,
  created_at: '',
  updated_at: '',
  contact_count: 0,
  open_deal_count: 0,
  open_value: 0,
}

const ANA: Contact = {
  id: 10,
  name: 'Ana Ruiz',
  email: 'ana@example.com',
  phone: null,
  job_title: 'Buyer',
  status: 'qualified',
  organization_id: 1,
  organization_name: 'Northwind Ltd',
  created_at: '',
  updated_at: '',
}

let sent: { method: string; path: string; body: Record<string, unknown> }[] = []
let reply: { status: number; body: unknown } | null = null
let listsFail = false

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  sent = []
  reply = null
  listsFail = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.replace(/^\/api/, '')
      const method = init?.method ?? 'GET'
      if (method === 'GET') {
        if (listsFail) return json(404, { detail: 'Not found.' })
        if (path === '/organizations') return json(200, [NORTHWIND])
        if (path === '/contacts') return json(200, [ANA])
        if (path === '/meta')
          return json(200, { stages: [], statuses: [], activity_types: [], industries: ['Retail', 'Software'] })
        return json(404, { detail: 'Not found.' })
      }
      const body = JSON.parse(String(init?.body ?? '{}'))
      sent.push({ method, path, body })
      if (reply) return json(reply.status, reply.body)
      return json(200, { organization_name: null, ...body, id: 77 })
    }),
  )
})
afterEach(() => {
  toast.dismiss()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function renderForm(ui: ReactNode) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      {ui}
      <Toaster />
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

const field = (name: RegExp) => screen.getByLabelText(name)
const refuse = (errors: Record<string, string>) => {
  reply = { status: 422, body: { detail: 'Check the fields marked.', errors } }
}

describe('OrganizationForm', () => {
  it('saves a new organization, with blanks as nothing', async () => {
    const onSaved = vi.fn()
    const user = renderForm(<OrganizationForm initialName="Initech" onSaved={onSaved} onCancel={() => {}} />)
    expect(field(/^Name/)).toHaveValue('Initech')
    await user.type(field(/^Website/), 'initech.com')
    await user.type(field(/^Notes/), '  ')
    await user.click(screen.getByRole('button', { name: 'Save organization' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/organizations',
        body: { name: 'Initech', website: 'initech.com', industry: null, notes: null },
      },
    ])
  })

  it('edits an organization, and suggests the known industries', async () => {
    const onSaved = vi.fn()
    const user = renderForm(<OrganizationForm organization={NORTHWIND} onSaved={onSaved} onCancel={() => {}} />)
    await waitFor(() => expect(document.querySelectorAll('datalist option')).toHaveLength(2))
    expect(field(/^Industry/)).toHaveValue('Retail')
    await user.clear(field(/^Name/))
    await user.type(field(/^Name/), 'Northwind Group ')
    await user.click(screen.getByRole('button', { name: 'Save organization' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent[0]).toMatchObject({ method: 'PATCH', path: '/organizations/1', body: { name: 'Northwind Group' } })
  })

  it("won't save without a name or with a bad website", async () => {
    const user = renderForm(<OrganizationForm onSaved={() => {}} onCancel={() => {}} />)
    await user.type(field(/^Website/), 'ftp://files')
    await user.click(screen.getByRole('button', { name: 'Save organization' }))
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument()
    expect(screen.getByText(/Enter a website address/)).toBeInTheDocument()
    expect(sent).toEqual([])
  })

  it("shows the server's messages beside their fields, and the rest for the whole form", async () => {
    refuse({ name: 'An organization with this name already exists.', other: 'Something else is wrong.' })
    const user = renderForm(<OrganizationForm initialName="Northwind Ltd" onSaved={() => {}} onCancel={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Save organization' }))
    expect(await screen.findByText('An organization with this name already exists.')).toBeInTheDocument()
    expect(screen.getByText('Something else is wrong.')).toBeInTheDocument()
  })

  it('says so when the save fails, and Cancel cancels', async () => {
    reply = { status: 500, body: { detail: 'Boom.' } }
    const onCancel = vi.fn()
    const user = renderForm(<OrganizationForm initialName="Initech" onSaved={() => {}} onCancel={onCancel} />)
    await user.click(screen.getByRole('button', { name: 'Save organization' }))
    expect(await screen.findByText(/^Couldn't save this./)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })
})

describe('ContactForm', () => {
  it('saves a new contact at the organization it was opened from', async () => {
    const onSaved = vi.fn()
    const user = renderForm(
      <ContactForm initial={{ name: 'Bea Lone', organization_id: 1 }} onSaved={onSaved} onCancel={() => {}} />,
    )
    await waitFor(() => expect(screen.getByRole('combobox', { name: /Organization/ })).toHaveTextContent('Northwind'))
    await user.type(field(/^Email/), ' bea@example.com ')
    await user.type(field(/^Job title/), 'Owner')
    await user.selectOptions(field(/^Status/), 'customer')
    await user.click(screen.getByRole('button', { name: 'Save contact' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/contacts',
        body: {
          name: 'Bea Lone',
          email: 'bea@example.com',
          phone: null,
          job_title: 'Owner',
          status: 'customer',
          organization_id: 1,
        },
      },
    ])
  })

  it('edits a contact, and can take away the organization', async () => {
    const onSaved = vi.fn()
    const user = renderForm(<ContactForm contact={ANA} onSaved={onSaved} onCancel={() => {}} />)
    expect(field(/^Status/)).toHaveValue('qualified')
    const organization = screen.getByRole('combobox', { name: /Organization/ })
    await waitFor(() => expect(organization).toBeEnabled())
    await user.click(organization)
    await user.click(await screen.findByRole('option', { name: /^None/ }))
    await user.click(screen.getByRole('button', { name: 'Save contact' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent[0]).toMatchObject({
      method: 'PATCH',
      path: '/contacts/10',
      body: { name: 'Ana Ruiz', email: 'ana@example.com', organization_id: null },
    })
  })

  it("won't save without a name, and shows the server's field messages", async () => {
    const user = renderForm(<ContactForm onSaved={() => {}} onCancel={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Save contact' }))
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument()
    expect(sent).toEqual([])
    refuse({ email: 'Enter a valid email address.' })
    await user.type(field(/^Name/), 'Cy Dee')
    await user.type(field(/^Email/), 'cy@')
    await user.click(screen.getByRole('button', { name: 'Save contact' }))
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument()
  })

  it("closes, and says so, when the organizations can't be loaded", async () => {
    listsFail = true
    const onCancel = vi.fn()
    renderForm(<ContactForm onSaved={() => {}} onCancel={onCancel} />)
    expect(
      await screen.findByText("Couldn't load the organizations this form needs, so it was closed. Try again."),
    ).toBeInTheDocument()
    expect(onCancel).toHaveBeenCalled()
  })
})

describe('ActivityForm', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 16, 10, 30, 15))
  })

  it('logs a new activity now when the time is left as shown, then starts over', async () => {
    const onSaved = vi.fn()
    const user = renderForm(<ActivityForm on={{ contact_id: 10 }} onSaved={onSaved} />)
    expect(field(/^When/)).toHaveValue('2026-12-16T10:30')
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
    await user.type(field(/^Description/), '  Called about the renewal  ')
    await user.click(screen.getByRole('radio', { name: 'Call' }))
    await user.type(field(/^Follow-up date/), '2026-12-20')
    await user.click(screen.getByRole('button', { name: 'Log activity' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/activities',
        body: {
          type: 'call',
          description: 'Called about the renewal',
          occurred_at: null,
          follow_up_date: '2026-12-20',
          contact_id: 10,
        },
      },
    ])
    expect(field(/^Description/)).toHaveValue('')
    expect(screen.getByRole('radio', { name: 'Note' })).toBeChecked()
  })

  it('logs a new activity at the time typed', async () => {
    const user = renderForm(<ActivityForm on={{ deal_id: 4 }} onSaved={() => {}} />)
    await user.type(field(/^Description/), 'Sent the quote')
    await user.clear(field(/^When/))
    await user.type(field(/^When/), '2026-12-15T09:00')
    await user.click(screen.getByRole('button', { name: 'Log activity' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].body).toMatchObject({
      occurred_at: new Date(2026, 11, 15, 9, 0).toISOString(),
      follow_up_date: null,
      deal_id: 4,
    })
  })

  it('edits an activity, leaving its time out when it is unchanged', async () => {
    const onSaved = vi.fn()
    const onCancel = vi.fn()
    const user = renderForm(
      <ActivityForm
        activity={{
          id: 5,
          type: 'email',
          description: 'Sent the deck',
          occurred_at: '2026-12-10T17:45:30.250Z',
          follow_up_date: '2026-12-18',
        }}
        onSaved={onSaved}
        onCancel={onCancel}
      />,
    )
    expect(field(/^When/)).toHaveValue('2026-12-10T09:45')
    expect(screen.getByRole('radio', { name: 'Email' })).toBeChecked()
    await user.clear(field(/^Follow-up date/))
    await user.click(screen.getByRole('button', { name: 'Save activity' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent).toEqual([
      {
        method: 'PATCH',
        path: '/activities/5',
        body: { type: 'email', description: 'Sent the deck', follow_up_date: null },
      },
    ])
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it("won't save without a description or a time, and shows the server's refusal", async () => {
    const user = renderForm(<ActivityForm on={{ contact_id: 10 }} onSaved={() => {}} />)
    await user.clear(field(/^When/))
    await user.click(screen.getByRole('button', { name: 'Log activity' }))
    expect(await screen.findByText('Enter a description.')).toBeInTheDocument()
    expect(screen.getByText('Enter when it happened.')).toBeInTheDocument()
    expect(sent).toEqual([])
    refuse({ follow_up_date: 'The follow-up date must be a real date.' })
    await user.type(field(/^Description/), 'Note')
    await user.type(field(/^When/), '2026-12-15T09:00')
    await user.click(screen.getByRole('button', { name: 'Log activity' }))
    expect(await screen.findByText('The follow-up date must be a real date.')).toBeInTheDocument()
  })
})

describe('ContactPicker', () => {
  function Picker({ onChange }: { onChange: (id: number | null, organizationId?: number | null) => void }) {
    return (
      <ContactPicker
        value={null}
        onChange={onChange}
        allowNone
        organizationId={1}
        options={contactOptions([ANA], 1, 'Northwind Ltd')}
      />
    )
  }

  it('adds a missing contact at the chosen organization, and picks it with its organization', async () => {
    const onChange = vi.fn()
    const user = renderForm(<Picker onChange={onChange} />)
    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByPlaceholderText('Search contacts'), 'Dan Fox')
    await user.click(screen.getByRole('option', { name: 'Add contact “Dan Fox”' }))
    const dialog = screen.getByRole('dialog', { name: 'Add contact' })
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('Dan Fox')
    await user.click(within(dialog).getByRole('button', { name: 'Save contact' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(77, 1))
    expect(sent[0]).toMatchObject({ method: 'POST', path: '/contacts', body: { name: 'Dan Fox', organization_id: 1 } })
  })

  it('picks a listed contact', async () => {
    const onChange = vi.fn()
    const user = renderForm(<Picker onChange={onChange} />)
    await user.click(screen.getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /^Ana Ruiz/ }))
    expect(onChange).toHaveBeenCalledWith(10)
  })
})

describe('OrganizationPicker', () => {
  it('adds a missing organization and picks it', async () => {
    const onChange = vi.fn()
    const user = renderForm(
      <OrganizationPicker value={null} onChange={onChange} options={organizationOptions([NORTHWIND])} />,
    )
    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByPlaceholderText('Search organizations'), 'Initech')
    await user.click(screen.getByRole('option', { name: 'Add organization “Initech”' }))
    const dialog = screen.getByRole('dialog', { name: 'Add organization' })
    await user.click(within(dialog).getByRole('button', { name: 'Save organization' }))
    await waitFor(() => expect(onChange.mock.calls[0]?.[0]).toBe(77))
  })
})

describe('contactOptions', () => {
  it('lists everyone by name when no organization is chosen', () => {
    const zoe = { ...ANA, id: 11, name: 'Zoe Adams', organization_id: null, organization_name: null }
    expect(contactOptions([zoe, ANA], null, null).map((o) => o.label)).toEqual(['Ana Ruiz', 'Zoe Adams'])
    expect(contactOptions([zoe, ANA], 1, null).map((o) => o.group)).toEqual(['At this organization', 'Other contacts'])
  })
})
