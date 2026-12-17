import { MutationObserver, QueryClient, onlineManager } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, BackendUnreachableError, NotFoundError, ValidationError, api, createQueryClient } from './api'

function reply(status: number, body?: unknown, headers: Record<string, string> = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

function serve(response: Response | Error) {
  const fetch = vi.fn(async () => {
    if (response instanceof Error) throw response
    return response
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => {
  vi.unstubAllGlobals()
  onlineManager.setOnline(true)
})

describe('api', () => {
  it('sends JSON under /api and returns the reply', async () => {
    const fetch = serve(reply(201, { id: 7 }))
    await expect(api('/organizations', { method: 'POST', body: { name: 'Acme' } })).resolves.toEqual({ id: 7 })
    expect(fetch).toHaveBeenCalledWith(
      '/api/organizations',
      expect.objectContaining({
        method: 'POST',
        body: '{"name":"Acme"}',
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  })

  it('returns nothing for a 204', async () => {
    serve(reply(204))
    await expect(api('/deals/1', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('gives NotFoundError for a 404', async () => {
    serve(reply(404, { detail: 'This deal no longer exists.' }))
    const error = (await api('/deals/9').catch((e: unknown) => e)) as NotFoundError
    expect(error).toBeInstanceOf(NotFoundError)
    expect(error.message).toBe('This deal no longer exists.')
  })

  it('gives ValidationError with the field messages for a 422', async () => {
    serve(reply(422, { detail: 'Check the fields marked.', errors: { name: 'Enter a name.' } }))
    const error = (await api('/organizations', { method: 'POST', body: {} }).catch(
      (e: unknown) => e,
    )) as ValidationError
    expect(error).toBeInstanceOf(ValidationError)
    expect(error.errors).toEqual({ name: 'Enter a name.' })
  })

  it('gives BackendUnreachableError for a 502 with the unreachable header', async () => {
    serve(reply(502, { detail: "Can't reach Accountable." }, { 'X-Accountable-Unreachable': '1' }))
    await expect(api('/meta')).rejects.toBeInstanceOf(BackendUnreachableError)
  })

  it('gives BackendUnreachableError for a network failure', async () => {
    serve(new TypeError('Failed to fetch'))
    await expect(api('/meta')).rejects.toBeInstanceOf(BackendUnreachableError)
  })

  it("doesn't call a plain 500 or a 502 without the header unreachable", async () => {
    serve(reply(500, { detail: 'Internal Server Error' }))
    const error = (await api('/meta').catch((e: unknown) => e)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error).not.toBeInstanceOf(BackendUnreachableError)
    expect(error.status).toBe(500)

    serve(new Response('Bad gateway', { status: 502 }))
    expect(await api('/meta').catch((e) => e)).not.toBeInstanceOf(BackendUnreachableError)
  })
})

describe('the query client', () => {
  const soon = <T>(promise: Promise<T>) =>
    Promise.race([promise, new Promise<'paused'>((resolve) => setTimeout(() => resolve('paused'), 200))])

  it('still reads and saves when the browser says it is offline', async () => {
    onlineManager.setOnline(false)
    const client = createQueryClient()
    await expect(soon(client.fetchQuery({ queryKey: ['meta'], queryFn: async () => 'read' }))).resolves.toBe('read')
    const save = new MutationObserver(client, { mutationFn: async (n: number) => n * 2 })
    await expect(soon(save.mutate(21))).resolves.toBe(42)
  })

  it("pauses with TanStack Query's default, which is why the setting is needed", async () => {
    onlineManager.setOnline(false)
    const client = new QueryClient()
    await expect(soon(client.fetchQuery({ queryKey: ['meta'], queryFn: async () => 'read' }))).resolves.toBe('paused')
  })

  it("doesn't retry a missing record", async () => {
    const client = createQueryClient()
    const queryFn = vi.fn(async () => {
      throw new NotFoundError('gone')
    })
    await expect(client.fetchQuery({ queryKey: ['deal', 9], queryFn })).rejects.toBeInstanceOf(NotFoundError)
    expect(queryFn).toHaveBeenCalledTimes(1)
  })
})
