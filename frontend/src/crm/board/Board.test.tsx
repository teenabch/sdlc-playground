import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { STAGES, type Board as BoardData, type Card } from '../deals'
import type { StageKey } from '../queries'
import { Board } from './Board'

const card = (id: number, stage: StageKey, extra: Partial<Card> = {}): Card => ({
  id,
  name: `Deal ${id}`,
  stage,
  value: 1000 * id,
  probability: 20,
  expected_revenue: 200 * id,
  close_date: '2027-01-15',
  is_late: false,
  position: id,
  organization_id: 1,
  organization_name: 'Northwind Ltd',
  main_contact_id: 2,
  main_contact_name: 'Ana Ruiz',
  created_at: '',
  updated_at: '',
  ...extra,
})

const CARDS: Record<StageKey, Card[]> = {
  new: [card(1, 'new'), card(2, 'new', { is_late: true, organization_name: null, main_contact_name: null })],
  qualified: [card(3, 'qualified')],
  proposal: [],
  negotiation: [],
  won: [card(4, 'won')],
  lost: [],
}

const boardOf = (cards: Record<StageKey, Card[]>): BoardData => ({
  columns: STAGES.map((s) => ({
    stage: s.key,
    label: s.label,
    is_open: s.isOpen,
    count: cards[s.key].length,
    value: cards[s.key].reduce((sum, c) => sum + c.value, 0),
    expected_revenue: s.isOpen ? cards[s.key].reduce((sum, c) => sum + c.expected_revenue, 0) : null,
    deals: cards[s.key],
  })),
  totals: { count: 4, value: 10000, expected_revenue: 2000, late_count: 1 },
  closed_since: '2026-11-16',
})
const BOARD = boardOf(CARDS)

function setup() {
  const onMove = vi.fn()
  const onAdd = vi.fn()
  const onOpen = vi.fn()
  const { rerender } = render(<Board board={BOARD} onMove={onMove} onAdd={onAdd} onOpen={onOpen} />)
  const redraw = (board: BoardData) => rerender(<Board board={board} onMove={onMove} onAdd={onAdd} onOpen={onOpen} />)
  return { onMove, onAdd, onOpen, redraw, user: userEvent.setup() }
}

const column = (label: string) => screen.getByRole('region', { name: `${label} column` })
const dealCard = (name: RegExp) => screen.getByRole('button', { name })

describe('Board', () => {
  it("shows each stage's column with its count, total and expected revenue", () => {
    setup()
    const fresh = column('New')
    expect(within(fresh).getByRole('heading', { name: 'New' })).toBeInTheDocument()
    expect(within(fresh).getByLabelText('2 deals')).toBeInTheDocument()
    expect(fresh).toHaveTextContent('$3,000')
    expect(fresh).toHaveTextContent('$600 expected')
    expect(within(column('Qualified')).getByLabelText('1 deal')).toBeInTheDocument()
    expect(column('Won')).toHaveTextContent('Last 30 days')
    expect(column('Proposal')).toHaveTextContent('No deals')
  })

  it("shows a card's value, name, organization, contact and probability, and marks a late one", () => {
    setup()
    const full = dealCard(/^Deal 1, \$1,000$/)
    expect(full).toHaveTextContent('Northwind Ltd')
    expect(full).toHaveTextContent('Ana Ruiz')
    expect(full).toHaveTextContent('20%')
    const late = dealCard(/^Deal 2, \$2,000, late$/)
    expect(late).toHaveTextContent('No organization')
    expect(late).toHaveTextContent('No main contact')
    const compact = dealCard(/^Deal 4/)
    expect(compact).not.toHaveTextContent('Northwind Ltd')
  })

  it('opens a deal on a click or Enter, and adds one at a stage', async () => {
    const { user, onOpen, onAdd } = setup()
    await user.click(dealCard(/^Deal 3/))
    expect(onOpen).toHaveBeenCalledWith(3)
    dealCard(/^Deal 1,/).focus()
    await user.keyboard('{Enter}')
    expect(onOpen).toHaveBeenLastCalledWith(1)
    await user.click(screen.getByRole('button', { name: 'Add deal at Proposal' }))
    expect(onAdd).toHaveBeenCalledWith('proposal')
  })

  it('moves a card with the keyboard: Space picks it up, the arrows move it, Space drops it', async () => {
    const { user, onMove, onOpen, redraw } = setup()
    dealCard(/^Deal 1,/).focus()
    await user.keyboard('[Space]')
    expect(await screen.findByText(/Picked up Deal 1/)).toBeInTheDocument()
    await user.keyboard('[ArrowRight]')
    await user.keyboard('[ArrowDown]')
    await user.keyboard('[ArrowUp]')
    await user.keyboard('[ArrowRight]')
    await user.keyboard('[ArrowLeft]')
    await user.keyboard('[Space]')
    expect(await screen.findByText(/^Dropped /)).toBeInTheDocument()
    expect(onMove).toHaveBeenCalledWith({ dealId: 1, stage: 'qualified', afterId: null }, CARDS.new[0])
    expect(onOpen).not.toHaveBeenCalled()
    // Once the board shows the card in its new column, focus goes back to it.
    redraw(
      boardOf({
        ...CARDS,
        new: [CARDS.new[1]],
        qualified: [{ ...CARDS.new[0], stage: 'qualified' }, ...CARDS.qualified],
      }),
    )
    await act(async () => {})
    expect(document.activeElement).toHaveAttribute('data-deal-id', '1')
    expect(within(column('Qualified')).getByLabelText('2 deals')).toBeInTheDocument()
  })

  it('Escape puts a picked-up card back, and nothing moves', async () => {
    const { user, onMove } = setup()
    dealCard(/^Deal 2,/).focus()
    await user.keyboard('[Space]')
    await user.keyboard('[ArrowDown]')
    await user.keyboard('[Escape]')
    expect(await screen.findByText(/back where it was/)).toBeInTheDocument()
    expect(onMove).not.toHaveBeenCalled()
    expect(document.activeElement).toHaveAttribute('data-deal-id', '2')
  })

  it('a drop where the card already was moves nothing', async () => {
    const { user, onMove } = setup()
    dealCard(/^Deal 4/).focus()
    await user.keyboard('[Space]')
    await user.keyboard('[Space]')
    expect(await screen.findByText(/^Dropped /)).toBeInTheDocument()
    expect(onMove).not.toHaveBeenCalled()
  })

  it('a pointer drag lifts the card, and a drop outside the columns moves nothing', async () => {
    const { onMove, onOpen } = setup()
    const target = dealCard(/^Deal 3/)
    fireEvent.pointerDown(target, { isPrimary: true, button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(document, { isPrimary: true, clientX: 40, clientY: 60 })
    expect(document.querySelector('[class~="shadow-(--shadow-lifted)"]')).toHaveTextContent('Deal 3')
    fireEvent.pointerMove(document, { isPrimary: true, clientX: 60, clientY: 90 })
    fireEvent.pointerUp(document, { isPrimary: true, clientX: 60, clientY: 90 })
    await act(async () => {})
    expect(document.querySelector('[class~="shadow-(--shadow-lifted)"]')).toBeNull()
    expect(onMove).not.toHaveBeenCalled()
    // The click that ends a drag doesn't open the deal.
    fireEvent.click(target)
    expect(onOpen).not.toHaveBeenCalled()
  })
})
