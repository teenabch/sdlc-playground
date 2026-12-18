import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Variant = 'primary' | 'quiet' | 'danger' | 'ghost'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-midnight hover:brightness-95',
  quiet: 'bg-bg text-ink hover:bg-quiet-hover',
  // --alert-chip: white text on it passes contrast (D2.2, D4.5).
  danger: 'bg-alert-chip text-white hover:brightness-95',
  ghost: 'bg-transparent text-ink hover:bg-bg',
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: ReactNode }

export function Button({ variant = 'primary', icon, className = '', children, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      className={`inline-flex h-9 items-center gap-2 rounded-control px-3.5 text-body font-semibold whitespace-nowrap disabled:opacity-60 [&_svg]:size-4 ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
}

/** An icon-only button. The label is for screen readers and the browser's tooltip. */
export function IconButton({
  label,
  children,
  className = '',
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-grid size-8 place-items-center rounded-control text-ink-muted hover:bg-bg hover:text-ink disabled:opacity-60 [&_svg]:size-4 ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}
