// Log activity, and edit an activity (spec R1, R4.1, R4.2). There's no contact-or-deal picker:
// an activity is logged on the record whose page it's on, and that can't change (R1.1).

import { format } from 'date-fns'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Field, TextArea, TextInput } from '../../components/Field'
import { FormFrame } from '../../components/FormFrame'
import { parseISO } from '../../lib/format'
import { saveActivity, useWrite, type Activity, type ActivityType } from '../queries'
import { showSaveError } from './formSupport'

type Values = {
  type: ActivityType
  description: string
  occurred_at: string
  follow_up_date: string
}
const FIELDS = ['type', 'description', 'occurred_at', 'follow_up_date'] as const

export const ACTIVITY_TYPES: { key: ActivityType; label: string }[] = [
  { key: 'note', label: 'Note' },
  { key: 'call', label: 'Call' },
  { key: 'email', label: 'Email' },
]

export const ACTIVITY_MESSAGES = {
  description: 'Enter a description.',
  when: 'Enter when it happened.',
}

/** A time from the API (UTC with a Z) as the value of a datetime-local input, in local time. */
const toLocalInput = (value: string | Date) =>
  format(typeof value === 'string' ? parseISO(value) : value, "yyyy-MM-dd'T'HH:mm")

/** A new activity's values, at the time shown. */
const blankValues = (now: string): Values => ({ type: 'note', description: '', occurred_at: now, follow_up_date: '' })

/** An activity's values as the form shows them. */
const activityValues = (activity: EditedActivity): Values => ({
  type: activity.type,
  description: activity.description,
  occurred_at: toLocalInput(activity.occurred_at),
  follow_up_date: activity.follow_up_date ?? '',
})

type EditedActivity = Pick<Activity, 'id' | 'type' | 'description' | 'occurred_at' | 'follow_up_date'>

type Props =
  | {
      activity: EditedActivity
      on?: undefined
      onSaved: (saved: Activity) => void
      onCancel: () => void
    }
  | {
      activity?: undefined
      on: { contact_id: number } | { deal_id: number }
      onSaved: (saved: Activity) => void
      onCancel?: undefined
    }

export function ActivityForm({ activity, on, onSaved, onCancel }: Props) {
  const save = useWrite(saveActivity)
  const [formError, setFormError] = useState<string | null>(null)
  // The time shown when the form opens. Left as it is, the activity is logged at the moment
  // it's saved instead, since the page may have been open a while.
  const [shownNow, setShownNow] = useState(() => toLocalInput(new Date()))
  const [startValues] = useState<Values>(() => (activity ? activityValues(activity) : blankValues(shownNow)))
  const { register, handleSubmit, setError, reset, formState } = useForm<Values>({ defaultValues: startValues })
  const errors = formState.errors

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    // The time box shows only minutes. If it's left as shown, a new activity is logged at the
    // moment it's saved (null), and an edit leaves the time out (undefined), so the stored
    // time is kept exactly.
    const unchanged = values.occurred_at === (activity ? startValues.occurred_at : shownNow)
    const occurredAt = unchanged ? (activity ? undefined : null) : new Date(values.occurred_at).toISOString()
    try {
      const saved = await save.mutateAsync({
        id: activity?.id,
        values: {
          type: values.type,
          description: values.description.trim(),
          occurred_at: occurredAt,
          follow_up_date: values.follow_up_date || null,
          ...on,
        },
      })
      if (!activity) {
        const now = toLocalInput(new Date())
        setShownNow(now)
        reset(blankValues(now))
      }
      onSaved(saved)
    } catch (error) {
      setFormError(showSaveError(error, setError, FIELDS))
    }
  })

  return (
    <FormFrame
      onSubmit={submit}
      onCancel={onCancel}
      submitLabel={activity ? 'Save activity' : 'Log activity'}
      error={formError}
    >
      <Field label="Description" required error={errors.description?.message}>
        {({ id, describedBy, invalid }) => (
          <TextArea
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            data-autofocus={activity ? true : undefined}
            rows={activity ? 3 : 2}
            className={activity ? '' : 'min-h-0!'}
            {...register('description', {
              validate: (v) => v.trim() !== '' || ACTIVITY_MESSAGES.description,
            })}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-start gap-4">
        <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
          <legend className="mb-1.5 p-0 text-label font-semibold">Type</legend>
          <div className="inline-flex w-fit gap-0.5 rounded-control bg-bg p-[3px]">
            {ACTIVITY_TYPES.map((t) => (
              <label key={t.key} className="relative">
                <input
                  type="radio"
                  value={t.key}
                  className="peer absolute inset-0 m-0 cursor-pointer opacity-0"
                  {...register('type')}
                />
                <span className="block rounded-[6px] px-3 py-[5px] text-label font-medium text-ink-muted peer-checked:bg-selected-bg peer-checked:text-selected-text peer-focus-visible:outline-2 peer-focus-visible:outline-info">
                  {t.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="min-w-[200px] flex-1">
          <Field label="When" required error={errors.occurred_at?.message}>
            {({ id, describedBy, invalid }) => (
              <TextInput
                id={id}
                type="datetime-local"
                className="nums"
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...register('occurred_at', {
                  validate: (v) => v !== '' || ACTIVITY_MESSAGES.when,
                })}
              />
            )}
          </Field>
        </div>
        <div className="min-w-[160px] flex-1">
          <Field label="Follow-up date" error={errors.follow_up_date?.message}>
            {({ id, describedBy, invalid }) => (
              <TextInput
                id={id}
                type="date"
                className="nums"
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...register('follow_up_date')}
              />
            )}
          </Field>
        </div>
      </div>
    </FormFrame>
  )
}
