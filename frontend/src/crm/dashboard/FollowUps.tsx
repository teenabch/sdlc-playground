// Follow-ups (spec R4.3, R6.7, D4.1): overdue first, oldest first, then today's, then the next
// 14 days by date, with a count of later ones. Ticking one marks it done at once, says
// "Marked done" with Undo, and rolls back with a message if the server refuses (R11.5).

import { useDeferredValue } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Checkbox } from '../../components/Checkbox'
import { Chip } from '../../components/Chip'
import { date, shortDate } from '../../lib/format'
import { useFollowUpTick, type Dashboard, type FollowUpItem } from '../queries'

// Drawn first; the rest follow in a background render React splits into short slices, so a
// long list doesn't hold up the page while it loads (R10.1: 250 follow-ups took about 200ms).
const FIRST_DRAWN = 30

const late = (days: number) => `${days} ${days === 1 ? 'day' : 'days'} late`

function Item({
  item,
  due,
  onDone,
}: {
  item: FollowUpItem
  due: 'overdue' | 'today' | 'upcoming'
  onDone: (item: FollowUpItem) => void
}) {
  const tick = useFollowUpTick()
  // Ticked at once; it leaves the list when the dashboard has refreshed.
  const done = tick.isPending ? tick.variables.done : false
  const record = item.deal
    ? { to: `/deals/${item.deal.id}`, name: item.deal.name }
    : item.contact
      ? { to: `/contacts/${item.contact.id}`, name: item.contact.name }
      : null
  // A ticked item leaves the list once the dashboard refreshes, so this uses the promise, which
  // settles even after the item is gone; mutate's own callbacks would not run then.
  const change = (next: boolean) =>
    tick.mutateAsync({ id: item.id, done: next }).then(
      () => next && onDone(item),
      () => toast.error(`Couldn't mark “${item.description}” as done, so it's back on the list. Try again.`),
    )
  return (
    <li className="flex items-start gap-3 py-[9px]" data-follow-up={item.id}>
      <span className="pt-px">
        <Checkbox checked={done} onCheckedChange={change} label={`Mark done: ${item.description}`} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium" title={item.description}>
          {item.description}
        </div>
        <div className="mt-[3px] flex min-w-0 items-center gap-2 text-small text-ink-muted">
          {due === 'overdue' ? (
            <Chip tone="alert" small title={`Due ${date(item.follow_up_date)}`}>
              {late(item.days_late)}
            </Chip>
          ) : (
            <span className="nums flex-none" title={date(item.follow_up_date)}>
              {due === 'today' ? 'Today' : shortDate(item.follow_up_date)}
            </span>
          )}
          {record && (
            <Link to={record.to} className="truncate hover:text-ink hover:underline" title={record.name}>
              {record.name}
            </Link>
          )}
        </div>
      </div>
    </li>
  )
}

export function FollowUps({ followUps }: { followUps: Dashboard['follow_ups'] }) {
  const undo = useFollowUpTick()
  const { overdue, today, upcoming, later_count, overdue_count, upcoming_count } = followUps
  const onDone = (item: FollowUpItem) =>
    toast.success('Marked done', {
      action: {
        label: 'Undo',
        onClick: () =>
          undo.mutate(
            { id: item.id, done: false },
            { onError: () => toast.error(`Couldn't undo that. “${item.description}” is still marked done.`) },
          ),
      },
    })
  const items = [
    ...overdue.map((item) => ({ item, due: 'overdue' as const })),
    ...today.map((item) => ({ item, due: 'today' as const })),
    ...upcoming.map((item) => ({ item, due: 'upcoming' as const })),
  ]
  const drawAll = useDeferredValue(true, false)
  const empty = items.length === 0

  return (
    <section
      aria-label="Follow-ups"
      className="flex min-h-0 flex-[1.6_1_0] flex-col rounded-panel bg-panel px-5 pt-[18px] pb-3"
    >
      <div className="mb-1 flex flex-none items-baseline gap-2.5">
        <h2 className="m-0 text-section font-semibold">Follow-ups</h2>
        <span className="ml-auto text-label text-ink-muted">
          {overdue_count} overdue, {upcoming_count} upcoming
        </span>
      </div>
      {empty ? (
        <p className="m-0 py-6 text-center font-serif text-greeting">
          {later_count ? 'Nothing due in the next 14 days.' : 'No follow-ups due.'}
        </p>
      ) : (
        <ul aria-label="Follow-ups due" className="scroll-quiet m-0 min-h-0 flex-1 list-none overflow-y-auto p-0">
          {(drawAll ? items : items.slice(0, FIRST_DRAWN)).map(({ item, due }) => (
            <Item key={item.id} item={item} due={due} onDone={onDone} />
          ))}
        </ul>
      )}
      {later_count > 0 && (
        <p className="m-0 flex-none pt-1.5 pl-[30px] text-small text-ink-muted">{later_count} more upcoming</p>
      )}
    </section>
  )
}
