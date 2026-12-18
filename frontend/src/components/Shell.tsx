import { useQueryClient } from '@tanstack/react-query'
import type { LucideIcon } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router'
import { useBackendUnreachable } from '../lib/api'
import { date } from '../lib/format'
import { useToday } from '../lib/useToday'
import { ThemeToggle } from './ThemeToggle'

export type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean }

const RECONNECT_MS = 3000

type Props = {
  nav: NavItem[]
  /** The top bar's search box. Each business area gives its own. */
  search?: ReactNode
}

/** The app's frame: the Midnight sidebar with the mode toggle at its foot, the top bar, and the connection-lost banner (D3, R11.1). */
export function Shell({ nav, search }: Props) {
  const today = useToday()
  const unreachable = useBackendUnreachable()
  const client = useQueryClient()

  // While the backend can't be reached, keep trying, so the banner goes once it's back.
  useEffect(() => {
    if (!unreachable) return
    const timer = window.setInterval(() => {
      void client.refetchQueries({ predicate: (query) => query.state.status === 'error' })
    }, RECONNECT_MS)
    return () => window.clearInterval(timer)
  }, [unreachable, client])

  return (
    <div className="grid h-full min-h-0 grid-cols-[232px_minmax(0,1fr)] bg-bg">
      <aside className="flex min-h-0 flex-col gap-1 bg-midnight px-3.5 py-[22px] text-ink-on-dark">
        <div className="flex items-center gap-2.5 px-3 pb-[22px] text-[19px] leading-7 font-semibold text-white">
          <span className="grid size-[26px] place-items-center rounded-control bg-primary" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-midnight" />
          </span>
          Accountable
        </div>
        <nav aria-label="Sections" className="flex flex-col gap-1">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `relative flex items-center gap-3 rounded-control px-3 py-[9px] font-medium no-underline ${isActive ? 'bg-white/[0.07] text-white' : 'text-ink-on-dark hover:bg-white/[0.04] hover:text-white'}`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className="size-[18px] opacity-85" aria-hidden="true" />
                  {label}
                  {isActive && (
                    <span
                      className="absolute top-1/2 right-3 size-[7px] -translate-y-1/2 rounded-full bg-primary"
                      aria-hidden="true"
                    />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <ThemeToggle />
      </aside>

      <div className="flex min-h-0 min-w-0 flex-col">
        {unreachable && (
          <div role="alert" className="flex-none bg-alert-chip px-7 py-2.5 text-body font-semibold text-white">
            Can't reach Accountable. Check that it's still running.
          </div>
        )}
        <header className="flex h-16 flex-none items-center gap-4 px-7">
          <div className="min-w-0 flex-[0_1_520px]">{search}</div>
          <div className="ml-auto nums text-label text-ink-muted">{date(today)}</div>
        </header>
        <main className="flex min-h-0 flex-1 flex-col overflow-auto px-7 pt-1 pb-7">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
