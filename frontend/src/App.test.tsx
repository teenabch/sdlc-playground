import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { LayoutDashboard } from 'lucide-react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from './lib/api'
import { appRoutes } from './App'

function Broken(): never {
  throw new Error('A screen that fails while drawing')
}

afterEach(() => vi.restoreAllMocks())

describe('appRoutes', () => {
  it('shows inside the shell when a screen fails, so the app never goes blank (R11.1)', async () => {
    // React reports the error it caught; that's expected here.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = createMemoryRouter(
      appRoutes(
        [{ path: 'broken', element: <Broken /> }],
        [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true }],
      ),
      {
        initialEntries: ['/broken'],
      },
    )
    render(
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    expect(await screen.findByText('Something went wrong on this screen.')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the dashboard' })).toHaveAttribute('href', '/')
  })
})
