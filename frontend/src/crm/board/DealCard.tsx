// A deal's card on the board (spec D4.4): full on the open columns, compact on Won and Lost.
//
// Cards hold no drag hook of their own. A useDraggable redraws each time a drag starts,
// moves between columns or ends, which at 500 deals took over 200ms a drag (plan risk 2).
// Each column holds one draggable instead, and the card pressed is the one that moves.

import { memo } from 'react'
import { date, money, shortDate } from '../../lib/format'
import { LateChip } from '../chips'
import type { Card } from '../deals'

/** What the card shows. Also drawn, lifted and tilted, as the card being dragged. */
export function CardFace({ card, compact }: { card: Card; compact: boolean }) {
  if (compact) {
    return (
      <>
        <div className="nums text-body font-medium">{money(card.value)}</div>
        <div className="truncate text-label font-semibold" title={card.name}>
          {card.name}
        </div>
      </>
    )
  }
  return (
    <>
      <div className="flex items-center gap-2">
        <span className="nums text-card font-medium">{money(card.value)}</span>
        {card.is_late && (
          <span className="ml-auto">
            <LateChip />
          </span>
        )}
      </div>
      <div className="mt-1 truncate font-semibold" title={card.name}>
        {card.name}
      </div>
      <div className="truncate text-label text-ink-muted" title={card.organization_name ?? undefined}>
        {card.organization_name ?? 'No organization'}
      </div>
      <div className="mt-2 truncate text-small text-ink-muted" title={card.main_contact_name ?? undefined}>
        {card.main_contact_name ?? 'No main contact'}
      </div>
      <div className="nums mt-0.5 flex justify-between text-small leading-[18px] text-ink-muted">
        <span>{card.probability}%</span>
        <span className={card.is_late ? 'font-semibold text-alert-chip' : ''} title={date(card.close_date)}>
          {shortDate(card.close_date)}
        </span>
      </div>
    </>
  )
}

export const cardClass = (card: Card, compact: boolean) =>
  `block w-full flex-none rounded-card text-left ${compact ? 'px-3 py-[9px]' : 'px-3.5 py-3'} ${card.is_late ? 'bg-late-tint' : 'bg-panel'}`

/** The card's name for screen readers: what it is, its value, and whether it's late. */
export const cardLabel = (card: Card) => `${card.name}, ${money(card.value)}${card.is_late ? ', late' : ''}`

type Props = { card: Card; compact: boolean; describedBy: string | undefined }

export const DealCard = memo(function DealCard({ card, compact, describedBy }: Props) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-roledescription="draggable deal"
      aria-describedby={describedBy}
      aria-label={cardLabel(card)}
      data-deal-id={card.id}
      className={`${cardClass(card, compact)} cursor-grab touch-none select-none`}
    >
      <CardFace card={card} compact={compact} />
    </div>
  )
})
