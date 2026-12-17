import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { organizationDeleteText } from '../crm/deleteText'
import type { OrganizationImpact } from '../crm/queries'
import { ConfirmDelete } from './ConfirmDelete'

function setup(impact: { data: OrganizationImpact | undefined; isError: boolean }, onDelete = vi.fn(async () => {})) {
  const onOpenChange = vi.fn()
  render(
    <ConfirmDelete
      open
      onOpenChange={onOpenChange}
      name="Northwind Ltd"
      impact={impact}
      wording={(i) => organizationDeleteText('Northwind Ltd', i)}
      onDelete={onDelete}
    />,
  )
  return { onDelete, onOpenChange, user: userEvent.setup() }
}

describe('ConfirmDelete', () => {
  it('shows the counts and deletes', async () => {
    const { user, onDelete, onOpenChange } = setup({ data: { contacts: 4, deals: 3 }, isError: false })
    expect(screen.getByRole('dialog', { name: 'Delete Northwind Ltd?' })).toBeInTheDocument()
    expect(screen.getByText('Its 4 contacts and 3 deals will stay, with no organization.')).toBeInTheDocument()
    expect(screen.getByText("This can't be undone.")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete Northwind Ltd' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('offers no Delete button until the counts arrive', () => {
    setup({ data: undefined, isError: false })
    expect(screen.getByText('Checking what this would change...')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument()
  })

  it('says so and offers no Delete button if the counts fail', () => {
    setup({ data: undefined, isError: true })
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't check what deleting this would change")
    expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument()
  })

  it('deletes once, however quickly Delete is pressed twice', async () => {
    let finish = () => {}
    const onDelete = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    const { user } = setup({ data: { contacts: 0, deals: 0 }, isError: false }, onDelete)
    const button = screen.getByRole('button', { name: 'Delete Northwind Ltd' })
    await user.dblClick(button)
    button.click()
    finish()
    expect(onDelete).toHaveBeenCalledTimes(1)
  })

  it('stays open with a message if the delete fails', async () => {
    const { user, onOpenChange } = setup(
      { data: { contacts: 0, deals: 0 }, isError: false },
      vi.fn(async () => Promise.reject(new Error('down'))),
    )
    await user.click(screen.getByRole('button', { name: 'Delete Northwind Ltd' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't delete this.")
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })
})
