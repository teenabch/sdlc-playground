import type { ReactNode } from 'react'
import { LoadFailed, StaleNote } from './LoadFailed'

/**
 * A screen's data, or why it isn't there (R11.2). A failed read never shows figures or an
 * empty list as if they were real; data already showing stays, with a note.
 */
type Readable<T> = { data: T | undefined; isError: boolean; isFetching: boolean; refetch: () => unknown }

export function QueryState<T>({ query, children }: { query: Readable<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) {
    return (
      <>
        {query.isError && <StaleNote onRetry={() => void query.refetch()} />}
        {children(query.data)}
      </>
    )
  }
  if (query.isError) return <LoadFailed onRetry={() => void query.refetch()} retrying={query.isFetching} />
  return (
    <p role="status" className="m-0 rounded-panel bg-panel p-6 text-ink-muted">
      Loading...
    </p>
  )
}
