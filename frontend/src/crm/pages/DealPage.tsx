// A deal's page (spec R3.3, R3.4, D4.3): its details with expected revenue and any Late chip,
// links to its organization and main contact, and its timeline with Log activity.

import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '../../components/Button'
import { ConfirmDelete } from '../../components/ConfirmDelete'
import { Dialog } from '../../components/Dialog'
import { PageHeader } from '../../components/PageHeader'
import { QueryState } from '../../components/QueryState'
import { date, money } from '../../lib/format'
import { LateChip, StageChip } from '../chips'
import { isOpenStage } from '../deals'
import { dealDeleteText } from '../deleteText'
import { DealForm } from '../forms/DealForm'
import { useDeal, useDeleteImpact, useDeleteRecord, type Deal, type DealImpact } from '../queries'
import { Timeline } from '../Timeline'
import { dealSavedMessage } from './DealsPage'
import { DetailList, isMissing, linkClass, Panel, RecordBody, RecordMissing, useRecordId } from './recordParts'

export function DealPage() {
  const id = useRecordId()
  if (id === null) return <RecordMissing noun="deal" />
  return <DealView key={id} id={id} />
}

function DealView({ id }: { id: number }) {
  const deal = useDeal(id)
  if (isMissing(deal.error)) return <RecordMissing noun="deal" />
  return <QueryState query={deal}>{(data) => <DealDetail deal={data} />}</QueryState>
}

function DealDetail({ deal }: { deal: Deal }) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const impact = useDeleteImpact<DealImpact>('deals', deleting ? deal.id : null)
  const remove = useDeleteRecord()
  const open = isOpenStage(deal.stage)

  return (
    <>
      <PageHeader
        title={deal.name}
        giveWay
        actions={
          <>
            <Button variant="quiet" icon={<Pencil />} onClick={() => setEditing(true)}>
              Edit deal
            </Button>
            <Button variant="quiet" icon={<Trash2 />} onClick={() => setDeleting(true)}>
              Delete deal
            </Button>
          </>
        }
      >
        <StageChip stage={deal.stage} />
        {deal.is_late && <LateChip />}
      </PageHeader>

      <RecordBody
        side={
          <Panel title="Details">
            <DetailList
              items={[
                { label: 'Value', value: <span className="nums">{money(deal.value)}</span> },
                { label: 'Probability', value: <span className="nums">{deal.probability}%</span> },
                {
                  label: 'Expected revenue',
                  // Expected revenue counts open deals only.
                  value: open ? (
                    <span className="nums">{money(deal.expected_revenue)}</span>
                  ) : (
                    <span className="text-ink-muted">Closed, so not counted</span>
                  ),
                },
                {
                  label: open ? 'Expected close date' : 'Closed on',
                  value: (
                    <span className="inline-flex items-center gap-2">
                      <span className={`nums ${deal.is_late ? 'font-semibold text-alert-text' : ''}`}>
                        {date(deal.close_date)}
                      </span>
                      {deal.is_late && <LateChip />}
                    </span>
                  ),
                },
                {
                  label: 'Organization',
                  value:
                    deal.organization_id !== null ? (
                      <Link to={`/organizations/${deal.organization_id}`} className={linkClass}>
                        {deal.organization_name}
                      </Link>
                    ) : null,
                },
                {
                  label: 'Main contact',
                  value:
                    deal.main_contact_id !== null ? (
                      <Link to={`/contacts/${deal.main_contact_id}`} className={linkClass}>
                        {deal.main_contact_name}
                      </Link>
                    ) : null,
                },
              ]}
            />
          </Panel>
        }
        timeline={<Timeline kind="deals" id={deal.id} logOn={{ deal_id: deal.id }} />}
      />

      <Dialog open={editing} onOpenChange={setEditing} title="Edit deal" width={600}>
        {editing && (
          <DealForm
            deal={deal}
            onCancel={() => setEditing(false)}
            onSaved={(saved) => {
              setEditing(false)
              toast.success(dealSavedMessage(saved))
            }}
          />
        )}
      </Dialog>
      <ConfirmDelete
        open={deleting}
        onOpenChange={setDeleting}
        name={deal.name}
        impact={impact}
        wording={(counts) => dealDeleteText(deal.name, counts)}
        onDelete={async () => {
          await remove.mutateAsync({ kind: 'deals', id: deal.id })
          toast.success('Deal deleted.')
          navigate('/deals')
        }}
      />
    </>
  )
}
