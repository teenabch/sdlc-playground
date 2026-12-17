import { RotateCw } from 'lucide-react'
import { Button } from './Button'

/** A screen whose data couldn't be read says so and offers Try again (R11.2). */
export function LoadFailed({ onRetry, retrying }: { onRetry: () => void; retrying?: boolean }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-panel bg-panel p-6">
      <p className="m-0 text-section font-semibold">Couldn't load this.</p>
      <Button variant="quiet" icon={<RotateCw />} onClick={onRetry} disabled={retrying}>
        Try again
      </Button>
    </div>
  )
}

/** Shown over data that's already on screen when a refresh failed: the old figures stay. */
export function StaleNote({ onRetry }: { onRetry: () => void }) {
  return (
    <p role="status" className="m-0 flex items-center gap-2 text-small text-ink-muted">
      Couldn't refresh this, so it may be out of date.
      <button type="button" onClick={onRetry} className="font-semibold text-ink underline underline-offset-2">
        Try again
      </button>
    </p>
  )
}
