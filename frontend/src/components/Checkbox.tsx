import { Check } from 'lucide-react'
import { Checkbox as RadixCheckbox } from 'radix-ui'

type Props = {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}

/** The follow-up tick (mockup .tick). The label is for screen readers. */
export function Checkbox({ checked, onCheckedChange, label, disabled }: Props) {
  return (
    <RadixCheckbox.Root
      checked={checked}
      onCheckedChange={(value) => onCheckedChange(value === true)}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid size-[18px] flex-none place-items-center rounded-[5px] bg-panel shadow-[inset_0_0_0_1.5px_var(--color-tick-edge)] data-[state=checked]:bg-primary data-[state=checked]:shadow-none"
    >
      <RadixCheckbox.Indicator>
        <Check className="size-3 text-midnight" strokeWidth={3} />
      </RadixCheckbox.Indicator>
    </RadixCheckbox.Root>
  )
}
