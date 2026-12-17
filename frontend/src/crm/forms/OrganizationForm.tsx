import { useForm } from 'react-hook-form'
import { useState } from 'react'
import { Field, TextArea, TextInput } from '../../components/Field'
import { FormFrame } from '../../components/FormFrame'
import { saveOrganization, useMeta, useWrite, type Organization } from '../queries'
import { blankToNull, showSaveError, websiteProblem } from './formSupport'

type Values = { name: string; website: string; industry: string; notes: string }
const FIELDS = ['name', 'website', 'industry', 'notes'] as const

type Props = {
  organization?: Organization
  initialName?: string
  onSaved: (saved: Organization) => void
  onCancel: () => void
}

export function OrganizationForm({ organization, initialName = '', onSaved, onCancel }: Props) {
  const meta = useMeta()
  const save = useWrite(saveOrganization)
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, setError, formState } = useForm<Values>({
    defaultValues: {
      name: organization?.name ?? initialName,
      website: organization?.website ?? '',
      industry: organization?.industry ?? '',
      notes: organization?.notes ?? '',
    },
  })
  const errors = formState.errors

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      const saved = await save.mutateAsync({
        id: organization?.id,
        values: {
          name: values.name.trim(),
          website: blankToNull(values.website),
          industry: blankToNull(values.industry),
          notes: blankToNull(values.notes),
        },
      })
      onSaved(saved)
    } catch (error) {
      setFormError(showSaveError(error, setError, FIELDS))
    }
  })

  return (
    <FormFrame onSubmit={submit} onCancel={onCancel} submitLabel="Save organization" error={formError}>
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
      <Field label="Website" error={errors.website?.message}>
        {({ id, describedBy, invalid }) => (
          <TextInput
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            placeholder="www.example.com"
            {...register('website', { validate: (v) => websiteProblem(v) ?? true })}
          />
        )}
      </Field>
      <Field label="Industry" error={errors.industry?.message}>
        {({ id, describedBy, invalid }) => (
          <>
            <TextInput
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              list={`${id}-industries`}
              {...register('industry')}
            />
            <datalist id={`${id}-industries`}>
              {meta.data?.industries.map((industry) => (
                <option key={industry} value={industry} />
              ))}
            </datalist>
          </>
        )}
      </Field>
      <Field label="Notes" error={errors.notes?.message}>
        {({ id, describedBy }) => <TextArea id={id} aria-describedby={describedBy} {...register('notes')} />}
      </Field>
    </FormFrame>
  )
}
