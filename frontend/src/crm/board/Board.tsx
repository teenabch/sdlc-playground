// The board (spec R5.7, R5.8, R5.13, D4.4): six columns on @dnd-kit/core, one droppable and
// one draggable each. The card pressed is the one that moves; placement.ts works out where it
// lands from the card boxes measured when the drag starts.
//
// The lifted card is drawn here and moved by setting its transform, with no React render,
// so a drag at 500 deals keeps every task under 100ms (R10.1, plan risk 2).
//
// Keyboard: Space picks a card up and drops it, the arrows move the slot within and across
// columns, Escape puts it back, and Enter opens the deal (plan risk 3). The pointer must
// travel a few pixels before a drag starts, so a click still opens the deal.

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type Announcements,
  type DragMoveEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'
import { STAGES, type Board as BoardData, type Card, type PendingMove } from '../deals'
import type { StageKey } from '../queries'
import { BoardColumn, CARD_GAP } from './BoardColumn'
import { CardFace, cardClass } from './DealCard'
import { boardCoordinateGetter, dropIndex, moveFor, slotTop, type CardBox, type Place } from './placement'

const ORDER = STAGES.map((s) => s.key)
const KEYS = { start: ['Space'], cancel: ['Escape'], end: ['Space'] }
// A compact card's height: 9px padding above and below, a 20px and an 18px line.
const COMPACT_SLOT = 56

/** Each column's cards as they stood when the drag started, without the dragged card. */
type Measured = { element: HTMLElement; top: number; left: number; boxes: CardBox[] }

type Drag = { card: Card; origin: Place; rect: DOMRect; keyboard: boolean }

type Props = {
  board: BoardData
  onMove: (move: PendingMove, card: Card) => void
  onAdd: (stage: StageKey) => void
  onOpen: (dealId: number) => void
}

const isCompact = (stage: StageKey) => stage === 'won' || stage === 'lost'
/** The slot is as tall as the card being dragged, or a compact card on Won and Lost. */
const slotHeight = (drag: Drag, stage: StageKey) => (isCompact(stage) ? COMPACT_SLOT : drag.rect.height)

export function Board({ board, onMove, onAdd, onOpen }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const [place, setPlace] = useState<Place | null>(null)
  // The handlers read these, since DndContext may hold on to an older render's handlers.
  const dragRef = useRef<Drag | null>(null)
  const placeRef = useRef<Place | null>(null)
  const pressed = useRef<number | null>(null)
  const layer = useRef<HTMLDivElement>(null)
  const containers = useRef(new Map<StageKey, HTMLElement>())
  const measured = useRef(new Map<StageKey, Measured>())
  const justDropped = useRef(false)
  const focusAfterDrop = useRef<{ id: number; stage: StageKey } | null>(null)
  const boardRef = useRef(board)
  useLayoutEffect(() => {
    boardRef.current = board
  })

  const moveSlot = useCallback((next: Place) => {
    const current = placeRef.current
    if (current && current.stage === next.stage && current.index === next.index) return
    placeRef.current = next
    setPlace(next)
  }, [])

  const registerCards = useCallback((stage: StageKey, element: HTMLElement | null) => {
    if (element) containers.current.set(stage, element)
    else containers.current.delete(stage)
  }, [])
  const onPress = useCallback((dealId: number) => (pressed.current = dealId), [])

  /** Where the lifted card is drawn for a keyboard place: over the slot, in window coordinates. */
  const pointFor = useCallback((p: Place) => {
    const column = measured.current.get(p.stage)
    if (!column) return null
    return { x: column.left, y: column.top + slotTop(p.index, column.boxes, CARD_GAP) - column.element.scrollTop }
  }, [])

  // Built on each key press, since its layout reads the refs, which render mustn't.
  const coordinateGetter = useCallback<KeyboardCoordinateGetter>(
    (event, args) =>
      boardCoordinateGetter({
        order: ORDER,
        place: () => placeRef.current,
        counts: () =>
          Object.fromEntries(ORDER.map((s) => [s, measured.current.get(s)?.boxes.length ?? 0])) as Record<
            StageKey,
            number
          >,
        // The slot moves, and the effect below draws the card over it. dnd-kit is told nothing moved.
        pointFor: () => null,
        moveTo: moveSlot,
      })(event, args),
    [moveSlot],
  )
  const pointer = useMemo(() => ({ activationConstraint: { distance: 6 } }), [])
  const keyboard = useMemo(() => ({ keyboardCodes: KEYS, coordinateGetter }), [coordinateGetter])
  const sensors = useSensors(useSensor(PointerSensor, pointer), useSensor(KeyboardSensor, keyboard))

  const start = (activator: Event) => {
    const id = pressed.current
    const current = boardRef.current
    const column = current.columns.find((c) => c.deals.some((d) => d.id === id))
    const card = column?.deals.find((d) => d.id === id)
    const node =
      id === null
        ? null
        : containers.current.get(column?.stage ?? 'new')?.querySelector<HTMLElement>(`[data-deal-id="${id}"]`)
    if (!column || !card || !node) return
    const rect = node.getBoundingClientRect()
    // Measure each column once, as it will be with the dragged card taken out.
    measured.current.clear()
    for (const c of current.columns) {
      const element = containers.current.get(c.stage)
      if (!element) continue
      const box = element.getBoundingClientRect()
      const offset = box.top - element.scrollTop
      const boxes: CardBox[] = []
      let shift = 0
      for (const cardNode of element.querySelectorAll<HTMLElement>('[data-deal-id]')) {
        const cardId = Number(cardNode.dataset.dealId)
        const r = cardNode.getBoundingClientRect()
        if (cardId === card.id) {
          shift = r.height + CARD_GAP
          continue
        }
        boxes.push({ id: cardId, top: r.top - offset - shift, bottom: r.bottom - offset - shift })
      }
      measured.current.set(c.stage, { element, top: box.top, left: box.left, boxes })
    }
    const origin = { stage: column.stage, index: column.deals.findIndex((d) => d.id === card.id) }
    placeRef.current = origin
    dragRef.current = { card, origin, rect, keyboard: activator instanceof globalThis.KeyboardEvent }
    setPlace(origin)
    setDrag(dragRef.current)
  }

  const move = (event: DragMoveEvent) => {
    const current = dragRef.current
    if (!current || current.keyboard) return
    if (layer.current) layer.current.style.transform = `translate(${event.delta.x}px, ${event.delta.y}px) rotate(-2deg)`
    if (!event.over) return
    const stage = event.over.id as StageKey
    const column = measured.current.get(stage)
    if (!column) return
    const pointerY = (event.activatorEvent as PointerEvent).clientY + event.delta.y
    const open =
      placeRef.current?.stage === stage ? { index: placeRef.current.index, height: slotHeight(current, stage) } : null
    moveSlot({
      stage,
      index: dropIndex(pointerY - column.top + column.element.scrollTop, column.boxes, open, CARD_GAP),
    })
  }

  const finish = (dropped: boolean) => {
    const target = placeRef.current
    const current = dragRef.current
    dragRef.current = null
    placeRef.current = null
    pressed.current = null
    setDrag(null)
    setPlace(null)
    justDropped.current = true
    setTimeout(() => (justDropped.current = false))
    // The dragged card was taken out of its column, so a keyboard user's focus goes back to it
    // wherever it lands.
    if (current?.keyboard)
      focusAfterDrop.current = { id: current.card.id, stage: dropped && target ? target.stage : current.origin.stage }
    if (!dropped || !current || !target) return
    const columns = Object.fromEntries(
      ORDER.map((s) => [s, (measured.current.get(s)?.boxes ?? []).map((b) => b.id)]),
    ) as Record<StageKey, number[]>
    const next = moveFor(current.card.id, current.origin, target, columns)
    if (next) onMove(next, current.card)
  }

  // A keyboard drag draws the lifted card over the slot, and keeps the slot in view.
  useLayoutEffect(() => {
    if (!drag?.keyboard || !place || !layer.current) return
    document.querySelector('[data-slot]')?.scrollIntoView({ block: 'nearest' })
    const point = pointFor(place)
    if (point)
      layer.current.style.transform = `translate(${point.x - drag.rect.left}px, ${point.y - drag.rect.top}px) rotate(-2deg)`
  }, [drag, place, pointFor])

  // Waits for the card to be drawn in the column it landed in.
  useEffect(() => {
    const target = focusAfterDrop.current
    if (target === null) return
    const node = containers.current.get(target.stage)?.querySelector<HTMLElement>(`[data-deal-id="${target.id}"]`)
    if (node) {
      focusAfterDrop.current = null
      node.focus()
    }
  })

  const open = (event: MouseEvent | KeyboardEvent) => {
    if (dragRef.current || justDropped.current) return
    const node = (event.target as HTMLElement).closest<HTMLElement>('[data-deal-id]')
    if (node) onOpen(Number(node.dataset.dealId))
  }

  const name = () => dragRef.current?.card.name ?? 'the deal'
  const announcements: Announcements = {
    onDragStart: () =>
      `Picked up ${name()}. Use the arrow keys to move it, Space to drop it, or Escape to put it back.`,
    onDragOver: () => undefined,
    onDragMove: () => undefined,
    onDragEnd: () => `Dropped ${name()}.`,
    onDragCancel: () => `Put ${name()} back where it was.`,
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      autoScroll={false}
      onDragStart={(event) => start(event.activatorEvent)}
      onDragMove={move}
      onDragEnd={() => finish(true)}
      onDragCancel={() => finish(false)}
      accessibility={{
        // dnd-kit would focus the column's first card; the effect above focuses the dragged one.
        restoreFocus: false,
        announcements,
        screenReaderInstructions: {
          draggable:
            'Press Enter to open this deal. Press Space to pick it up, the arrow keys to move it, and Space again to drop it.',
        },
      }}
    >
      <div
        role="presentation"
        onClick={open}
        onKeyDown={(event) => event.key === 'Enter' && open(event)}
        className={`grid min-h-0 flex-1 grid-cols-[repeat(4,minmax(190px,1fr))_150px_150px] gap-2.5 overflow-x-auto ${drag ? 'cursor-grabbing' : ''}`}
      >
        {board.columns.map((column) => (
          <BoardColumn
            key={column.stage}
            column={column}
            slot={
              drag && place?.stage === column.stage
                ? { index: place.index, height: slotHeight(drag, column.stage) }
                : null
            }
            hiddenId={drag && drag.origin.stage === column.stage ? drag.card.id : null}
            onAdd={onAdd}
            registerCards={registerCards}
            onPress={onPress}
          />
        ))}
      </div>
      {drag && (
        <div
          ref={layer}
          aria-hidden="true"
          className={`${cardClass(drag.card, isCompact(drag.origin.stage))} pointer-events-none fixed z-50 shadow-(--shadow-lifted)`}
          style={{ left: drag.rect.left, top: drag.rect.top, width: drag.rect.width, transform: 'rotate(-2deg)' }}
        >
          <CardFace card={drag.card} compact={isCompact(drag.origin.stage)} />
        </div>
      )}
    </DndContext>
  )
}
