import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Dialog } from './Dialog'

const noop = () => {}

describe('Dialog', () => {
  it('focuses the field marked data-autofocus when it opens', async () => {
    render(
      <Dialog open onOpenChange={noop} title="Add contact">
        <label>
          Email <input />
        </label>
        <label>
          Name <input data-autofocus />
        </label>
      </Dialog>,
    )
    await screen.findByRole('dialog', { name: 'Add contact' })
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus()
  })

  it("focuses the dialog's first button when no field is marked", async () => {
    render(
      <Dialog open onOpenChange={noop} title="Delete deal">
        <label>
          Reason <input />
        </label>
      </Dialog>,
    )
    await screen.findByRole('dialog', { name: 'Delete deal' })
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
  })
})
