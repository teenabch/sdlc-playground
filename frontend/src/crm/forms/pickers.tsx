// The organization and contact pickers, built on RecordPicker, each able to add a missing record.

import { RecordPicker, type PickerOption } from '../../components/RecordPicker'
import type { Contact, OrganizationRow } from '../queries'
import { ContactForm } from './ContactForm'
import { OrganizationForm } from './OrganizationForm'

export function organizationOptions(rows: OrganizationRow[]): PickerOption[] {
  return rows.map((o) => ({ id: o.id, label: o.name, hint: o.industry }))
}

/** Contacts, with the chosen organization's listed first (spec, calls made). */
export function contactOptions(
  rows: Contact[],
  organizationId: number | null,
  organizationName: string | null,
): PickerOption[] {
  const byName = [...rows].sort((a, b) => a.name.localeCompare(b.name))
  if (organizationId === null) return byName.map((c) => ({ id: c.id, label: c.name, hint: c.organization_name }))
  const theirs = byName.filter((c) => c.organization_id === organizationId)
  const others = byName.filter((c) => c.organization_id !== organizationId)
  return [
    ...theirs.map((c) => ({
      id: c.id,
      label: c.name,
      hint: c.job_title,
      group: `At ${organizationName ?? 'this organization'}`,
    })),
    ...others.map((c) => ({ id: c.id, label: c.name, hint: c.organization_name, group: 'Other contacts' })),
  ]
}

type PickerProps = {
  id?: string
  value: number | null
  onChange: (id: number | null) => void
  allowNone?: boolean
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
}

export function OrganizationPicker({ options, ...props }: PickerProps & { options: PickerOption[] }) {
  return (
    <RecordPicker
      {...props}
      options={options}
      noun="organization"
      renderAdd={({ name, onSaved, onCancel }) => (
        <OrganizationForm
          initialName={name}
          onCancel={onCancel}
          onSaved={(o) => onSaved({ id: o.id, label: o.name, hint: o.industry })}
        />
      )}
    />
  )
}

export function ContactPicker({
  options,
  organizationId,
  onChange,
  ...props
}: Omit<PickerProps, 'onChange'> & {
  options: PickerOption[]
  organizationId: number | null
  onChange: (id: number | null, organizationId?: number | null) => void
}) {
  return (
    <RecordPicker
      {...props}
      options={options}
      noun="contact"
      onChange={(id) => onChange(id)}
      renderAdd={({ name, onSaved, onCancel }) => (
        <ContactForm
          initial={{ name, organization_id: organizationId }}
          onCancel={onCancel}
          onSaved={(c) => {
            onSaved({ id: c.id, label: c.name, hint: c.organization_name })
            onChange(c.id, c.organization_id)
          }}
        />
      )}
    />
  )
}
