// What every CRM form shares: the server's field messages, and closing when its lists fail.

import { useEffect } from 'react'
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { toast } from 'sonner'
import { SAVE_FAILED } from '../../components/FormFrame'
import { ValidationError } from '../../lib/api'

/** Puts a refused save's messages beside their fields. Returns the message for the whole form. */
export function showSaveError<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly string[],
): string | null {
  if (error instanceof ValidationError) {
    const unplaced: string[] = []
    for (const [field, message] of Object.entries(error.errors)) {
      if (fields.includes(field)) setError(field as Path<T>, { type: 'server', message })
      else unplaced.push(message)
    }
    return unplaced.length ? unplaced.join(' ') : null
  }
  return SAVE_FAILED
}

/** A form that can't load the lists for its pickers closes and says so (R11.4). */
export function useCloseIfListsFail(failed: boolean, onCancel: () => void, what: string) {
  useEffect(() => {
    if (!failed) return
    toast.error(`Couldn't load the ${what} this form needs, so it was closed. Try again.`)
    onCancel()
  }, [failed, onCancel, what])
}

export const blankToNull = (value: string) => (value.trim() === '' ? null : value.trim())

export const WEBSITE_MESSAGE = 'Enter a website address starting with http:// or https://.'

/**
 * The server's website rule (R1.3, R12), checked before saving so a mistyped address doesn't
 * send a request the server refuses. A blank is fine. With no scheme, https:// is assumed;
 * "example.com:8080" is a host and port, not a scheme. Anything but http and https is refused.
 */
export function websiteProblem(raw: string): string | null {
  const value = raw.trim()
  if (value === '') return null
  if (/\s/.test(value)) return WEBSITE_MESSAGE
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):(.*)$/s.exec(value)
  const hasScheme = scheme !== null && !/^\d/.test(scheme[2])
  if (hasScheme && (!['http', 'https'].includes(scheme[1].toLowerCase()) || !scheme[2].startsWith('//')))
    return WEBSITE_MESSAGE
  try {
    const url = new URL(hasScheme ? value : `https://${value}`)
    return ['http:', 'https:'].includes(url.protocol) && url.hostname ? null : WEBSITE_MESSAGE
  } catch {
    return WEBSITE_MESSAGE
  }
}
