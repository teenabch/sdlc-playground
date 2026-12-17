import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Field, Select, TextInput } from '../../components/Field'
import { FormFrame } from '../../components/FormFrame'
import { statusLabel } from '../chips'
import { saveContact, useOrganizations, useWrite, type Contact, type ContactInput, type Status } from '../queries'
import { blankToNull, showSaveError, useCloseIfListsFail } from './formSupport'
import { OrganizationPicker, organizationOptions } from './pickers'

type Values = {
  name: string
  email: string
  phone: string
  job_title: string
  status: Status
  organization_id: number | null
}
const FIELDS = ['name', 'email', 'phone', 'job_title', 'status', 'organization_id'] as const
const STATUSES: Status[] = ['lead', 'qualified', 'customer']

type Props = {
  contact?: Contact
  /** What an Add button already knows, such as the organization on its page. */
  initial?: Partial<ContactInput>
  onSaved: (saved: Contact) => void
  onCancel: () => void
}

/** The form's starting values: the contact being edited, or what the Add button knows. */
function startValues(contact: Contact | undefined, initial: Partial<ContactInput>): Values {
  return {
    name: contact?.name ?? initial.name ?? '',
    email: contact?.email ?? '',
    phone: contact?.phone ?? '',
    job_title: contact?.job_title ?? '',
    status: contact?.status ?? initial.status ?? 'lead',
    organization_id: contact ? contact.organization_id : (initial.organization_id ?? null),
  }
}

export function ContactForm({ contact, initial = {}, onSaved, onCancel }: Props) {
  const organizations = useOrganizations()
  const save = useWrite(saveContact)
  const [formError, setFormError] = useState<string | null>(null)
  useCloseIfListsFail(organizations.isError, onCancel, 'organizations')

  const { register, control, handleSubmit, setError, formState } = useForm<Values>({
    defaultValues: startValues(contact, initial),
  })
  const errors = formState.errors

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      const saved = await save.mutateAsync({
        id: contact?.id,
        values: {
          name: values.name.trim(),
          email: blankToNull(values.email),
          phone: blankToNull(values.phone),
          job_title: blankToNull(values.job_title),
          status: values.status,
          organization_id: values.organization_id,
        },
      })
      onSaved(saved)
    } catch (error) {
      setFormError(showSaveError(error, setError, FIELDS))
    }
  })

  return (
    <FormFrame onSubmit={submit} onCancel={onCancel} submitLabel="Save contact" error={formError}>
      <Field label="Name" required error={errors.name?.message}>
        {({ id, describedBy, invalid }) => (
          <TextInput
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            data-autofocus
            {...register('name', { validate: (v) => v.trim() !== '' || 'Enter a name.' })}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Email" error={errors.email?.message}>
          {({ id, describedBy }) => (
            <TextInput id={id} type="email" aria-describedby={describedBy} {...register('email')} />
          )}
        </Field>
        <Field label="Phone" error={errors.phone?.message}>
          {({ id, describedBy }) => (
            <TextInput id={id} type="tel" aria-describedby={describedBy} {...register('phone')} />
          )}
        </Field>
      </div>
      <Field label="Job title" error={errors.job_title?.message}>
        {({ id, describedBy }) => <TextInput id={id} aria-describedby={describedBy} {...register('job_title')} />}
      </Field>
      <div className="grid grid-cols-[2fr_1fr] gap-4">
        <Field label="Organization" error={errors.organization_id?.message}>
          {({ id, describedBy, invalid }) => (
            <Controller
              control={control}
              name="organization_id"
              render={({ field }) => (
                <OrganizationPicker
                  id={id}
                  describedBy={describedBy}
                  invalid={invalid}
                  value={field.value}
                  onChange={field.onChange}
                  allowNone
                  options={organizationOptions(organizations.data ?? [])}
                  disabled={organizations.isPending}
                />
              )}
            />
          )}
        </Field>
        <Field label="Status" required error={errors.status?.message}>
          {({ id, describedBy, invalid }) => (
            <Select id={id} aria-describedby={describedBy} aria-invalid={invalid} {...register('status')}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </FormFrame>
  )
}
