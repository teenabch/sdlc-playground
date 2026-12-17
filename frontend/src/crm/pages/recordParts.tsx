// What the three record pages share (spec R3, D4.3): the id in the address, the "no longer
// exists" message, the details list and the panels of linked records.

import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { NotFound } from '../../components/NotFound'
import { NotFoundError } from '../../lib/api'
import { money } from '../../lib/format'
import { LateChip, StageChip, StatusChip } from '../chips'
import type { Contact, Deal } from '../queries'

/** The record id in the address, or null for one that couldn't be an id, such as /deals/abc. */
export function useRecordId(): number | null {
  const { id = '' } = useParams()
  return /^[1-9]\d{0,15}$/.test(id) ? Number(id) : null
}

const SECTION = {
  organization: { to: '/organizations', label: 'Back to Organizations' },
  contact: { to: '/contacts', label: 'Back to Contacts' },
  deal: { to: '/deals', label: 'Back to Deals' },
}

/** "This deal no longer exists", with a link back to its section (R3.6). */
export function RecordMissing({ noun }: { noun: keyof typeof SECTION }) {
  return (
    <NotFound message={`This ${noun} no longer exists.`} backTo={SECTION[noun].to} backLabel={SECTION[noun].label} />
  )
}

export const isMissing = (error: unknown) => error instanceof NotFoundError

/** Details and linked records on the left third, the timeline on the right two-thirds (D4.3). */
export function RecordBody({ side, timeline }: { side: ReactNode; timeline: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(280px,1fr)_2fr] items-start gap-3">
      <div className="flex min-w-0 flex-col gap-3">{side}</div>
      <div className="min-w-0">{timeline}</div>
    </div>
  )
}

export function Panel({
  title,
  count,
  action,
  children,
}: {
  title: string
  count?: number
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-label={title} className="rounded-panel bg-panel px-5 py-[18px]">
      <div className="mb-2 flex min-h-8 items-center gap-2.5">
        <h2 className="m-0 text-section font-semibold">{title}</h2>
        {count !== undefined && <span className="nums text-label text-ink-muted">{count}</span>}
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </section>
  )
}

/** Label and value pairs. A blank value shows as "None" in muted text. */
export function DetailList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="m-0 flex flex-col gap-3">
      {items.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="text-small font-semibold text-ink-muted">{label}</dt>
          <dd className="m-0 mt-0.5 break-words">{value ?? <span className="text-ink-muted">None</span>}</dd>
        </div>
      ))}
    </dl>
  )
}

/** A list of linked records, or a line saying there are none yet. */
export function LinkedList<T>({ items, empty, render }: { items: T[]; empty: string; render: (item: T) => ReactNode }) {
  if (items.length === 0) return <p className="m-0 text-ink-muted">{empty}</p>
  return <ul className="m-0 flex list-none flex-col p-0">{items.map(render)}</ul>
}

/** A linked deal: its name, stage, value and any Late chip. */
export function DealRow({ deal }: { deal: Deal }) {
  return (
    <li className="flex min-w-0 items-center gap-2 border-b border-bg py-2 last:border-b-0">
      <div className="min-w-0 flex-1">
        <Link to={`/deals/${deal.id}`} className="block truncate font-semibold hover:underline" title={deal.name}>
          {deal.name}
        </Link>
        <div className="mt-1 flex items-center gap-2">
          <StageChip stage={deal.stage} />
          {deal.is_late && <LateChip />}
        </div>
      </div>
      <span className="nums flex-none text-number">{money(deal.value)}</span>
    </li>
  )
}

/** A linked contact: their name, job title and status. */
export function ContactRow({ contact }: { contact: Contact }) {
  return (
    <li className="flex min-w-0 items-center gap-2 border-b border-bg py-2 last:border-b-0">
      <div className="min-w-0 flex-1">
        <Link
          to={`/contacts/${contact.id}`}
          className="block truncate font-semibold hover:underline"
          title={contact.name}
        >
          {contact.name}
        </Link>
        {contact.job_title && (
          <div className="truncate text-small text-ink-muted" title={contact.job_title}>
            {contact.job_title}
          </div>
        )}
      </div>
      <StatusChip status={contact.status} />
    </li>
  )
}

/** A link to a linked record among the details. */
export const linkClass = 'font-semibold text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink'
