import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Dialog } from './Dialog'
import { FormFrame } from './FormFrame'
import { RecordPicker, type AddProps, type PickerOption } from './RecordPicker'
import { TextInput } from './Field'

const OPTIONS: PickerOption[] = [
  { id: 1, label: 'Northwind Ltd' },
  { id: 2, label: 'Southwind Partners' },
  { id: 3, label: 'Globex' },
]

function AddOrganization({ name, onSaved, onCancel }: AddProps) {
  const [value, setValue] = useState(name)
  return (
    <FormFrame
      submitLabel="Save organization"
      onCancel={onCancel}
      onSubmit={async () => onSaved({ id: 99, label: value })}
    >
      <TextInput aria-label="Organization name" value={value} onChange={(e) => setValue(e.target.value)} />
    </FormFrame>
  )
}

/** The picker in a deal form, in a dialog, as the app uses it. */
function Harness({ outerSubmit, allowNone = true }: { outerSubmit: () => void; allowNone?: boolean }) {
  const [open, setOpen] = useState(true)
  const [value, setValue] = useState<number | null>(null)
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Add deal">
      <FormFrame submitLabel="Save deal" onCancel={() => setOpen(false)} onSubmit={async () => outerSubmit()}>
        <RecordPicker
          value={value}
          options={OPTIONS}
          onChange={(id) => setValue(id)}
          allowNone={allowNone}
          noun="organization"
          renderAdd={(props) => <AddOrganization {...props} />}
        />
        <output aria-label="chosen">{String(value)}</output>
      </FormFrame>
    </Dialog>
  )
}

function setup(props: { allowNone?: boolean } = {}) {
  const outerSubmit = vi.fn()
  render(<Harness outerSubmit={outerSubmit} {...props} />)
  return { outerSubmit, user: userEvent.setup() }
}

const chosen = () => screen.getByLabelText('chosen').textContent
const options = () => screen.getAllByRole('option').map((o) => o.textContent)

describe('RecordPicker', () => {
  it('shows None for a blank link, and searches ignoring case, anywhere in the name', async () => {
    const { user } = setup()
    expect(screen.getByRole('combobox')).toHaveTextContent('None')
    await user.click(screen.getByRole('combobox'))
    expect(options()).toEqual(['None', 'Northwind Ltd', 'Southwind Partners', 'Globex'])
    await user.type(screen.getByPlaceholderText('Search organizations'), 'WIND')
    expect(options()).toEqual(['Northwind Ltd', 'Southwind Partners'])
    await user.click(screen.getByRole('option', { name: 'Southwind Partners' }))
    expect(chosen()).toBe('2')
    expect(screen.getByRole('combobox')).toHaveTextContent('Southwind Partners')
  })

  it('can be set back to None', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('combobox'))
    await user.click(screen.getByRole('option', { name: 'Globex' }))
    await user.click(screen.getByRole('combobox'))
    await user.click(screen.getByRole('option', { name: 'None' }))
    expect(chosen()).toBe('null')
  })

  it('offers no None when the link is required', async () => {
    const { user } = setup({ allowNone: false })
    await user.click(screen.getByRole('combobox'))
    expect(options()).not.toContain('None')
  })

  it('offers to add the record when nothing matches, and selects the new one', async () => {
    const { user, outerSubmit } = setup()
    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByPlaceholderText('Search organizations'), 'Initech')
    expect(screen.getByText('No organization matches.')).toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'Add organization “Initech”' }))

    const inner = screen.getByRole('dialog', { name: 'Add organization' })
    expect(within(inner).getByLabelText('Organization name')).toHaveValue('Initech')
    await user.click(within(inner).getByRole('button', { name: 'Save organization' }))

    expect(screen.queryByRole('dialog', { name: 'Add organization' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Add deal' })).toBeInTheDocument()
    expect(chosen()).toBe('99')
    expect(screen.getByRole('combobox')).toHaveTextContent('Initech')
    // Saving the inner form doesn't submit the deal form underneath (plan risk 12).
    expect(outerSubmit).not.toHaveBeenCalled()
  })

  it('pressing Enter in the inner form does not submit the outer one', async () => {
    const { user, outerSubmit } = setup()
    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByPlaceholderText('Search organizations'), 'Initech')
    await user.click(screen.getByRole('option', { name: /Add organization/ }))
    await user.type(screen.getByLabelText('Organization name'), ' Corp{Enter}')
    expect(chosen()).toBe('99')
    expect(outerSubmit).not.toHaveBeenCalled()
  })

  it('Escape closes one layer at a time', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByPlaceholderText('Search organizations'), 'Initech')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Add deal' })).toBeInTheDocument()

    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByPlaceholderText('Search organizations'), 'Initech')
    await user.click(screen.getByRole('option', { name: /Add organization/ }))
    expect(screen.getByRole('dialog', { name: 'Add organization' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Add organization' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Add deal' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Add deal' })).not.toBeInTheDocument()
  })
})
