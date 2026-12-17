import { describe, expect, it } from 'vitest'
import shared from '../../../shared/expected-revenue-cases.json'
import {
  applyMoves,
  boardTotals,
  expectedRevenue,
  isLate,
  stageChangeDefaults,
  STAGES,
  type Board,
  type Card,
} from './deals'
import type { StageKey } from './queries'

// The same cases the backend's test_expected_revenue.py reads (plan risk 9).
const cases: { value: number; probability: number; expected: number }[] = shared.cases

const TODAY = '2026-12-16'

describe('expectedRevenue', () => {
  it.each(cases)('$value x $probability% = $expected', ({ value, probability, expected }) => {
    expect(expectedRevenue(value, probability)).toBe(expected)
  })
})

describe('isLate', () => {
  it('is late only for an open deal due before today', () => {
    expect(isLate({ stage: 'proposal', close_date: '2026-12-15' }, TODAY)).toBe(true)
    expect(isLate({ stage: 'proposal', close_date: TODAY }, TODAY)).toBe(false)
    expect(isLate({ stage: 'won', close_date: '2026-01-01' }, TODAY)).toBe(false)
    expect(isLate({ stage: 'lost', close_date: '2026-01-01' }, TODAY)).toBe(false)
  })
})

describe('boardTotals', () => {
  it('leaves out Won and Lost', () => {
    const totals = boardTotals(
      [
        { stage: 'new', value: 10000, probability: 5, close_date: '2027-01-01' },
        { stage: 'proposal', value: 12350, probability: 5, close_date: '2026-12-01' },
        { stage: 'won', value: 99999, probability: 100, close_date: TODAY },
        { stage: 'lost', value: 5000, probability: 0, close_date: TODAY },
      ],
      TODAY,
    )
    expect(totals).toEqual({ count: 2, value: 22350, expectedRevenue: 500 + 618, lateCount: 1 })
  })
})

describe('stageChangeDefaults (R5.5)', () => {
  const current = { stage: 'new' as StageKey, probability: 5, close_date: '2027-02-01' }

  it('an open stage fills in its probability and keeps the close date', () => {
    expect(stageChangeDefaults(current, 'proposal', TODAY)).toEqual({
      stage: 'proposal',
      probability: 40,
      close_date: '2027-02-01',
    })
  })

  it('Won and Lost fill in 100 or 0, and today', () => {
    expect(stageChangeDefaults(current, 'won', TODAY)).toEqual({ stage: 'won', probability: 100, close_date: TODAY })
    expect(stageChangeDefaults(current, 'lost', TODAY)).toEqual({ stage: 'lost', probability: 0, close_date: TODAY })
  })

  it('reopening keeps the close date', () => {
    const won = { stage: 'won' as StageKey, probability: 100, close_date: '2026-12-01' }
    expect(stageChangeDefaults(won, 'negotiation', TODAY)).toEqual({
      stage: 'negotiation',
      probability: 70,
      close_date: '2026-12-01',
    })
  })

  it('keeps an overtyped value until the stage changes again', () => {
    const overtyped = { stage: 'proposal' as StageKey, probability: 55, close_date: '2027-03-01' }
    expect(stageChangeDefaults(overtyped, 'proposal', TODAY)).toEqual(overtyped)
    expect(stageChangeDefaults(overtyped, 'negotiation', TODAY).probability).toBe(70)
  })
})

function card(id: number, stage: StageKey, value: number, extra: Partial<Card> = {}): Card {
  const probability = STAGES.find((s) => s.key === stage)!.probability
  return {
    id,
    name: `Deal ${id}`,
    stage,
    value,
    probability,
    expected_revenue: stage === 'won' || stage === 'lost' ? 0 : expectedRevenue(value, probability),
    close_date: '2027-01-15',
    is_late: false,
    position: id,
    organization_id: 1,
    organization_name: 'Org',
    main_contact_id: null,
    main_contact_name: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...extra,
  }
}

function boardOf(cards: Card[]): Board {
  const columns = STAGES.map((s) => {
    const deals = cards.filter((c) => c.stage === s.key)
    return {
      stage: s.key,
      label: s.label,
      is_open: s.isOpen,
      count: deals.length,
      value: deals.reduce((n, c) => n + c.value, 0),
      expected_revenue: s.isOpen ? deals.reduce((n, c) => n + c.expected_revenue, 0) : null,
      deals,
    }
  })
  const t = boardTotals(cards, TODAY)
  return {
    columns,
    totals: { count: t.count, value: t.value, expected_revenue: t.expectedRevenue, late_count: t.lateCount },
    closed_since: '2026-11-17',
  }
}

const ids = (board: Board, stage: StageKey) => board.columns.find((c) => c.stage === stage)!.deals.map((d) => d.id)
const col = (board: Board, stage: StageKey) => board.columns.find((c) => c.stage === stage)!

describe('applyMoves (R5.2)', () => {
  const late = card(3, 'proposal', 20000, { close_date: '2026-12-01', is_late: true })
  const board = boardOf([
    card(1, 'new', 10000),
    card(2, 'new', 30000),
    late,
    card(4, 'won', 7000, { close_date: '2026-12-10' }),
  ])

  it('to an open stage: its usual probability, the close date unchanged, and new figures', () => {
    const moved = applyMoves(board, [{ dealId: 1, stage: 'qualified', afterId: null }], TODAY)
    const c = col(moved, 'qualified').deals[0]
    expect([c.probability, c.close_date, c.expected_revenue]).toEqual([20, '2027-01-15', 2000])
    expect([col(moved, 'new').count, col(moved, 'new').value, col(moved, 'qualified').expected_revenue]).toEqual([
      1, 30000, 2000,
    ])
    expect(moved.totals).toEqual({ count: 3, value: 60000, expected_revenue: 1500 + 2000 + 8000, late_count: 1 })
  })

  it('to Won: 100%, today, no longer late, and out of the board totals', () => {
    const moved = applyMoves(board, [{ dealId: 3, stage: 'won', afterId: null }], TODAY)
    const c = col(moved, 'won').deals[0]
    expect([c.id, c.probability, c.close_date, c.is_late, c.expected_revenue]).toEqual([3, 100, TODAY, false, 0])
    expect(moved.totals).toEqual({ count: 2, value: 40000, expected_revenue: 2000, late_count: 0 })
    expect([col(moved, 'won').count, col(moved, 'won').value, col(moved, 'won').expected_revenue]).toEqual([
      2,
      27000,
      null,
    ])
  })

  it('to Lost: 0% and today', () => {
    const c = col(applyMoves(board, [{ dealId: 1, stage: 'lost', afterId: null }], TODAY), 'lost').deals[0]
    expect([c.probability, c.close_date]).toEqual([0, TODAY])
  })

  it('from Won to an open stage: its usual probability and the close date kept, so it may be late', () => {
    const c = col(applyMoves(board, [{ dealId: 4, stage: 'negotiation', afterId: null }], TODAY), 'negotiation')
      .deals[0]
    expect([c.probability, c.close_date, c.is_late, c.expected_revenue]).toEqual([70, '2026-12-10', true, 4900])
  })

  it('within its own column: only the place changes', () => {
    const moved = applyMoves(board, [{ dealId: 1, stage: 'new', afterId: 2 }], TODAY)
    expect(ids(moved, 'new')).toEqual([2, 1])
    expect(col(moved, 'new').deals[1].probability).toBe(5)
    expect(moved.totals).toEqual(board.totals)
  })

  it('applies two pending moves in order, and dropping one undoes only that one', () => {
    const moves = [
      { dealId: 1, stage: 'proposal' as StageKey, afterId: 3 },
      { dealId: 2, stage: 'proposal' as StageKey, afterId: null },
    ]
    expect(ids(applyMoves(board, moves, TODAY), 'proposal')).toEqual([2, 3, 1])
    const second = applyMoves(board, [moves[1]], TODAY)
    expect(ids(second, 'proposal')).toEqual([2, 3])
    expect(ids(second, 'new')).toEqual([1])
  })

  it("doesn't change the board it was given", () => {
    const before = JSON.stringify(board)
    applyMoves(board, [{ dealId: 1, stage: 'won', afterId: null }], TODAY)
    expect(JSON.stringify(board)).toBe(before)
  })
})
