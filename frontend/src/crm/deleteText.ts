// The delete dialogs' sentences (spec R8.1). They name the record, give the real counts, and
// say it can't be undone. A contact's dialog uses their name, not pronouns.

import { money } from '../lib/format'
import type { ContactImpact, DealImpact, OrganizationImpact } from './queries'

export type DeleteText = { title: string; lines: string[]; button: string }

const UNDO = "This can't be undone."

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

function joinAnd(parts: string[]): string {
  return parts.length === 2 ? `${parts[0]} and ${parts[1]}` : parts[0]
}

function possessive(name: string): string {
  return `${name}'s`
}

export function organizationDeleteText(name: string, impact: OrganizationImpact): DeleteText {
  const kept = [
    impact.contacts && count(impact.contacts, 'contact', 'contacts'),
    impact.deals && count(impact.deals, 'deal', 'deals'),
  ].filter(Boolean) as string[]
  const total = impact.contacts + impact.deals
  const lines = kept.length ? [`Its ${joinAnd(kept)} will stay, with no organization.`] : []
  return { title: `Delete ${name}?`, lines: total ? [...lines, UNDO] : [UNDO], button: `Delete ${name}` }
}

export function contactDeleteText(name: string, impact: ContactImpact): DeleteText {
  const lines: string[] = []
  if (impact.deals)
    lines.push(`${possessive(name)} ${count(impact.deals, 'deal', 'deals')} will stay, with no main contact.`)
  if (impact.activities)
    lines.push(`${possessive(name)} ${count(impact.activities, 'activity', 'activities')} will be deleted.`)
  return { title: `Delete ${name}?`, lines: [...lines, UNDO], button: `Delete ${name}` }
}

export function dealDeleteText(name: string, impact: DealImpact): DeleteText {
  const lines: string[] = []
  if (impact.timeline_entries)
    lines.push(`Its ${count(impact.timeline_entries, 'timeline entry', 'timeline entries')} will be deleted.`)
  if (impact.won) lines.push(`It was won, so its ${money(impact.value)} will leave the dashboard's revenue.`)
  return { title: `Delete ${name}?`, lines: [...lines, UNDO], button: `Delete ${name}` }
}

export function activityDeleteText(description: string): DeleteText {
  return {
    title: `Delete “${description}”?`,
    lines: ['It will be removed from every timeline and from the dashboard.', UNDO],
    button: 'Delete activity',
  }
}
