import { Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '../../components/Button'
import { ConfirmDelete } from '../../components/ConfirmDelete'
import { DataTable, None, type TableColumn } from '../../components/DataTable'
import { Dialog } from '../../components/Dialog'
import { PageHeader } from '../../components/PageHeader'
import { QueryState } from '../../components/QueryState'
import { money } from '../../lib/format'
import { organizationDeleteText } from '../deleteText'
import { OrganizationForm } from '../forms/OrganizationForm'
import {
  useDeleteImpact,
  useDeleteRecord,
  useOrganizations,
  type OrganizationImpact,
  type OrganizationRow,
} from '../queries'

const columns: TableColumn<OrganizationRow>[] = [
  { id: 'name', header: 'Name', sortValue: (o) => o.name },
  { id: 'industry', header: 'Industry', sortValue: (o) => o.industry ?? undefined },
  {
    id: 'website',
    header: 'Website',
    sortValue: (o) => o.website ?? undefined,
    cell: (o) =>
      o.website ? (
        <a
          href={o.website}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-primary-text underline-offset-2 hover:underline"
        >
          {o.website.replace(/^https?:\/\//i, '').replace(/\/$/, '')}
        </a>
      ) : (
        <None />
      ),
  },
  { id: 'contacts', header: 'Contacts', sortValue: (o) => o.contact_count, numeric: true },
  { id: 'open_deals', header: 'Open deals', sortValue: (o) => o.open_deal_count, numeric: true },
  {
    id: 'open_value',
    header: 'Open value',
    sortValue: (o) => o.open_value,
    numeric: true,
    cell: (o) => money(o.open_value),
  },
]

export function OrganizationsPage() {
  const organizations = useOrganizations()
  const [editing, setEditing] = useState<OrganizationRow | 'new' | null>(null)
  const [deleting, setDeleting] = useState<OrganizationRow | null>(null)
  const impact = useDeleteImpact<OrganizationImpact>('organizations', deleting?.id ?? null)
  const remove = useDeleteRecord()
  const add = (
    <Button icon={<Plus />} onClick={() => setEditing('new')}>
      Add organization
    </Button>
  )

  return (
    <>
      <PageHeader title="Organizations" actions={add}>
        {organizations.data && <span className="nums text-section text-ink-muted">{organizations.data.length}</span>}
      </PageHeader>
      <QueryState query={organizations}>
        {(rows) => (
          <DataTable
            allCount={rows.length}
            rows={rows}
            columns={columns}
            searchFields={(o) => [o.name]}
            searchLabel="Search organizations"
            defaultSort={{ id: 'name', desc: false }}
            rowKey={(o) => o.id}
            rowHref={(o) => `/organizations/${o.id}`}
            rowName={(o) => o.name}
            onEdit={setEditing}
            onDelete={setDeleting}
            empty={{ message: 'No organizations yet. Add the first one.', action: add }}
          />
        )}
      </QueryState>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing === 'new' ? 'Add organization' : 'Edit organization'}
      >
        {editing !== null && (
          <OrganizationForm
            organization={editing === 'new' ? undefined : editing}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              setEditing(null)
              toast.success('Organization saved.')
            }}
          />
        )}
      </Dialog>
      <ConfirmDelete
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        name={deleting?.name ?? ''}
        impact={impact}
        wording={(counts) => organizationDeleteText(deleting!.name, counts)}
        onDelete={async () => {
          await remove.mutateAsync({ kind: 'organizations', id: deleting!.id })
          toast.success('Organization deleted.')
        }}
      />
    </>
  )
}
