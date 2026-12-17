// A contact's page (spec R3.2, R3.4, D4.3): their details, status and organization, the deals
// where they're the main contact, and a timeline of their activities and everything on those
// deals, with Log activity.

import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '../../components/Button'
import { ConfirmDelete } from '../../components/ConfirmDelete'
import { Dialog } from '../../components/Dialog'
import { PageHeader } from '../../components/PageHeader'
import { QueryState } from '../../components/QueryState'
import { StatusChip } from '../chips'
import { contactDeleteText } from '../deleteText'
import { ContactForm } from '../forms/ContactForm'
import { DealForm } from '../forms/DealForm'
import { useContact, useDeleteImpact, useDeleteRecord, type ContactDetail, type ContactImpact } from '../queries'
import { Timeline } from '../Timeline'
import { dealSavedMessage } from './DealsPage'
import {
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

export function ContactPage() {
  const id = useRecordId()
  if (id === null) return <RecordMissing noun="contact" />
  return <ContactView key={id} id={id} />
}

function ContactView({ id }: { id: number }) {
  const contact = useContact(id)
  if (isMissing(contact.error)) return <RecordMissing noun="contact" />
  return <QueryState query={contact}>{(data) => <ContactDetailView contact={data} />}</QueryState>
}

function ContactDetailView({ contact }: { contact: ContactDetail }) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [addingDeal, setAddingDeal] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const impact = useDeleteImpact<ContactImpact>('contacts', deleting ? contact.id : null)
  const remove = useDeleteRecord()

  return (
    <>
      <PageHeader
        title={contact.name}
        giveWay
        actions={
          <>
            <Button variant="quiet" icon={<Pencil />} onClick={() => setEditing(true)}>
              Edit contact
            </Button>
            <Button variant="quiet" icon={<Trash2 />} onClick={() => setDeleting(true)}>
              Delete contact
            </Button>
          </>
        }
      >
        <StatusChip status={contact.status} />
      </PageHeader>

      <RecordBody
        side={
          <>
            <Panel title="Details">
              <DetailList
                items={[
                  {
                    label: 'Organization',
                    value:
                      contact.organization_id !== null ? (
                        <Link to={`/organizations/${contact.organization_id}`} className={linkClass}>
                          {contact.organization_name}
                        </Link>
                      ) : null,
                  },
                  { label: 'Job title', value: contact.job_title },
                  {
                    label: 'Email',
                    value: contact.email ? (
                      <a href={`mailto:${contact.email}`} className={linkClass}>
                        {contact.email}
                      </a>
                    ) : null,
                  },
                  { label: 'Phone', value: contact.phone ? <span className="nums">{contact.phone}</span> : null },
                ]}
              />
            </Panel>
            <Panel
              title="Deals"
              count={contact.deals.length}
              action={
                <Button variant="quiet" icon={<Plus />} onClick={() => setAddingDeal(true)}>
                  Add deal
                </Button>
              }
            >
              <LinkedList
                items={contact.deals}
                empty={`${contact.name} isn't the main contact on any deal yet.`}
                render={(deal) => <DealRow key={deal.id} deal={deal} />}
              />
            </Panel>
          </>
        }
        timeline={<Timeline kind="contacts" id={contact.id} logOn={{ contact_id: contact.id }} />}
      />

      <Dialog open={editing} onOpenChange={setEditing} title="Edit contact">
        {editing && (
          <ContactForm
            contact={contact}
            onCancel={() => setEditing(false)}
            onSaved={() => {
              setEditing(false)
              toast.success('Contact saved.')
            }}
          />
        )}
      </Dialog>
      <Dialog open={addingDeal} onOpenChange={setAddingDeal} title="Add deal" width={600}>
        {addingDeal && (
          <DealForm
            initial={{ main_contact_id: contact.id, organization_id: contact.organization_id }}
            onCancel={() => setAddingDeal(false)}
            onSaved={(saved) => {
              setAddingDeal(false)
              toast.success(dealSavedMessage(saved))
            }}
          />
        )}
      </Dialog>
      <ConfirmDelete
        open={deleting}
        onOpenChange={setDeleting}
        name={contact.name}
        impact={impact}
        wording={(counts) => contactDeleteText(contact.name, counts)}
        onDelete={async () => {
          await remove.mutateAsync({ kind: 'contacts', id: contact.id })
          toast.success('Contact deleted.')
          navigate('/contacts')
        }}
      />
    </>
  )
}
