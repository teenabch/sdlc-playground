// A record's timeline (spec R3.1 to R3.5, R4, D4.3): activities and stage changes, newest
// first, 50 at a time. Follow-ups tick at once and roll back if the server refuses (R11.5).
// Activities can be edited and deleted here; stage changes can't.

import { differenceInCalendarDays } from 'date-fns'
import { ArrowRight, FileText, Mail, Pencil, Phone, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Button, IconButton } from '../components/Button'
import { Checkbox } from '../components/Checkbox'
import { Chip } from '../components/Chip'
import { ConfirmDelete } from '../components/ConfirmDelete'
import { Dialog } from '../components/Dialog'
import { EmptyState } from '../components/EmptyState'
import { QueryState } from '../components/QueryState'
import { date, dateTime, parseISO, relativeTime } from '../lib/format'
import { useToday } from '../lib/useToday'
import { activityDeleteText } from './deleteText'
import { ActivityForm } from './forms/ActivityForm'
import { useDeleteRecord, useFollowUpTick, useTimeline, type RecordKind, type TimelineEntry } from './queries'

const TYPE_ICON: Record<TimelineEntry['type'], { icon: ReactNode; className: string; label: string }> = {
  call: { icon: <Phone />, className: 'bg-primary text-midnight', label: 'Call' },
  email: { icon: <Mail />, className: 'bg-secondary text-midnight', label: 'Email' },
  note: { icon: <FileText />, className: 'bg-tertiary text-midnight', label: 'Note' },
  stage_change: { icon: <ArrowRight />, className: 'bg-info-chip text-white', label: 'Stage change' },
}

/** The round icon for an activity's type or a stage change, in its color (D4.3). */
export function TypeIcon({ type }: { type: TimelineEntry['type'] }) {
  const { icon, className, label } = TYPE_ICON[type]
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`grid size-7 flex-none place-items-center rounded-full [&_svg]:size-3.5 ${className}`}
    >
      {icon}
    </span>
  )
}

/** The record an entry came from, on a page that gathers entries from several records. */
function sourceOf(entry: TimelineEntry, page: RecordKind): { to: string; name: string } | null {
  if (page === 'deals') return null
  if (entry.deal) return { to: `/deals/${entry.deal.id}`, name: entry.deal.name }
  if (page === 'organizations' && entry.contact)
    return { to: `/contacts/${entry.contact.id}`, name: entry.contact.name }
  return null
}

function followUpText(due: string, done: boolean, today: string): { text: string; overdue: boolean } {
  if (done) return { text: `Follow-up done, ${date(due)}`, overdue: false }
  const late = differenceInCalendarDays(parseISO(today), parseISO(due))
  if (late > 0) return { text: `Follow-up ${late} ${late === 1 ? 'day' : 'days'} late`, overdue: true }
  if (late === 0) return { text: 'Follow up today', overdue: false }
  return { text: `Follow up by ${date(due)}`, overdue: false }
}

function FollowUp({ entry }: { entry: TimelineEntry }) {
  const today = useToday()
  const tick = useFollowUpTick()
  // While the save is on its way, the box shows what was asked for.
  const done = tick.isPending ? tick.variables.done : Boolean(entry.follow_up_done)
  const { text, overdue } = followUpText(entry.follow_up_date!, done, today)
  const change = (next: boolean) =>
    tick.mutate(
      { id: entry.id, done: next },
      {
        onError: () =>
          toast.error(
            `Couldn't mark “${entry.description}” as ${next ? 'done' : 'not done'}, so it's back as it was. Try again.`,
          ),
      },
    )
  return (
    <div className="mt-2 flex items-center gap-2">
      <Checkbox checked={done} onCheckedChange={change} label={`Follow-up done: ${entry.description}`} />
      {done ? (
        <span className="text-small text-ink-muted" title={date(entry.follow_up_date!)}>
          {text}
        </span>
      ) : overdue ? (
        <Chip tone="alert" small title={`Due ${date(entry.follow_up_date!)}`}>
          {text}
        </Chip>
      ) : (
        <span className="text-small text-ink" title={date(entry.follow_up_date!)}>
          {text}
        </span>
      )}
    </div>
  )
}

type EntryProps = {
  entry: TimelineEntry
  page: RecordKind
  onEdit: (entry: TimelineEntry) => void
  onDelete: (entry: TimelineEntry) => void
}

function Entry({ entry, page, onEdit, onDelete }: EntryProps) {
  const source = sourceOf(entry, page)
  const isActivity = entry.kind === 'activity'
  return (
    <li className="group flex gap-3 py-3" data-entry={`${entry.kind}-${entry.id}`}>
      <TypeIcon type={entry.type} />
      <div className="min-w-0 flex-1">
        <p className="m-0 break-words whitespace-pre-line">{entry.description}</p>
        <p className="m-0 mt-0.5 flex min-w-0 text-small text-ink-muted">
          {source && (
            <>
              <Link to={source.to} className="truncate font-semibold text-ink hover:underline" title={source.name}>
                {source.name}
              </Link>
              <span className="flex-none whitespace-pre">, </span>
            </>
          )}
          <time dateTime={entry.at} title={dateTime(entry.at)} className="flex-none">
            {relativeTime(entry.at)}
          </time>
        </p>
        {isActivity && entry.follow_up_date && <FollowUp entry={entry} />}
      </div>
      {isActivity && (
        <div className="flex flex-none items-start gap-0.5">
          <IconButton label={`Edit ${entry.description}`} onClick={() => onEdit(entry)}>
            <Pencil />
          </IconButton>
          <IconButton
            label={`Delete ${entry.description}`}
            onClick={() => onDelete(entry)}
            className="hover:text-alert-text"
          >
            <Trash2 />
          </IconButton>
        </div>
      )}
    </li>
  )
}

type Props = {
  kind: RecordKind
  id: number
  /** The record new activities are logged on. Organization pages have no Log activity form (R3.4). */
  logOn?: { contact_id: number } | { deal_id: number }
}

export function Timeline({ kind, id, logOn }: Props) {
  const timeline = useTimeline(kind, id)
  const [editing, setEditing] = useState<TimelineEntry | null>(null)
  const [deleting, setDeleting] = useState<TimelineEntry | null>(null)
  const remove = useDeleteRecord()

  return (
    <section aria-labelledby="timeline-heading" className="rounded-panel bg-panel px-5 py-[18px]">
      <h2 id="timeline-heading" className="m-0 mb-3 text-section font-semibold">
        Timeline
      </h2>
      {logOn && (
        <div className="mb-4 rounded-card bg-bg/60 p-4">
          <ActivityForm on={logOn} onSaved={() => toast.success('Activity logged.')} />
        </div>
      )}
      <QueryState query={timeline}>
        {(data) => {
          // Pages are read by offset, so a write between two reads can repeat an entry.
          const seen = new Set<string>()
          const entries = data.pages
            .flatMap((p) => p.entries)
            .filter((e) => {
              const key = `${e.kind}-${e.id}`
              if (seen.has(key)) return false
              seen.add(key)
              return true
            })
          if (entries.length === 0)
            return (
              <EmptyState
                message={logOn ? 'Nothing logged yet. Log the first activity above.' : 'Nothing logged yet.'}
              />
            )
          return (
            <>
              <ol aria-label="Timeline entries" className="m-0 list-none divide-y divide-bg p-0">
                {entries.map((entry) => (
                  <Entry
                    key={`${entry.kind}-${entry.id}`}
                    entry={entry}
                    page={kind}
                    onEdit={setEditing}
                    onDelete={setDeleting}
                  />
                ))}
              </ol>
              {timeline.hasNextPage && (
                <div className="mt-3 flex justify-center">
                  <Button
                    variant="quiet"
                    onClick={() => void timeline.fetchNextPage()}
                    disabled={timeline.isFetchingNextPage}
                  >
                    {timeline.isFetchingNextPage ? 'Loading...' : 'Show more'}
                  </Button>
                </div>
              )}
            </>
          )
        }}
      </QueryState>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title="Edit activity"
        width={560}
      >
        {editing && (
          <ActivityForm
            activity={{
              id: editing.id,
              type: editing.type as Exclude<TimelineEntry['type'], 'stage_change'>,
              description: editing.description,
              occurred_at: editing.at,
              follow_up_date: editing.follow_up_date ?? null,
            }}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              setEditing(null)
              toast.success('Activity saved.')
            }}
          />
        )}
      </Dialog>
      <ConfirmDelete
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        name={deleting?.description ?? ''}
        // An activity's delete changes nothing else, so there are no counts to read.
        impact={{ data: deleting ? true : undefined, isError: false }}
        wording={() => activityDeleteText(deleting!.description)}
        onDelete={async () => {
          await remove.mutateAsync({ kind: 'activities', id: deleting!.id })
          toast.success('Activity deleted.')
        }}
      />
    </section>
  )
}
