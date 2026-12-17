import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dashboard, fakeApi, renderApp, sent } from '../test/fakeApi'
import type { SearchResults } from './queries'

afterEach(() => vi.unstubAllGlobals())

const RESULTS: SearchResults = {
  organizations: [{ id: 1, name: 'Acme Corp', industry: 'Software' }],
  contacts: [
    { id: 2, name: 'Acme Buyer', email: 'buyer@acme.example.com', organization_name: null },
    { id: 4, name: 'Ana Acme', email: null, organization_name: 'Acme Corp' },
  ],
  deals: [{ id: 3, name: 'Acme rebuild', stage: 'proposal', organization_name: 'Acme Corp' }],
}
const NONE: SearchResults = { organizations: [], contacts: [], deals: [] }

const box = () => screen.getByPlaceholderText('Search organizations, contacts, deals')

function setup(results: SearchResults | { status: number }) {
  fakeApi({
    '/dashboard': { body: dashboard() },
    '/search': 'status' in results ? { status: results.status, body: { detail: 'Broken.' } } : { body: results },
  })
  return renderApp('/')
}

describe('GlobalSearch', () => {
  it('groups the matches by type, with a detail for each', async () => {
    const { user } = setup(RESULTS)
    await user.type(box(), 'acme')
    const list = await screen.findByRole('listbox', { name: 'Search results' })
    expect(await within(list).findByText('Organizations')).toBeInTheDocument()
    expect(within(list).getByText('Software')).toBeInTheDocument()
    expect(within(list).getByText('buyer@acme.example.com')).toBeInTheDocument()
    expect(within(list).getAllByText('Acme Corp')).toHaveLength(2)
    expect(within(list).getByText('Proposal, Acme Corp')).toBeInTheDocument()
    expect(sent('GET', '/search?q=acme')).toHaveLength(1)
    expect(box()).toHaveAttribute('aria-expanded', 'true')
  })

  it('opens the record picked, and empties the box', async () => {
    const { user, router } = setup(RESULTS)
    await user.type(box(), 'acme')
    await user.click(await screen.findByRole('option', { name: /Acme rebuild/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/deals/3'))
    expect(box()).toHaveValue('')
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('says when nothing matches', async () => {
    const { user } = setup(NONE)
    await user.type(box(), 'zzz')
    expect(await screen.findByText('No organizations, contacts or deals match “zzz”.')).toBeInTheDocument()
  })

  it("says when it couldn't search", async () => {
    const { user } = setup({ status: 500 })
    await user.type(box(), 'acme')
    expect(
      await screen.findByText(
        "Couldn't search. Check that Accountable is still running, then try again.",
        {},
        { timeout: 3000 },
      ),
    ).toBeInTheDocument()
  })

  it('closes and empties on Escape', async () => {
    const { user } = setup(RESULTS)
    await user.type(box(), 'acme')
    await screen.findByRole('listbox')
    await user.keyboard('{Escape}')
    expect(box()).toHaveValue('')
    expect(box()).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows nothing for a blank search', async () => {
    const { user } = setup(RESULTS)
    await user.type(box(), '   ')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(sent('GET', '/search?q=')).toHaveLength(0)
  })

  it('jumps to the box on "/" or Ctrl+K, but not while typing elsewhere', async () => {
    setup(RESULTS)
    await screen.findByText('$48,000')
    fireEvent.keyDown(window, { key: '/' })
    expect(box()).toHaveFocus()
    box().blur()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(box()).toHaveFocus()
    box().blur()
    fireEvent.keyDown(window, { key: 'K', metaKey: true })
    expect(box()).toHaveFocus()
    box().blur()
    fireEvent.keyDown(window, { key: '/', ctrlKey: true })
    expect(box()).not.toHaveFocus()

    const other = document.createElement('textarea')
    document.body.append(other)
    other.focus()
    fireEvent.keyDown(other, { key: '/' })
    expect(other).toHaveFocus()
    other.remove()
  })
})
