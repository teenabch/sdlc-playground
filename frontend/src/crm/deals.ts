// Stages and the deal figures the browser works out itself, so the board can change the
// moment a card lands. The server's reply always replaces these guesses (plan risk 9).

import type { Deal, StageKey } from './queries'

export type StageInfo = {
  key: StageKey
  label: string
  probability: number
  isOpen: boolean
  /** The stage's color (D2.3). */
  color: string
  /** The header block's fill and text (D4.4). */
  blockFill: string
  blockText: string
}

export const STAGES: StageInfo[] = [
  {
    key: 'new',
    label: 'New',
    probability: 5,
    isOpen: true,
    color: 'var(--color-info)',
    blockFill: 'var(--color-info-chip)',
    blockText: 'var(--color-white)',
  },
  {
    key: 'qualified',
    label: 'Qualified',
    probability: 20,
    isOpen: true,
    color: 'var(--color-secondary)',
    blockFill: 'var(--color-secondary)',
    blockText: 'var(--color-midnight)',
  },
  {
    key: 'proposal',
    label: 'Proposal',
    probability: 40,
    isOpen: true,
    color: 'var(--color-tertiary)',
    blockFill: 'var(--color-tertiary)',
    blockText: 'var(--color-midnight)',
  },
  {
    key: 'negotiation',
    label: 'Negotiation',
    probability: 70,
    isOpen: true,
    color: 'var(--color-negotiation)',
    blockFill: 'var(--color-negotiation)',
    blockText: 'var(--color-negotiation-text)',
  },
  {
    key: 'won',
    label: 'Won',
    probability: 100,
    isOpen: false,
    color: 'var(--color-primary)',
    blockFill: 'var(--color-primary)',
    blockText: 'var(--color-midnight)',
  },
  {
    key: 'lost',
    label: 'Lost',
    probability: 0,
    isOpen: false,
    color: 'var(--color-neutral)',
    blockFill: 'var(--color-neutral)',
    blockText: 'var(--color-midnight)',
  },
]

export const STAGE: Record<StageKey, StageInfo> = Object.fromEntries(STAGES.map((s) => [s.key, s])) as Record<
  StageKey,
  StageInfo
>
export const STAGE_ORDER: Record<StageKey, number> = Object.fromEntries(STAGES.map((s, i) => [s.key, i])) as Record<
  StageKey,
  number
>

export const isOpenStage = (stage: StageKey) => STAGE[stage].isOpen

/** Value times probability, to the nearest dollar, halves rounding up, in whole numbers. */
export function expectedRevenue(value: number, probability: number): number {
  return Math.floor((value * probability + 50) / 100)
}

/** An open deal whose close date is before today. Dates are YYYY-MM-DD, so they compare as text. */
export function isLate(deal: { stage: StageKey; close_date: string }, today: string): boolean {
  return isOpenStage(deal.stage) && deal.close_date < today
}

export type Totals = { count: number; value: number; expectedRevenue: number; lateCount: number }

/** The board's totals: open deals only (R5.9). */
export function boardTotals(
  deals: Pick<Deal, 'stage' | 'value' | 'probability' | 'close_date'>[],
  today: string,
): Totals {
  const open = deals.filter((d) => isOpenStage(d.stage))
  return {
    count: open.length,
    value: open.reduce((sum, d) => sum + d.value, 0),
    expectedRevenue: open.reduce((sum, d) => sum + expectedRevenue(d.value, d.probability), 0),
    lateCount: open.filter((d) => isLate(d, today)).length,
  }
}

export type DealFigures = { stage: StageKey; probability: number; close_date: string }

/**
 * What a stage change in the deal form fills in (R5.5). An open stage takes its usual
 * probability and keeps the close date. Won and Lost take 100% or 0% and today. Naming the
 * same stage keeps what's there, so an overtyped value stays until the stage changes again.
 */
export function stageChangeDefaults(current: DealFigures, newStage: StageKey, today: string): DealFigures {
  if (newStage === current.stage) return current
  if (isOpenStage(newStage))
    return { stage: newStage, probability: STAGE[newStage].probability, close_date: current.close_date }
  return { stage: newStage, probability: STAGE[newStage].probability, close_date: today }
}

// The board, as GET /pipeline returns it.
export type Card = Deal
export type Column = {
  stage: StageKey
  label: string
  is_open: boolean
  count: number
  value: number
  expected_revenue: number | null
  deals: Card[]
}
export type Board = {
  columns: Column[]
  totals: { count: number; value: number; expected_revenue: number; late_count: number }
  closed_since: string
}

export type PendingMove = { dealId: number; stage: StageKey; afterId: number | null }

function column(stage: StageKey, cards: Card[]): Column {
  const info = STAGE[stage]
  return {
    stage,
    label: info.label,
    is_open: info.isOpen,
    count: cards.length,
    value: cards.reduce((sum, c) => sum + c.value, 0),
    expected_revenue: info.isOpen ? cards.reduce((sum, c) => sum + c.expected_revenue, 0) : null,
    deals: cards,
  }
}

/**
 * The server's board with every pending move applied, in order, following R5.2, so the
 * figures change the moment a card lands (R5.10). A failed move drops out of the list, and
 * its card goes back without undoing any other.
 */
export function applyMoves(board: Board, moves: PendingMove[], today: string): Board {
  const cards = new Map<StageKey, Card[]>(board.columns.map((c) => [c.stage, [...c.deals]]))
  for (const move of moves) {
    let card: Card | undefined
    for (const list of cards.values()) {
      const index = list.findIndex((c) => c.id === move.dealId)
      if (index !== -1) [card] = list.splice(index, 1)
    }
    if (!card) continue
    if (card.stage !== move.stage) {
      const probability = STAGE[move.stage].probability
      const close_date = isOpenStage(move.stage) ? card.close_date : today
      card = { ...card, stage: move.stage, probability, close_date }
      card = {
        ...card,
        expected_revenue: isOpenStage(card.stage) ? expectedRevenue(card.value, card.probability) : 0,
        is_late: isLate(card, today),
      }
    }
    const target = cards.get(move.stage)!
    const after = move.afterId === null ? -1 : target.findIndex((c) => c.id === move.afterId)
    target.splice(after + 1, 0, card)
  }
  const columns = board.columns.map((c) => column(c.stage, cards.get(c.stage)!))
  const totals = boardTotals(
    columns.flatMap((c) => c.deals),
    today,
  )
  return {
    ...board,
    columns,
    totals: {
      count: totals.count,
      value: totals.value,
      expected_revenue: totals.expectedRevenue,
      late_count: totals.lateCount,
    },
  }
}
