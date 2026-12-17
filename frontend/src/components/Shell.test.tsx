import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { LayoutDashboard } from 'lucide-react'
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

describe('Shell', () => {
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
