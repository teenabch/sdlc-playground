// One column of the board (spec R5.7, R5.9, R5.12, D4.4): a header block in the stage's color
// with its count, "+", total and expected revenue, then its cards, which scroll under it.

import { useDraggable, useDroppable } from '@dnd-kit/core'
import { Plus } from 'lucide-react'
import { memo, useMemo, type SyntheticEvent } from 'react'
import { money } from '../../lib/format'
import { STAGE, type Column } from '../deals'
import type { StageKey } from '../queries'
import { DealCard } from './DealCard'

export const CARD_GAP = 8

type Props = {
  column: Column
  /** Where the slot is open while a card is dragged over this column. */
  slot: { index: number; height: number } | null
  /** The card being dragged out of this column, drawn by the drag overlay instead. */
  hiddenId: number | null
  onAdd: (stage: StageKey) => void
  /** Hands the board the element its cards scroll in, to measure when a drag starts. */
  registerCards: (stage: StageKey, element: HTMLElement | null) => void
  /** Tells the board which card a drag would pick up, just before dnd-kit hears of it. */
  onPress: (dealId: number) => void
}

type ListProps = {
  column: Column
  slotIndex: number | null
  slotHeight: number
  hiddenId: number | null
  describedBy: string | undefined
}

/**
 * The column's cards. Kept apart from the column's droppable, whose hook redraws it each time
 * a drag starts, moves between columns or ends: this list redraws only when its own cards,
 * slot or hidden card change.
 */
const CardList = memo(function CardList({ column, slotIndex, slotHeight, hiddenId, describedBy }: ListProps) {
  const compact = !column.is_open
  const cards = hiddenId === null ? column.deals : column.deals.filter((card) => card.id !== hiddenId)
  const items = cards.map((card) => <DealCard key={card.id} card={card} compact={compact} describedBy={describedBy} />)
  if (slotIndex !== null)
    items.splice(
      slotIndex,
      0,
      <div
        key="slot"
        data-slot
        aria-hidden="true"
        className="flex-none animate-slot rounded-card bg-ink/[7%]"
        style={{ height: slotHeight }}
      />,
    )
  return (
    <>
      {items}
      {items.length === 0 && <p className="m-0 px-1 py-2 text-small text-ink-muted">No deals</p>}
    </>
  )
})

/** The id of the one draggable that every card in a column drags through. */
export const columnDraggable = (stage: StageKey) => `cards-${stage}`

export const BoardColumn = memo(function BoardColumn({ column, slot, hiddenId, onAdd, registerCards, onPress }: Props) {
  const info = STAGE[column.stage]
  const { setNodeRef } = useDroppable({ id: column.stage })
  const draggable = useDraggable({ id: columnDraggable(column.stage) })
  const { setNodeRef: setDragRef, listeners } = draggable
  const describedBy = draggable.attributes['aria-describedby']

  // dnd-kit hears of a press only when it's on a card, once the board knows which card.
  const onCards = useMemo(() => {
    const wrapped: Record<string, (event: SyntheticEvent) => void> = {}
    for (const [name, handler] of Object.entries(listeners ?? {})) {
      wrapped[name] = (event) => {
        const card = (event.target as HTMLElement).closest<HTMLElement>('[data-deal-id]')
        if (!card || !event.currentTarget.contains(card)) return
        onPress(Number(card.dataset.dealId))
        handler(event)
      }
    }
    return wrapped
  }, [listeners, onPress])

  return (
    <section
      ref={setNodeRef}
      aria-label={`${info.label} column`}
      data-stage={column.stage}
      className="flex min-h-0 min-w-0 flex-col gap-2"
    >
      <div
        className="flex-none rounded-block px-3.5 py-3"
        style={{ background: info.blockFill, color: info.blockText }}
      >
        <div className="flex items-center gap-2 text-body font-semibold">
          <h2 className="m-0 truncate text-body font-semibold">{info.label}</h2>
          <span
            className="nums text-small font-medium opacity-85"
            aria-label={`${column.count} ${column.count === 1 ? 'deal' : 'deals'}`}
          >
            {column.count}
          </span>
          <button
            type="button"
            onClick={() => onAdd(column.stage)}
            aria-label={`Add deal at ${info.label}`}
            title={`Add deal at ${info.label}`}
            className="ml-auto grid size-6 flex-none place-items-center rounded-[6px] bg-white/20 hover:bg-white/35"
            style={{ color: info.blockText }}
          >
            <Plus className="size-3.5" />
          </button>
        </div>
        <div className="nums mt-1.5 truncate text-column font-medium">{money(column.value)}</div>
        <div className="nums truncate text-small opacity-90">
          {column.expected_revenue !== null ? `${money(column.expected_revenue)} expected` : 'Last 30 days'}
        </div>
      </div>
      <div
        ref={(element) => {
          setDragRef(element)
          registerCards(column.stage, element)
        }}
        {...onCards}
        className="scroll-quiet flex min-h-0 flex-1 flex-col overflow-y-auto pb-1"
        style={{ gap: CARD_GAP }}
      >
        <CardList
          column={column}
          slotIndex={slot?.index ?? null}
          slotHeight={slot?.height ?? 0}
          hiddenId={hiddenId}
          describedBy={describedBy}
        />
      </div>
    </section>
  )
})
