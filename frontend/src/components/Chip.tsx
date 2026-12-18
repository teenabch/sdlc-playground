import type { ReactNode } from 'react'

export type ChipTone = 'alert' | 'lead' | 'qualified' | 'customer' | 'plain'

// The brand color at 16% over the panel, with the -text shade for the label. Raspberry and
// Cerulean fills carry white text on their -chip shade (D2.2).
const TONES: Record<ChipTone, string> = {
  alert: 'bg-alert-chip text-white',
  lead: 'bg-lead-chip-bg text-info-text',
  qualified: 'bg-qualified-chip-bg text-secondary-text',
  customer: 'bg-customer-chip-bg text-primary-text',
  plain: 'bg-bg text-ink',
}

type Props = { tone?: ChipTone; dot?: string; small?: boolean; children: ReactNode; title?: string }

/** A fully round chip. A dot gives a stage its color, beside its name (D2.3). */
export function Chip({ tone = 'plain', dot, small, children, title }: Props) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap ${small ? 'h-[18px] px-[7px] text-[11px] leading-4' : 'h-[22px] px-[9px] text-small leading-[18px]'} ${TONES[tone]}`}
    >
      {dot && (
        <span className="inline-block size-2 flex-none rounded-full" style={{ background: dot }} aria-hidden="true" />
      )}
      {children}
    </span>
  )
}
