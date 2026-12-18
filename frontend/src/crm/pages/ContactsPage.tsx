import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Button } from '../../components/Button'
import { ConfirmDelete } from '../../components/ConfirmDelete'
import { DataTable, matchesSearch, None, useTableSearch, type TableColumn } from '../../components/DataTable'
import { Dialog } from '../../components/Dialog'
import { PageHeader } from '../../components/PageHeader'
import { QueryState } from '../../components/QueryState'
import { statusLabel, StatusChip } from '../chips'
import { contactDeleteText } from '../deleteText'
import { ContactForm } from '../forms/ContactForm'
import {
  useContacts,
  useDeleteImpact,
  useDeleteRecord,
  type Contact,
  type ContactImpact,
  type Status,
} from '../queries'

const STATUS_ORDER: Record<Status, number> = { lead: 0, qualified: 1, customer: 2 }
const FILTERS: (Status | 'all')[] = ['all', 'lead', 'qualified', 'customer']

const searchFields = (c: Contact) => [c.name, c.email]

const columns: TableColumn<Contact>[] = [
  { id: 'name', header: 'Name', sortValue: (c) => c.name },
  {
    id: 'organization',
    header: 'Organization',
    sortValue: (c) => c.organization_name ?? undefined,
    cell: (c) => c.organization_name ?? <None />,
  },
  { id: 'job_title', header: 'Job title', sortValue: (c) => c.job_title ?? undefined },
  { id: 'email', header: 'Email', sortValue: (c) => c.email ?? undefined },
  {
    id: 'phone',
    header: 'Phone',
    width: 'w-36',
    sortValue: (c) => c.phone ?? undefined,
    cell: (c) => (c.phone ? <span className="nums text-number">{c.phone}</span> : <None />),
  },
  {
    id: 'status',
    header: 'Status',
    width: 'w-28',
    sortValue: (c) => STATUS_ORDER[c.status],
    cell: (c) => <StatusChip status={c.status} />,
  },
]

/** All, Lead, Qualified and Customer, each with its count among the rows the search matches (R2.6). */
function StatusFilter({
  rows,
  value,
  onChange,
}: {
  rows: Contact[]
  value: Status | 'all'
  onChange: (value: Status | 'all') => void
}) {
  const search = useTableSearch()
  const matching = rows.filter((c) => matchesSearch(searchFields(c), search))
  return (
    <div role="group" aria-label="Status" className="inline-flex gap-0.5 rounded-control bg-panel p-[3px]">
      {FILTERS.map((filter) => {
        const count = filter === 'all' ? matching.length : matching.filter((c) => c.status === filter).length
        const on = filter === value
        return (
          <button
            key={filter}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(filter)}
            className={`rounded-[6px] px-3 py-[5px] text-label font-medium ${on ? 'bg-selected-bg text-selected-text' : 'text-ink-muted hover:text-ink'}`}
          >
            {filter === 'all' ? 'All' : statusLabel(filter)} <span className="nums opacity-80">{count}</span>
          </button>
        )
      })}
    </div>
  )
}

export function ContactsPage() {
  const contacts = useContacts()
  const [params, setParams] = useSearchParams()
  const status = (FILTERS.includes(params.get('status') as Status) ? params.get('status') : 'all') as Status | 'all'
  const [editing, setEditing] = useState<Contact | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Contact | null>(null)
  const impact = useDeleteImpact<ContactImpact>('contacts', deleting?.id ?? null)
  const remove = useDeleteRecord()

  const setStatus = (next: Status | 'all') =>
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        if (next === 'all') updated.delete('status')
        else updated.set('status', next)
        updated.delete('page')
        return updated
      },
      { replace: true },
    )

  const add = (
    <Button icon={<Plus />} onClick={() => setEditing('new')}>
      Add contact
    </Button>
  )

  return (
    <>
      <PageHeader title="Contacts" actions={add}>
        {contacts.data && <span className="nums text-section text-ink-muted">{contacts.data.length}</span>}
      </PageHeader>
      <QueryState query={contacts}>
        {(rows) => (
          <DataTable
            allCount={rows.length}
            rows={status === 'all' ? rows : rows.filter((c) => c.status === status)}
            columns={columns}
            searchFields={searchFields}
            searchLabel="Search contacts"
            defaultSort={{ id: 'name', desc: false }}
            rowKey={(c) => c.id}
            rowHref={(c) => `/contacts/${c.id}`}
            rowName={(c) => c.name}
            onEdit={setEditing}
            onDelete={setDeleting}
            empty={{ message: 'No contacts yet. Add the first one.', action: add }}
            filter={rows.length > 0 && <StatusFilter rows={rows} value={status} onChange={setStatus} />}
            onClearFilter={() => setStatus('all')}
          />
        )}
      </QueryState>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing === 'new' ? 'Add contact' : 'Edit contact'}
      >
        {editing !== null && (
          <ContactForm
            contact={editing === 'new' ? undefined : editing}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              setEditing(null)
              toast.success('Contact saved.')
            }}
          />
        )}
      </Dialog>
      <ConfirmDelete
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        name={deleting?.name ?? ''}
        impact={impact}
        wording={(counts) => contactDeleteText(deleting!.name, counts)}
        onDelete={async () => {
          await remove.mutateAsync({ kind: 'contacts', id: deleting!.id })
          toast.success('Contact deleted.')
        }}
      />
    </>
  )
}
