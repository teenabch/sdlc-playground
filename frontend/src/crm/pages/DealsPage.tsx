import { Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '../../components/Button'
import { ConfirmDelete } from '../../components/ConfirmDelete'
import { DataTable, None, type TableColumn } from '../../components/DataTable'
import { Dialog } from '../../components/Dialog'
import { PageHeader } from '../../components/PageHeader'
import { QueryState } from '../../components/QueryState'
import { date, money } from '../../lib/format'
import { LateChip, StageChip } from '../chips'
import { isOpenStage, STAGE_ORDER } from '../deals'
import { dealDeleteText } from '../deleteText'
import { DealForm } from '../forms/DealForm'
import { useDeals, useDeleteImpact, useDeleteRecord, type Deal, type DealImpact, type DealSaved } from '../queries'

const columns: TableColumn<Deal>[] = [
  { id: 'name', header: 'Name', sortValue: (d) => d.name },
  {
    id: 'organization',
    header: 'Organization',
    sortValue: (d) => d.organization_name ?? undefined,
    cell: (d) => d.organization_name ?? <None />,
  },
  {
    id: 'contact',
    header: 'Main contact',
    sortValue: (d) => d.main_contact_name ?? undefined,
    cell: (d) => d.main_contact_name ?? <None />,
  },
  // Stage sorts in pipeline order (spec, calls made).
  {
    id: 'stage',
    header: 'Stage',
    width: 'w-32',
    sortValue: (d) => STAGE_ORDER[d.stage],
    cell: (d) => <StageChip stage={d.stage} />,
  },
  { id: 'value', header: 'Value', sortValue: (d) => d.value, numeric: true, cell: (d) => money(d.value) },
  {
    id: 'probability',
    header: 'Probability',
    width: 'w-24',
    sortValue: (d) => d.probability,
    numeric: true,
    cell: (d) => `${d.probability}%`,
  },
  {
    id: 'expected',
    header: 'Expected revenue',
    width: 'w-24',
    numeric: true,
    // Expected revenue counts open deals only.
    sortValue: (d) => (isOpenStage(d.stage) ? d.expected_revenue : undefined),
    cell: (d) => (isOpenStage(d.stage) ? money(d.expected_revenue) : <span className="text-ink-muted">&mdash;</span>),
  },
  {
    id: 'close_date',
    header: 'Close date',
    width: 'w-40',
    sortValue: (d) => d.close_date,
    cell: (d) => (
      <span className="inline-flex items-center gap-2 whitespace-nowrap">
        <span className={`nums text-number ${d.is_late ? 'font-semibold text-alert-chip' : ''}`}>
          {date(d.close_date)}
        </span>
        {d.is_late && <LateChip />}
      </span>
    ),
  },
]

/** "Deal saved. Sam Carter is now a customer." when a save made one (R5.2). */
export function dealSavedMessage(saved: DealSaved): string {
  return saved.new_customer ? `Deal saved. ${saved.new_customer.name} is now a customer.` : 'Deal saved.'
}

export function DealsPage() {
  const deals = useDeals()
  const [editing, setEditing] = useState<Deal | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Deal | null>(null)
  const impact = useDeleteImpact<DealImpact>('deals', deleting?.id ?? null)
  const remove = useDeleteRecord()
  const add = (
    <Button icon={<Plus />} onClick={() => setEditing('new')}>
      Add deal
    </Button>
  )

  return (
    <>
      <PageHeader title="Deals" actions={add}>
        {deals.data && <span className="nums text-section text-ink-muted">{deals.data.length}</span>}
      </PageHeader>
      <QueryState query={deals}>
        {(rows) => (
          <DataTable
            allCount={rows.length}
            rows={rows}
            columns={columns}
            searchFields={(d) => [d.name, d.organization_name]}
            searchLabel="Search deals"
            defaultSort={{ id: 'close_date', desc: false }}
            rowKey={(d) => d.id}
            rowHref={(d) => `/deals/${d.id}`}
            rowName={(d) => d.name}
            onEdit={setEditing}
            onDelete={setDeleting}
            empty={{ message: 'No deals yet. Add the first one.', action: add }}
          />
        )}
      </QueryState>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing === 'new' ? 'Add deal' : 'Edit deal'}
        width={600}
      >
        {editing !== null && (
          <DealForm
            deal={editing === 'new' ? undefined : editing}
            onCancel={() => setEditing(null)}
            onSaved={(saved) => {
              setEditing(null)
              toast.success(dealSavedMessage(saved))
            }}
          />
        )}
      </Dialog>
      <ConfirmDelete
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        name={deleting?.name ?? ''}
        impact={impact}
        wording={(counts) => dealDeleteText(deleting!.name, counts)}
        onDelete={async () => {
          await remove.mutateAsync({ kind: 'deals', id: deleting!.id })
          toast.success('Deal deleted.')
        }}
      />
    </>
  )
}
