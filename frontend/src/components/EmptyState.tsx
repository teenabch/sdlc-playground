import type { ReactNode } from 'react'

/** An Instrument Serif line and an action, such as "No deals yet. Add the first one." (D2.4) */
export function EmptyState({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-12 text-center">
      <p className="m-0 font-serif text-greeting text-ink">{message}</p>
      {action}
    </div>
  )
}
