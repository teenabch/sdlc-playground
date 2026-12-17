import { useRef, useState } from 'react'
import { Button } from './Button'
import { Dialog } from './Dialog'

export type DeleteWording = { title: string; lines: string[]; button: string }

type Props<T> = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The record's name, for the title while the counts load. */
  name: string
  /** The delete-impact read. Without its counts, nothing is deleted (R8.1). */
  impact: { data: T | undefined; isError: boolean }
  wording: (impact: T) => DeleteWording
  onDelete: () => Promise<void>
}

/** The dialog every delete goes through: it names the record, gives the real counts, and says it can't be undone. */
export function ConfirmDelete<T>({ open, onOpenChange, name, impact, wording, onDelete }: Props<T>) {
  const busy = useRef(false)
  const [deleting, setDeleting] = useState(false)
  const [failed, setFailed] = useState(false)
  const text = impact.data === undefined ? null : wording(impact.data)

  const confirm = async () => {
    if (busy.current) return
    busy.current = true
    setDeleting(true)
    setFailed(false)
    try {
      await onDelete()
      onOpenChange(false)
    } catch {
      setFailed(true)
    } finally {
      busy.current = false
      setDeleting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) setFailed(false)
        onOpenChange(isOpen)
      }}
      title={text?.title ?? `Delete ${name}?`}
      width={460}
    >
      <div className="flex flex-col gap-2">
        {impact.isError ? (
          <p role="alert" className="m-0 font-semibold text-alert-chip">
            Couldn't check what deleting this would change, so it can't be deleted right now. Close this and try again.
          </p>
        ) : text ? (
          text.lines.map((line) => (
            <p key={line} className="m-0">
              {line}
            </p>
          ))
        ) : (
          <p className="m-0 text-ink-muted">Checking what this would change...</p>
        )}
        {failed && (
          <p role="alert" className="m-0 font-semibold text-alert-chip">
            Couldn't delete this. Check that Accountable is still running, then try again.
          </p>
        )}
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="quiet" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        {text && !impact.isError && (
          <Button variant="danger" onClick={confirm} disabled={deleting}>
            {deleting ? 'Deleting...' : text.button}
          </Button>
        )}
      </div>
    </Dialog>
  )
}
