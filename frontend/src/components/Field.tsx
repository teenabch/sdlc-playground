import { Label } from 'radix-ui'
import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'

const CONTROL =
  'block w-full rounded-control bg-bg px-3 text-body text-ink placeholder:text-ink-muted/80 aria-[invalid=true]:outline-2 aria-[invalid=true]:outline-alert-text'

type FieldProps = {
  label: string
  required?: boolean
  error?: string
  hint?: string
  /** Renders the control, given the ids that tie it to its label and error. */
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode
}

/** A label, its control and its error, which shows beside the field (D4.5). */
export function Field({ label, required, error, hint, children }: FieldProps) {
  const id = useId()
  const errorId = `${id}-error`
  return (
    <div className="flex flex-col gap-1.5">
      <Label.Root htmlFor={id} className="text-label font-semibold">
        {label}
        {required && (
          <span className="text-alert-text" aria-hidden="true">
            {' '}
            *
          </span>
        )}
        {required && <span className="sr-only"> (required)</span>}
      </Label.Root>
      {children({ id, describedBy: error ? errorId : undefined, invalid: Boolean(error) })}
      {hint && !error && <p className="m-0 text-small text-ink-muted">{hint}</p>}
      {error && (
        <p id={errorId} role="alert" className="m-0 text-small font-semibold text-alert-text">
          {error}
        </p>
      )}
    </div>
  )
}

export function TextInput({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${CONTROL} h-9 ${className}`} {...rest} />
}

export function TextArea({ className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${CONTROL} min-h-20 py-2 ${className}`} {...rest} />
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${CONTROL} h-9 ${className}`} {...rest}>
      {children}
    </select>
  )
}
