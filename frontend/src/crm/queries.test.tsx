import { QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '../lib/api'
import { deal, fakeApi, sent } from '../test/fakeApi'
import type { PendingMove } from './deals'
import { useMoveDeal } from './queries'

afterEach(() => vi.unstubAllGlobals())

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={createQueryClient()}>{children}</QueryClientProvider>
}

const toWon: PendingMove = { dealId: 3, stage: 'won', afterId: null }
const toLost: PendingMove = { dealId: 4, stage: 'lost', afterId: 3 }
const moved = { ...deal({ stage: 'won' }), new_customer: null, stage_changed: true, close_date_set: true }

describe('useMoveDeal', () => {
  it('sends each move, and keeps it showing until a read that started after its save', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    fakeApi({
      'POST /deals/3/move': async () => {
        await gate
        return { body: moved }
      },
    })
    const { result, rerender } = renderHook(({ lastRead }) => useMoveDeal(lastRead), {
      wrapper,
      initialProps: { lastRead: undefined as number | undefined },
    })

    let reply: Promise<unknown> = Promise.resolve()
    act(() => {
      reply = result.current.move(toWon)
    })
    expect(result.current.moves).toEqual([toWon])
    release()
    await act(async () => {
      expect(await reply).toMatchObject({ id: 3, stage: 'won' })
    })
    expect(sent('POST', '/deals/3/move')[0].body).toEqual({ stage: 'won', after_id: null })

    // A read that started before the save may have missed it, so the move still shows.
    rerender({ lastRead: 0 })
    expect(result.current.moves).toEqual([toWon])
    // One that started after it includes it, so the move goes.
    rerender({ lastRead: performance.now() + 1000 })
    await waitFor(() => expect(result.current.moves).toEqual([]))
  })

  it('drops a refused move, so its card goes back, and passes on the error', async () => {
    fakeApi({ 'POST /deals/4/move': { status: 500, body: { detail: 'No.' } } })
    const { result } = renderHook(() => useMoveDeal(undefined), { wrapper })
    let failure: unknown
    await act(async () => {
      failure = await result.current.move(toLost).catch((error: unknown) => error)
    })
    expect(failure).toBeInstanceOf(Error)
    expect(result.current.moves).toEqual([])
    expect(sent('POST', '/deals/4/move')[0].body).toEqual({ stage: 'lost', after_id: 3 })
  })
})
