import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from './Button'

type Props = {
  onSubmit: () => Promise<void>
  /** Without it there's no Cancel button, as in a form that sits on the page. */
  onCancel?: () => void
  submitLabel: string
  children: ReactNode
  /** A message for the whole form, such as a failed save. */
  error?: string | null
}

/**
 * A form inside a dialog. It saves once however quickly Save is pressed (R11.3), and its
 * submit event stops here: React passes events up through portals, so a form in a second
 * dialog would otherwise submit the form underneath (plan risk 12).
 */
export function FormFrame({ onSubmit, onCancel, submitLabel, children, error }: Props) {
  const busy = useRef(false)
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (busy.current) return
    busy.current = true
    setSaving(true)
    try {
      await onSubmit()
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      {children}
      {error && (
        <p role="alert" className="m-0 rounded-control bg-late-tint px-3 py-2 text-label font-semibold text-alert-chip">
          {error}
        </p>
      )}
      <div className="mt-2 flex justify-end gap-2">
        {onCancel && (
          <Button variant="quiet" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving...' : submitLabel}
        </Button>
      </div>
    </form>
  )
}

export const SAVE_FAILED = "Couldn't save this. Check that Accountable is still running, then try again."
