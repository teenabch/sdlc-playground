import { describe, expect, it, vi } from 'vitest'
import type { StageKey } from '../queries'
import {
  afterIdAt,
  boardCoordinateGetter,
  dropIndex,
  keyboardStep,
  moveFor,
  slotTop,
  type CardBox,
  type Place,
} from './placement'

// Three cards, 100px tall, 8px apart: middles at 50, 158 and 266.
const boxes: CardBox[] = [
  { id: 11, top: 0, bottom: 100 },
  { id: 12, top: 108, bottom: 208 },
  { id: 13, top: 216, bottom: 316 },
]
const ORDER: StageKey[] = ['new', 'qualified', 'proposal', 'negotiation', 'won', 'lost']
const none = { new: [], qualified: [], proposal: [], negotiation: [], won: [], lost: [] } as Record<StageKey, number[]>
const counts = (c: Partial<Record<StageKey, number>>) => ({
  new: 0,
  qualified: 0,
  proposal: 0,
  negotiation: 0,
  won: 0,
  lost: 0,
  ...c,
})

describe('dropIndex and afterIdAt', () => {
  it('a drop above the first card goes to the top, after nothing', () => {
    expect(dropIndex(20, boxes)).toBe(0)
    expect(afterIdAt(0, boxes)).toBeNull()
  })
  it('a drop between two cards goes after the upper one', () => {
    expect(dropIndex(120, boxes)).toBe(1)
    expect(afterIdAt(1, boxes)).toBe(11)
    expect(dropIndex(210, boxes)).toBe(2)
    expect(afterIdAt(2, boxes)).toBe(12)
  })
  it('a drop below the last card goes to the end', () => {
    expect(dropIndex(900, boxes)).toBe(3)
    expect(afterIdAt(3, boxes)).toBe(13)
  })
  it('a drop in an empty column goes to the top', () => {
    expect(dropIndex(500, [])).toBe(0)
    expect(afterIdAt(0, [])).toBeNull()
  })
  it('the middle of a card is the line between before and after it', () => {
    expect(dropIndex(49, boxes)).toBe(0)
    expect(dropIndex(51, boxes)).toBe(1)
  })
  it('counts the cards below an open slot where they are drawn, pushed down by it', () => {
    const slot = { index: 1, height: 100 }
    // The second card is drawn at 216 to 316, so its middle is 266, not 158.
    expect(dropIndex(200, boxes, slot, 8)).toBe(1)
    expect(dropIndex(260, boxes, slot, 8)).toBe(1)
    expect(dropIndex(270, boxes, slot, 8)).toBe(2)
  })
  it('keeps the slot where it is while the pointer is over it', () => {
    // With the slot at 2, it covers 216 to 316, where the third card was.
    for (const y of [220, 266, 310]) expect(dropIndex(y, boxes, { index: 2, height: 100 }, 8)).toBe(2)
  })
  it('moves the slot back up once the pointer is above the middle of the card before it', () => {
    expect(dropIndex(150, boxes, { index: 2, height: 100 }, 8)).toBe(1)
  })
})

describe('moveFor', () => {
  const origin: Place = { stage: 'proposal', index: 1 }
  const columns = { ...none, proposal: [11, 13], negotiation: [21, 22] }

  it('a drop where the card already is makes no move', () => {
    expect(moveFor(12, origin, { stage: 'proposal', index: 1 }, columns)).toBeNull()
  })
  it('a drop higher or lower in its own column moves it there', () => {
    expect(moveFor(12, origin, { stage: 'proposal', index: 0 }, columns)).toEqual({
      dealId: 12,
      stage: 'proposal',
      afterId: null,
    })
    expect(moveFor(12, origin, { stage: 'proposal', index: 2 }, columns)).toEqual({
      dealId: 12,
      stage: 'proposal',
      afterId: 13,
    })
  })
  it('a drop at the same index in another column is a move', () => {
    expect(moveFor(12, origin, { stage: 'negotiation', index: 1 }, columns)).toEqual({
      dealId: 12,
      stage: 'negotiation',
      afterId: 21,
    })
  })
  it('a drop into an empty column goes to its top', () => {
    expect(moveFor(12, origin, { stage: 'won', index: 0 }, columns)).toEqual({
      dealId: 12,
      stage: 'won',
      afterId: null,
    })
  })
})

describe('slotTop', () => {
  it('opens where the card at that index starts', () => {
    expect(slotTop(0, boxes, 8)).toBe(0)
    expect(slotTop(1, boxes, 8)).toBe(108)
    expect(slotTop(3, boxes, 8)).toBe(324)
    expect(slotTop(0, [], 8, 4)).toBe(4)
  })
})

describe('keyboardStep', () => {
  const c = counts({ new: 3, qualified: 1, proposal: 0 })

  it('moves the slot up and down a column, stopping at either end', () => {
    expect(keyboardStep({ stage: 'new', index: 1 }, 'ArrowUp', c, ORDER)).toEqual({ stage: 'new', index: 0 })
    expect(keyboardStep({ stage: 'new', index: 0 }, 'ArrowUp', c, ORDER)).toEqual({ stage: 'new', index: 0 })
    expect(keyboardStep({ stage: 'new', index: 2 }, 'ArrowDown', c, ORDER)).toEqual({ stage: 'new', index: 3 })
    expect(keyboardStep({ stage: 'new', index: 3 }, 'ArrowDown', c, ORDER)).toEqual({ stage: 'new', index: 3 })
  })
  it('moves across to the next column, at the same place or its end', () => {
    expect(keyboardStep({ stage: 'new', index: 2 }, 'ArrowRight', c, ORDER)).toEqual({ stage: 'qualified', index: 1 })
    expect(keyboardStep({ stage: 'qualified', index: 1 }, 'ArrowRight', c, ORDER)).toEqual({
      stage: 'proposal',
      index: 0,
    })
    expect(keyboardStep({ stage: 'qualified', index: 0 }, 'ArrowLeft', c, ORDER)).toEqual({ stage: 'new', index: 0 })
  })
  it('stays put at the first and last columns', () => {
    expect(keyboardStep({ stage: 'new', index: 0 }, 'ArrowLeft', c, ORDER)).toEqual({ stage: 'new', index: 0 })
    expect(keyboardStep({ stage: 'lost', index: 0 }, 'ArrowRight', c, ORDER)).toEqual({ stage: 'lost', index: 0 })
  })
  it('ignores other keys', () => {
    expect(keyboardStep({ stage: 'new', index: 0 }, 'KeyA', c, ORDER)).toBeNull()
  })
})

describe('boardCoordinateGetter', () => {
  it('moves the slot and returns where to draw the card', () => {
    let place: Place = { stage: 'new', index: 0 }
    const moveTo = vi.fn((p: Place) => (place = p))
    const getter = boardCoordinateGetter({
      order: ORDER,
      place: () => place,
      counts: () => counts({ new: 2, qualified: 2 }),
      pointFor: (p) => ({ x: ORDER.indexOf(p.stage) * 200, y: p.index * 100 }),
      moveTo,
    })
    const key = (code: string) => new KeyboardEvent('keydown', { code })
    const args = { active: 1, currentCoordinates: { x: 0, y: 0 }, context: {} as never }
    expect(getter(key('ArrowDown'), args)).toEqual({ x: 0, y: 100 })
    expect(getter(key('ArrowRight'), args)).toEqual({ x: 200, y: 100 })
    expect(place).toEqual({ stage: 'qualified', index: 1 })
    expect(getter(key('KeyA'), args)).toBeUndefined()
    expect(moveTo).toHaveBeenCalledTimes(2)
  })
})
