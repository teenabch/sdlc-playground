import { Dialog as RadixDialog } from 'radix-ui'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton } from './Button'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  children: ReactNode
  width?: number
}

/** Focuses the field marked data-autofocus, if there is one, instead of the dialog's first button. */
function focusMarkedField(event: Event) {
  const field = (event.currentTarget as HTMLElement).querySelector<HTMLElement>('[data-autofocus]')
  if (!field) return
  event.preventDefault()
  field.focus()
}

/**
 * A dialog that fades in quickly (D4.6), with the D2 shadow. Escape closes one layer at a time.
 * A form marks its first field data-autofocus to have it focused when the dialog opens.
 */
export function Dialog({ open, onOpenChange, title, description, children, width = 520 }: Props) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-overlay" />
        <RadixDialog.Content
          onOpenAutoFocus={focusMarkedField}
          style={{ width }}
          className="fixed top-[12vh] left-1/2 z-50 max-h-[80vh] max-w-[calc(100vw-32px)] -translate-x-1/2 animate-fade-in overflow-y-auto rounded-panel bg-panel p-6 shadow-(--shadow-dialog)"
        >
          <div className="mb-4 flex items-start gap-3">
            <RadixDialog.Title className="m-0 flex-1 text-section font-semibold">{title}</RadixDialog.Title>
            <RadixDialog.Close asChild>
              <IconButton label="Close" className="-mt-1 -mr-2">
                <X />
              </IconButton>
            </RadixDialog.Close>
          </div>
          {description ? (
            <RadixDialog.Description className="mb-4 text-body text-ink">{description}</RadixDialog.Description>
          ) : (
            <RadixDialog.Description className="sr-only">{title}</RadixDialog.Description>
          )}
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
