// An organization's page (spec R3.1, R3.4, D4.3): its details and notes, its contacts and its
// deals, with Add contact and Add deal, and one timeline of everything on them, each entry
// once and naming where it came from.

import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '../../components/Button'
import { ConfirmDelete } from '../../components/ConfirmDelete'
import { Dialog } from '../../components/Dialog'
import { PageHeader } from '../../components/PageHeader'
import { QueryState } from '../../components/QueryState'
import { organizationDeleteText } from '../deleteText'
import { ContactForm } from '../forms/ContactForm'
import { DealForm } from '../forms/DealForm'
import { OrganizationForm } from '../forms/OrganizationForm'
import {
  useDeleteImpact,
  useDeleteRecord,
  useOrganization,
  type OrganizationDetail,
  type OrganizationImpact,
} from '../queries'
import { Timeline } from '../Timeline'
import { dealSavedMessage } from './DealsPage'
import {
  ContactRow,
  DealRow,
  DetailList,
  isMissing,
  LinkedList,
  linkClass,
  Panel,
  RecordBody,
  RecordMissing,
  useRecordId,
} from './recordParts'

export function OrganizationPage() {
  const id = useRecordId()
  if (id === null) return <RecordMissing noun="organization" />
  return <OrganizationView key={id} id={id} />
}

function OrganizationView({ id }: { id: number }) {
  const organization = useOrganization(id)
  if (isMissing(organization.error)) return <RecordMissing noun="organization" />
  return <QueryState query={organization}>{(data) => <OrganizationDetailView organization={data} />}</QueryState>
}

type Adding = 'contact' | 'deal' | null

function OrganizationDetailView({ organization }: { organization: OrganizationDetail }) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState<Adding>(null)
  const [deleting, setDeleting] = useState(false)
  const impact = useDeleteImpact<OrganizationImpact>('organizations', deleting ? organization.id : null)
  const remove = useDeleteRecord()

  return (
    <>
      <PageHeader
        title={organization.name}
        giveWay
        actions={
          <>
            <Button variant="quiet" icon={<Pencil />} onClick={() => setEditing(true)}>
              Edit organization
            </Button>
            <Button variant="quiet" icon={<Trash2 />} onClick={() => setDeleting(true)}>
              Delete organization
            </Button>
          </>
        }
      >
        {organization.industry && <span className="text-ink-muted">{organization.industry}</span>}
      </PageHeader>

      <RecordBody
        side={
          <>
            <Panel title="Details">
              <DetailList
                items={[
                  {
                    label: 'Website',
                    // Only http and https addresses can be saved (R12), so this can't run a script.
                    value: organization.website ? (
                      <a href={organization.website} target="_blank" rel="noopener noreferrer" className={linkClass}>
                        {organization.website.replace(/^https?:\/\//, '')}
                      </a>
                    ) : null,
                  },
                  { label: 'Industry', value: organization.industry },
                  {
                    label: 'Notes',
                    value: organization.notes ? (
                      <span className="whitespace-pre-line">{organization.notes}</span>
                    ) : null,
                  },
                ]}
              />
            </Panel>
            <Panel
              title="Contacts"
              count={organization.contacts.length}
              action={
                <Button variant="quiet" icon={<Plus />} onClick={() => setAdding('contact')}>
                  Add contact
                </Button>
              }
            >
              <LinkedList
                items={organization.contacts}
                empty="No contacts here yet."
                render={(contact) => <ContactRow key={contact.id} contact={contact} />}
              />
            </Panel>
            <Panel
              title="Deals"
              count={organization.deals.length}
              action={
                <Button variant="quiet" icon={<Plus />} onClick={() => setAdding('deal')}>
                  Add deal
                </Button>
              }
            >
              <LinkedList
                items={organization.deals}
                empty="No deals here yet."
                render={(deal) => <DealRow key={deal.id} deal={deal} />}
              />
            </Panel>
          </>
        }
        timeline={<Timeline kind="organizations" id={organization.id} />}
      />

      <Dialog open={editing} onOpenChange={setEditing} title="Edit organization">
        {editing && (
          <OrganizationForm
            organization={organization}
            onCancel={() => setEditing(false)}
            onSaved={() => {
              setEditing(false)
              toast.success('Organization saved.')
            }}
          />
        )}
      </Dialog>
      <Dialog open={adding === 'contact'} onOpenChange={(open) => !open && setAdding(null)} title="Add contact">
        {adding === 'contact' && (
          <ContactForm
            initial={{ organization_id: organization.id }}
            onCancel={() => setAdding(null)}
            onSaved={() => {
              setAdding(null)
              toast.success('Contact saved.')
            }}
          />
        )}
      </Dialog>
      <Dialog open={adding === 'deal'} onOpenChange={(open) => !open && setAdding(null)} title="Add deal" width={600}>
        {adding === 'deal' && (
          <DealForm
            initial={{ organization_id: organization.id }}
            onCancel={() => setAdding(null)}
            onSaved={(saved) => {
              setAdding(null)
              toast.success(dealSavedMessage(saved))
            }}
          />
        )}
      </Dialog>
      <ConfirmDelete
        open={deleting}
        onOpenChange={setDeleting}
        name={organization.name}
        impact={impact}
        wording={(counts) => organizationDeleteText(organization.name, counts)}
        onDelete={async () => {
          await remove.mutateAsync({ kind: 'organizations', id: organization.id })
          toast.success('Organization deleted.')
          navigate('/organizations')
        }}
      />
    </>
  )
}
