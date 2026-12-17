import type { ReactNode } from 'react'

type Props = {
  title: string
  children?: ReactNode
  actions?: ReactNode
  /**
   * For a record's name, which can be very long: the title gives way, cut off with the full
   * name on hover, so the chips and actions stay on its line.
   */
  giveWay?: boolean
}

/** The page title, anything beside it, and actions on the right (D4.2, D4.3). */
export function PageHeader({ title, children, actions, giveWay }: Props) {
  return (
    <div className={`mb-4 flex flex-none items-center gap-4 ${giveWay ? 'flex-nowrap' : 'flex-wrap'}`}>
      <h1 className={`m-0 truncate text-title font-semibold ${giveWay ? 'min-w-0' : ''}`} title={title}>
        {title}
      </h1>
      {children}
      {actions && <div className="ml-auto flex flex-none items-center gap-2">{actions}</div>}
    </div>
  )
}
