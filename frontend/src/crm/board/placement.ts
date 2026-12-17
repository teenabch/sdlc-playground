// Where a dragged card lands (spec R5.8, R5.13, plan phase 9). Pure functions, so they're
// tested before any drag code.
//
// Card boxes are measured once when a drag starts, in each column's own scroll coordinates,
// with the dragged card taken out. The slot opens in that layout, so working out the drop
// from those boxes never chases the cards as they slide apart.

import type { KeyboardCoordinateGetter } from '@dnd-kit/core'
import type { PendingMove } from '../deals'
import type { StageKey } from '../queries'

export type CardBox = { id: number; top: number; bottom: number }
export type Place = { stage: StageKey; index: number }

/** Where the slot is open in a column, and how much it pushes the cards below it down. */
export type Slot = { index: number; height: number }

/**
 * The index a card dropped at this height takes: after every card whose middle is above it,
 * with the cards where they're drawn, below an open slot pushed down by it. So the slot moves
 * only when the pointer crosses the middle of a card the user can see, and stays put while
 * the pointer is over the slot itself.
 */
export function dropIndex(y: number, boxes: CardBox[], slot: Slot | null = null, gap = 0): number {
  let index = 0
  while (index < boxes.length) {
    const shift = slot && index >= slot.index ? slot.height + gap : 0
    if ((boxes[index].top + boxes[index].bottom) / 2 + shift >= y) break
    index++
  }
  return index
}

/** The card the dropped one goes after, or null for the top of the column. */
export function afterIdAt(index: number, boxes: { id: number }[]): number | null {
  return index === 0 ? null : boxes[index - 1].id
}

/**
 * The move a drop makes, or null for a drop where the card already is. Columns list their
 * cards' ids without the dragged card, so its own place is its index there.
 */
export function moveFor(
  dealId: number,
  origin: Place,
  target: Place,
  columns: Record<StageKey, number[]>,
): PendingMove | null {
  if (origin.stage === target.stage && origin.index === target.index) return null
  return {
    dealId,
    stage: target.stage,
    afterId: afterIdAt(
      target.index,
      columns[target.stage].map((id) => ({ id })),
    ),
  }
}

/** The slot's top in its column's scroll coordinates: where the card at this index starts. */
export function slotTop(index: number, boxes: CardBox[], gap: number, firstTop = 0): number {
  if (index === 0) return boxes.length ? boxes[0].top : firstTop
  return boxes[index - 1].bottom + gap
}

/**
 * One arrow key during a keyboard drag: up and down move the slot within a column, left
 * and right move it to the same place in the next column, or its end. Null for other keys.
 */
export function keyboardStep(
  current: Place,
  key: string,
  counts: Record<StageKey, number>,
  order: StageKey[],
): Place | null {
  const column = order.indexOf(current.stage)
  switch (key) {
    case 'ArrowUp':
      return { ...current, index: Math.max(0, current.index - 1) }
    case 'ArrowDown':
      return { ...current, index: Math.min(counts[current.stage], current.index + 1) }
    case 'ArrowLeft':
    case 'ArrowRight': {
      const next = order[column + (key === 'ArrowRight' ? 1 : -1)]
      if (!next) return current
      return { stage: next, index: Math.min(current.index, counts[next]) }
    }
    default:
      return null
  }
}

/** What the keyboard getter needs from the board as the drag goes on. */
export type KeyboardLayout = {
  order: StageKey[]
  /** The place the slot is at now. */
  place: () => Place | null
  counts: () => Record<StageKey, number>
  /** Where the dragged card should be drawn for a place, in the window's coordinates. */
  pointFor: (place: Place) => { x: number; y: number } | null
  /** Moves the slot. */
  moveTo: (place: Place) => void
}

/**
 * The keyboard sensor's coordinate getter: each arrow key moves the slot one place, and the
 * dragged card is drawn where the slot now is.
 */
export function boardCoordinateGetter(layout: KeyboardLayout): KeyboardCoordinateGetter {
  return (event, { currentCoordinates }) => {
    const place = layout.place()
    if (!place) return undefined
    const next = keyboardStep(place, event.code, layout.counts(), layout.order)
    if (!next) return undefined
    event.preventDefault()
    layout.moveTo(next)
    return layout.pointFor(next) ?? currentCoordinates
  }
}
