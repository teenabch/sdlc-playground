import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { Building2, Columns3, Handshake, LayoutDashboard, Users } from 'lucide-react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { BackendUnreachableError, createQueryClient } from '../lib/api'
import { Shell } from './Shell'

function Reader({ fails }: { fails: Error | null }) {
  const query = useQuery({
    queryKey: ['reader', String(fails)],
    queryFn: async () => {
      if (fails) throw fails
      return 'ok'
    },
    retry: false,
  })
  return <p>{query.status}</p>
}

function renderShell(fails: Error | null) {
  const router = createMemoryRouter([
    {
      path: '/',
      element: (
        <Shell
          nav={[{ to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true }]}
          search={<input aria-label="Search" />}
        />
      ),
      children: [{ index: true, element: <Reader fails={fails} /> }],
    },
  ])
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const SECTIONS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/organizations', label: 'Organizations', icon: Building2 },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/deals', label: 'Deals', icon: Handshake },
  { to: '/pipeline', label: 'Pipeline', icon: Columns3 },
]

/** The shell with all five sections, opened at the address given. */
function renderAt(address: string) {
  const router = createMemoryRouter(
    [{ path: '/', element: <Shell nav={SECTIONS} />, children: [{ path: '*', element: <p>screen</p> }] }],
    { initialEntries: [address] },
  )
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

describe('Shell', () => {
  for (const address of ['/', '/organizations', '/contacts', '/deals', '/pipeline', '/deals/7']) {
    it(`has the Dark mode toggle in the sidebar, after the five sections, at ${address}`, () => {
      renderAt(address)
      const sidebar = screen.getByRole('complementary')
      const toggle = within(sidebar).getByRole('button', { name: 'Dark mode' })
      const sections = within(sidebar).getByRole('navigation', { name: 'Sections' })
      expect(within(sections).getAllByRole('link')).toHaveLength(5)
      expect(sections.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })
  }

  it('shows the connection-lost banner while a read fails as unreachable', async () => {
    renderShell(new BackendUnreachableError())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Can't reach Accountable. Check that it's still running.",
    )
  })

  it('shows no banner for other failures', async () => {
    renderShell(new Error('boom'))
    expect(await screen.findByText('error')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('holds the nav and the search box it is given', async () => {
    renderShell(null)
    expect(await screen.findByText('success')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('textbox', { name: 'Search' })).toBeInTheDocument()
  })
})
