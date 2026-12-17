// Money, dates and times as spec D2.4 words them. Plain dates (YYYY-MM-DD) go through
// parseISO, because new Date("2026-10-31") reads as UTC and shows the day before in US time
// zones (plan risk 10). Times from the API are UTC with a Z, shown in local time.

import { differenceInCalendarDays, differenceInMinutes, format, parseISO as dateFnsParseISO } from 'date-fns'

const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
})

/** $12,500. Always with the currency. */
export function money(value: number): string {
  return dollars.format(value)
}

/** Chart axes: $0, $500, $40k, $1.2M. */
export function axisMoney(value: number): string {
  const sign = value < 0 ? '-' : ''
  const n = Math.abs(value)
  const short = (x: number) => String(Number(x.toFixed(1)))
  if (n >= 1_000_000) return `${sign}$${short(n / 1_000_000)}M`
  if (n >= 1_000) return `${sign}$${short(n / 1_000)}k`
  return `${sign}$${n}`
}

/** Short money for a small label: $174k, $1.2M. Whole thousands, so it fits a narrow block. */
export function shortMoney(value: number): string {
  if (Math.abs(value) >= 1_000_000) return axisMoney(value)
  if (Math.abs(value) >= 1_000) return (value < 0 ? '-' : '') + '$' + Math.round(Math.abs(value) / 1000) + 'k'
  return money(value)
}

/** 41% from 0.4123. */
export function percent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`
}

/** A plain date or a time from the API, as a Date. */
export function parseISO(value: string): Date {
  return dateFnsParseISO(value)
}

/** Mar 12, 2026 */
export function date(value: string | Date): string {
  return format(typeof value === 'string' ? parseISO(value) : value, 'MMM d, yyyy')
}

/** Mar 12, without the year. */
export function shortDate(value: string | Date): string {
  return format(typeof value === 'string' ? parseISO(value) : value, 'MMM d')
}

/** 10:20 AM, local time. */
export function time(value: string | Date): string {
  return format(typeof value === 'string' ? parseISO(value) : value, 'h:mm a')
}

/** Mar 12, 2026, 10:20 AM: the full date and time, for hovering. */
export function dateTime(value: string | Date): string {
  const d = typeof value === 'string' ? parseISO(value) : value
  return `${date(d)}, ${time(d)}`
}

/** "Just now", "5 minutes ago", "3 hours ago", "Yesterday", "3 days ago", or the date. */
export function relativeTime(value: string | Date, now: Date = new Date()): string {
  const d = typeof value === 'string' ? parseISO(value) : value
  const minutes = differenceInMinutes(now, d)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`
  const days = differenceInCalendarDays(now, d)
  if (days === 0) {
    const hours = Math.floor(minutes / 60)
    return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
  }
  if (days === 1) return 'Yesterday'
  if (days < 30) return `${days} days ago`
  return date(d)
}

/** "Today, 10:20 AM", "Yesterday, 4:40 PM", or "Mar 12, 10:20 AM" (recent activity). */
export function dayAndTime(value: string | Date, now: Date = new Date()): string {
  const d = typeof value === 'string' ? parseISO(value) : value
  const days = differenceInCalendarDays(now, d)
  const day = days === 0 ? 'Today' : days === 1 ? 'Yesterday' : shortDate(d)
  return `${day}, ${time(d)}`
}

/** Today's local date as YYYY-MM-DD. */
export function isoDate(d: Date): string {
  return format(d, 'yyyy-MM-dd')
}
