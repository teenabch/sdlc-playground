// The deal form (spec R1, R5.5, D4.5). Changing the stage shows its probability, and today's
// date for Won or Lost, straight away; either can be overtyped before saving, and what's
// shown is what's saved.

import { useRef, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Field, Select, TextInput } from '../../components/Field'
import { FormFrame } from '../../components/FormFrame'
import { useToday } from '../../lib/useToday'
import { isOpenStage, STAGE, STAGES, stageChangeDefaults } from '../deals'
import {
  saveDeal,
  useContacts,
  useOrganizations,
  useWrite,
  type Deal,
  type DealInput,
  type DealSaved,
  type StageKey,
} from '../queries'
import { showSaveError, useCloseIfListsFail } from './formSupport'
import { ContactPicker, contactOptions, OrganizationPicker, organizationOptions } from './pickers'

type Values = {
  name: string
  organization_id: number | null
  main_contact_id: number | null
  stage: StageKey
  value: string
  probability: string
  close_date: string
}
const FIELDS = ['name', 'organization_id', 'main_contact_id', 'stage', 'value', 'probability', 'close_date'] as const

export const MESSAGES = {
  name: 'Enter a name.',
  organization: 'Choose an organization.',
  value: 'Enter a value of zero or more, in whole dollars.',
  probability: 'Enter a probability from 0 to 100.',
  closeDate: 'Enter a close date.',
  futureClose: "A won or lost deal can't close in the future. Enter today or an earlier date.",
}

type Props = {
  deal?: Deal
  /** What an Add button already knows: the column's stage, the page's organization or contact. */
  initial?: Partial<DealInput>
  onSaved: (saved: DealSaved) => void
  onCancel: () => void
}

/** The values of the deal being edited. */
const editValues = (deal: Deal): Values => ({
  name: deal.name,
  organization_id: deal.organization_id,
  main_contact_id: deal.main_contact_id,
  stage: deal.stage,
  value: String(deal.value),
  probability: String(deal.probability),
  close_date: deal.close_date,
})

/** A new deal's values: what the Add button knows, and the stage's probability and close date. */
function addValues(initial: Partial<DealInput>, today: string): Values {
  const stage = initial.stage ?? 'new'
  const defaults = stageChangeDefaults({ stage: 'new', probability: 5, close_date: '' }, stage, today)
  return {
    name: initial.name ?? '',
    organization_id: initial.organization_id ?? null,
    main_contact_id: initial.main_contact_id ?? null,
    stage,
    value: '',
    probability: String(defaults.probability),
    close_date: initial.close_date ?? defaults.close_date,
  }
}

/** What the stage decides about the fields: Won and Lost fix the probability, and close by today. */
function stageFields(stage: StageKey, today: string) {
  if (isOpenStage(stage)) {
    return {
      probabilityHint: undefined,
      probabilityFixed: false,
      closeLabel: 'Expected close date',
      latestClose: undefined,
    }
  }
  return {
    probabilityHint: `Fixed at ${STAGE[stage].probability}% for ${STAGE[stage].label}.`,
    probabilityFixed: true,
    closeLabel: 'Close date',
    latestClose: today,
  }
}

export function DealForm({ deal, initial = {}, onSaved, onCancel }: Props) {
  const today = useToday()
  const organizations = useOrganizations()
  const contacts = useContacts()
  const save = useWrite(saveDeal)
  const [formError, setFormError] = useState<string | null>(null)
  useCloseIfListsFail(organizations.isError || contacts.isError, onCancel, 'organizations and contacts')

  const { register, control, handleSubmit, setError, setValue, getValues, formState } = useForm<Values>({
    defaultValues: deal ? editValues(deal) : addValues(initial, today),
  })
  const errors = formState.errors
  const stage = useWatch({ control, name: 'stage' })
  const organizationId = useWatch({ control, name: 'organization_id' })
  const fields = stageFields(stage, today)
  // On create an organization is required. On edit, only if the deal still has one.
  const organizationRequired = !deal || deal.organization_id !== null

  const organizationRows = organizations.data ?? []
  const organizationName = organizationRows.find((o) => o.id === organizationId)?.name ?? null

  // The close date before Won or Lost was picked here, so changing back to an open stage
  // before saving brings it back rather than keeping today's.
  const openCloseDate = useRef<string | null>(null)

  const changeStage = (next: StageKey) => {
    const current = {
      stage: getValues('stage'),
      probability: Number(getValues('probability')),
      close_date: getValues('close_date'),
    }
    if (isOpenStage(current.stage)) openCloseDate.current = current.close_date
    else if (isOpenStage(next) && openCloseDate.current !== null) current.close_date = openCloseDate.current
    const filled = stageChangeDefaults(current, next, today)
    setValue('stage', next)
    setValue('probability', String(filled.probability))
    setValue('close_date', filled.close_date, { shouldValidate: formState.isSubmitted })
  }

  const chooseContact = (contactId: number | null, theirOrganization?: number | null) => {
    setValue('main_contact_id', contactId)
    // Choosing a contact fills in a blank organization with theirs.
    const organization =
      theirOrganization !== undefined
        ? theirOrganization
        : (contacts.data?.find((c) => c.id === contactId)?.organization_id ?? null)
    if (getValues('organization_id') === null && organization !== null)
      setValue('organization_id', organization, { shouldValidate: formState.isSubmitted })
  }

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      const saved = await save.mutateAsync({
        id: deal?.id,
        values: {
          name: values.name.trim(),
          organization_id: values.organization_id,
          main_contact_id: values.main_contact_id,
          stage: values.stage,
          value: Number(values.value),
          probability: Number(values.probability),
          close_date: values.close_date,
        },
      })
      onSaved(saved)
    } catch (error) {
      setFormError(showSaveError(error, setError, FIELDS))
    }
  })

  return (
    <FormFrame onSubmit={submit} onCancel={onCancel} submitLabel="Save deal" error={formError}>
      <Field label="Name" required error={errors.name?.message}>
        {({ id, describedBy, invalid }) => (
          <TextInput
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            data-autofocus
            {...register('name', { validate: (v) => v.trim() !== '' || MESSAGES.name })}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Organization" required={organizationRequired} error={errors.organization_id?.message}>
          {({ id, describedBy, invalid }) => (
            <Controller
              control={control}
              name="organization_id"
              rules={{ validate: (v) => !organizationRequired || v !== null || MESSAGES.organization }}
              render={({ field }) => (
                <OrganizationPicker
                  id={id}
                  describedBy={describedBy}
                  invalid={invalid}
                  value={field.value}
                  onChange={field.onChange}
                  allowNone={!organizationRequired}
                  options={organizationOptions(organizationRows)}
                  disabled={organizations.isPending}
                />
              )}
            />
          )}
        </Field>
        <Field label="Main contact" error={errors.main_contact_id?.message}>
          {({ id, describedBy, invalid }) => (
            <Controller
              control={control}
              name="main_contact_id"
              render={({ field }) => (
                <ContactPicker
                  id={id}
                  describedBy={describedBy}
                  invalid={invalid}
                  value={field.value}
                  onChange={chooseContact}
                  allowNone
                  organizationId={organizationId}
                  options={contactOptions(contacts.data ?? [], organizationId, organizationName)}
                  disabled={contacts.isPending}
                />
              )}
            />
          )}
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Stage" required error={errors.stage?.message}>
          {({ id, describedBy, invalid }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={stage}
              onChange={(e) => changeStage(e.target.value as StageKey)}
            >
              {STAGES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Value in dollars" required error={errors.value?.message}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              className="nums"
              {...register('value', {
                validate: (v) => /^\d+$/.test(v.trim().replaceAll(',', '')) || MESSAGES.value,
                setValueAs: (v: string) => v.replaceAll(',', '').trim(),
              })}
            />
          )}
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Probability of close (%)" error={errors.probability?.message} hint={fields.probabilityHint}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              className="nums"
              readOnly={fields.probabilityFixed}
              {...register('probability', {
                validate: (v) => (/^\d+$/.test(v.trim()) && Number(v) <= 100) || MESSAGES.probability,
              })}
            />
          )}
        </Field>
        <Field label={fields.closeLabel} required error={errors.close_date?.message}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id}
              type="date"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              className="nums"
              max={fields.latestClose}
              {...register('close_date', {
                validate: (v) => {
                  if (!v) return MESSAGES.closeDate
                  if (!isOpenStage(getValues('stage')) && v > today) return MESSAGES.futureClose
                  return true
                },
              })}
            />
          )}
        </Field>
      </div>
    </FormFrame>
  )
}
