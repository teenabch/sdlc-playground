// The fetch client for the backend's JSON API, its errors, and the query client.

import { MutationCache, QueryCache, QueryClient, useQueryClient } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** The record doesn't exist (404). */
export class NotFoundError extends ApiError {
  constructor(message: string) {
    super(404, message)
    this.name = 'NotFoundError'
  }
}

/** The backend refused the fields sent (422), with a message for each. */
export class ValidationError extends ApiError {
  readonly errors: Record<string, string>
  constructor(message: string, errors: Record<string, string>) {
    super(422, message)
    this.name = 'ValidationError'
    this.errors = errors
  }
}

/** The backend can't be reached: it's stopped, or the Vite proxy couldn't connect (R11.1). */
export class BackendUnreachableError extends Error {
  constructor() {
    super("Can't reach Accountable. Check that it's still running.")
    this.name = 'BackendUnreachableError'
  }
}

export const UNREACHABLE_HEADER = 'X-Accountable-Unreachable'

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
type Options = { method?: Method; body?: unknown; signal?: AbortSignal }

/** Sends the request. A request that never reaches the backend is BackendUnreachableError. */
async function send(path: string, { method = 'GET', body, signal }: Options): Promise<Response> {
  try {
    return await fetch(`/api${path}`, {
      method,
      signal,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new BackendUnreachableError()
  }
}

const isObject = (data: unknown): data is Record<string, unknown> => typeof data === 'object' && data !== null

/** The error for a reply that isn't a success. */
function replyError(reply: Response, data: unknown): Error {
  const detail = isObject(data) && typeof data.detail === 'string' ? data.detail : reply.statusText
  if (reply.status === 404) return new NotFoundError(detail)
  if (reply.status === 422) {
    const errors = isObject(data) && isObject(data.errors) ? (data.errors as Record<string, string>) : {}
    return new ValidationError(detail, errors)
  }
  return new ApiError(reply.status, detail || `The server replied ${reply.status}.`)
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const reply = await send(path, options)
  if (reply.status === 502 && reply.headers.get(UNREACHABLE_HEADER)) throw new BackendUnreachableError()
  if (reply.status === 204) return undefined as T
  const data: unknown = await reply.json().catch(() => null)
  if (!reply.ok) throw replyError(reply, data)
  return data as T
}

const NO_RETRY = (error: unknown) => error instanceof NotFoundError || error instanceof ValidationError

export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache(),
    mutationCache: new MutationCache(),
    defaultOptions: {
      // 'always': the backend is on this computer, so a browser that reports being offline
      // mustn't pause reads or saves (plan risk 5).
      queries: {
        networkMode: 'always',
        refetchOnWindowFocus: true,
        retry: (failures, error) => !NO_RETRY(error) && failures < 1,
        retryDelay: 400,
      },
      mutations: { networkMode: 'always', retry: false },
    },
  })
}

/** True while any read is failing because the backend can't be reached. */
export function useBackendUnreachable(): boolean {
  const client = useQueryClient()
  const cache = client.getQueryCache()
  return useSyncExternalStore(
    (onChange) => cache.subscribe(onChange),
    () =>
      cache
        .getAll()
        .some((query) => query.state.status === 'error' && query.state.error instanceof BackendUnreachableError),
  )
}
