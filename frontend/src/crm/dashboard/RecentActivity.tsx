// Recent activity (spec R6.8, D4.1): the 10 newest activities and stage changes, nothing
// dated in the future. Each has its round type icon, its description, then the record it's
// on, linked, and when.

import { Link } from 'react-router'
import { dateTime, dayAndTime } from '../../lib/format'
import type { TimelineEntry } from '../queries'
import { TypeIcon } from '../Timeline'

export function RecentActivity({ entries }: { entries: TimelineEntry[] }) {
  return (
    <section
      aria-label="Recent activity"
      className="flex min-h-0 flex-[1_1_0] flex-col rounded-panel bg-panel px-5 pt-[18px] pb-3"
    >
      <h2 className="m-0 mb-2 flex-none text-section font-semibold">Recent activity</h2>
      {entries.length === 0 ? (
        <p className="m-0 py-4 text-center font-serif text-greeting">Nothing has happened yet.</p>
      ) : (
        <ol aria-label="Recent activity entries" className="scroll-quiet m-0 min-h-0 list-none overflow-y-auto p-0">
          {entries.map((entry) => {
            const record = entry.deal
              ? { to: `/deals/${entry.deal.id}`, name: entry.deal.name }
              : entry.contact
                ? { to: `/contacts/${entry.contact.id}`, name: entry.contact.name }
                : null
            return (
              <li key={`${entry.kind}-${entry.id}`} className="flex gap-2.5 py-1.5">
                <TypeIcon type={entry.type} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-label" title={entry.description}>
                    {entry.description}
                  </div>
                  <div className="flex min-w-0 text-small text-ink-muted">
                    {record && (
                      <>
                        <Link
                          to={record.to}
                          className="truncate font-semibold text-ink hover:underline"
                          title={record.name}
                        >
                          {record.name}
                        </Link>
                        <span className="flex-none whitespace-pre">, </span>
                      </>
                    )}
                    <time dateTime={entry.at} title={dateTime(entry.at)} className="flex-none">
                      {dayAndTime(entry.at)}
                    </time>
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
