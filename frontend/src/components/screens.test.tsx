// The app's frame and the screens that say why data isn't showing.

import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import { createQueryClient } from '../lib/api'
import { RECHECK_MS, useToday } from '../lib/useToday'
import { dashboard, fakeApi, renderApp, sent } from '../test/fakeApi'
import { QueryState } from './QueryState'
import { ScreenError } from './ScreenError'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('App', () => {
  it('opens on the dashboard', async () => {
    fakeApi({ '/dashboard': { body: dashboard() } })
    render(
      <QueryClientProvider client={createQueryClient()}>
        <App />
      </QueryClientProvider>,
    )
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
  })

  it('says an address that leads nowhere no longer exists, with a way back', async () => {
    fakeApi({})
    renderApp('/nowhere')
    expect(await screen.findByText('This page no longer exists.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the dashboard' })).toHaveAttribute('href', '/')
  })
})

describe('Shell', () => {
  it('keeps trying while the backend is unreachable, and drops the banner once it answers', async () => {
    let reachable = false
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        if (!reachable) throw new TypeError('Failed to fetch')
        return new Response(JSON.stringify(dashboard()), { headers: { 'Content-Type': 'application/json' } })
      }),
    )
    renderApp('/')
    const banner = await screen.findByText(/Can't reach Accountable/, {}, { timeout: 3000 })
    expect(banner).toBeInTheDocument()
    reachable = true
    expect(await screen.findByText('$48,000', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByText(/Can't reach Accountable/)).toBeNull()
  })
})

describe('ScreenError', () => {
  it('reloads the page on request', async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    const router = createMemoryRouter([{ path: '/', element: <ScreenError /> }])
    render(<RouterProvider router={router} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reload the page' }))
    expect(reload).toHaveBeenCalled()
  })
})

describe('QueryState', () => {
  const query = (extra: Partial<Parameters<typeof QueryState<string>>[0]['query']>) => ({
    data: undefined,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
    ...extra,
  })

  it('says it is loading before the data comes', () => {
    render(<QueryState query={query({})}>{(data) => data}</QueryState>)
    expect(screen.getByRole('status')).toHaveTextContent('Loading...')
  })

  it('keeps data on screen when a refresh fails, with a note and Try again', async () => {
    const stale = query({ data: 'Old figures', isError: true })
    render(<QueryState query={stale}>{(data) => data}</QueryState>)
    expect(screen.getByText('Old figures')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent("Couldn't refresh this, so it may be out of date.")
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    expect(stale.refetch).toHaveBeenCalled()
  })

  it('disables Try again while it reads again', () => {
    render(<QueryState query={query({ isError: true, isFetching: true })}>{(data) => data}</QueryState>)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled()
  })
})

describe('useToday', () => {
  it('moves on to the next day by the minute, on focus, and when the page is shown again', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 16, 23, 59, 30))
    const { result } = renderHook(() => useToday())
    expect(result.current).toBe('2026-12-16')

    act(() => vi.advanceTimersByTime(RECHECK_MS))
    expect(result.current).toBe('2026-12-17')

    vi.setSystemTime(new Date(2026, 11, 18, 9))
    act(() => void window.dispatchEvent(new Event('focus')))
    expect(result.current).toBe('2026-12-18')

    vi.setSystemTime(new Date(2026, 11, 19, 9))
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(result.current).toBe('2026-12-18')
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(result.current).toBe('2026-12-19')
  })
})

describe('Try again on a failed screen', () => {
  it('reads the data again', async () => {
    fakeApi({ '/deals': { status: 500, body: { detail: 'Broken.' } } })
    const { user } = renderApp('/deals')
    await user.click(await screen.findByRole('button', { name: 'Try again' }, { timeout: 3000 }))
    await waitFor(() => expect(sent('GET', '/deals').length).toBeGreaterThan(2))
  })
})
