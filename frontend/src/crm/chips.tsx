import { Chip } from '../components/Chip'
import { STAGE } from './deals'
import type { StageKey, Status } from './queries'

const STATUS_LABEL: Record<Status, string> = { lead: 'Lead', qualified: 'Qualified', customer: 'Customer' }
export const statusLabel = (status: Status) => STATUS_LABEL[status]

/** A stage's name beside its color, so the color never carries the meaning alone (D2.3). */
export function StageChip({ stage }: { stage: StageKey }) {
  return <Chip dot={STAGE[stage].color}>{STAGE[stage].label}</Chip>
}

export function StatusChip({ status }: { status: Status }) {
  return <Chip tone={status}>{STATUS_LABEL[status]}</Chip>
}

export function LateChip() {
  return (
    <Chip tone="alert" small>
      Late
    </Chip>
  )
}
