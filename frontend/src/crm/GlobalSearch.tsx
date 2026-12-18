// The top bar's search (spec R7): finds organizations, contacts and deals by name from any
// screen. "/" or Ctrl+K (Cmd+K on a Mac) jumps to it. Results are grouped by type, up to 5
// each, and Enter or a click opens the record. Given to the Shell, which knows nothing of the CRM.

import { Command } from 'cmdk'
import { Search } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { STAGE } from './deals'
import { useSearch } from './queries'

const DEBOUNCE_MS = 120

/** The text, once it has stopped changing for a moment, so each keystroke doesn't send a request. */
function useSettled(text: string): string {
  const [settled, setSettled] = useState(text)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(text), DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [text])
  return settled
}

/** True when a key press is going into a text field, where "/" is just a character. */
const typingIn = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

export function GlobalSearch() {
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const query = useSettled(text.trim())
  const results = useSearch(query)
  const data = query ? results.data : undefined
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
  const shown = open && text.trim() !== ''

  // cmdk always marks its input aria-expanded="true", after any props we pass, so a screen
  // reader would announce a list that isn't there. React never rewrites the attribute, since
  // cmdk's value doesn't change, so it's set here to whether the results are showing.
  useLayoutEffect(() => {
    input.current?.setAttribute('aria-expanded', String(shown))
  })

  // "/" and Ctrl+K (Cmd+K on a Mac) jump to the search box from anywhere (R7.1).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const shortcut = (event.key === 'k' || event.key === 'K') && (event.ctrlKey || event.metaKey)
      if (
        shortcut ||
        (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !typingIn(event.target))
      ) {
        event.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const go = (path: string) => {
    setOpen(false)
    setText('')
    input.current?.blur()
    navigate(path)
  }

  const groups = data && [
    {
      heading: 'Organizations',
      items: data.organizations.map((o) => ({
        key: `organization-${o.id}`,
        to: `/organizations/${o.id}`,
        name: o.name,
        detail: o.industry,
      })),
    },
    {
      heading: 'Contacts',
      items: data.contacts.map((c) => ({
        key: `contact-${c.id}`,
        to: `/contacts/${c.id}`,
        name: c.name,
        detail: c.organization_name ?? c.email,
      })),
    },
    {
      heading: 'Deals',
      items: data.deals.map((d) => ({
        key: `deal-${d.id}`,
        to: `/deals/${d.id}`,
        name: d.name,
        detail: [STAGE[d.stage].label, d.organization_name].filter(Boolean).join(', '),
      })),
    },
  ]
  const found = groups?.some((g) => g.items.length > 0) ?? false

  return (
    <Command shouldFilter={false} label="Search organizations, contacts and deals" className="relative">
      <Popover.Root open={shown} onOpenChange={setOpen}>
        <Popover.Anchor asChild>
          {/* The focus ring goes round the whole box, which is what reads as the search field. */}
          <div
            ref={anchor}
            className="flex h-10 items-center gap-2.5 rounded-control bg-panel px-3.5 outline-offset-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-info"
          >
            <Search className="size-4 flex-none text-ink-muted" aria-hidden="true" />
            <Command.Input
              ref={input}
              value={text}
              onValueChange={(value) => {
                setText(value)
                setOpen(true)
              }}
              onFocus={() => setOpen(true)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setOpen(false)
                  setText('')
                  input.current?.blur()
                }
              }}
              placeholder="Search organizations, contacts, deals"
              aria-keyshortcuts={isMac ? '/ Meta+K' : '/ Control+K'}
              className="h-full min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-muted"
            />
            <kbd
              className="nums grid h-5 min-w-5 flex-none place-items-center rounded-[5px] bg-bg px-1 text-small text-ink-muted"
              aria-hidden="true"
              title="Press / to search"
            >
              /
            </kbd>
          </div>
        </Popover.Anchor>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={6}
            onOpenAutoFocus={(event) => event.preventDefault()}
            // Clicking back into the search box keeps the results open.
            onInteractOutside={(event) => anchor.current?.contains(event.target as Node) && event.preventDefault()}
            className="z-50 w-[var(--radix-popover-trigger-width)] min-w-80 rounded-control bg-panel p-1 shadow-(--shadow-dialog)"
          >
            <Command.List className="scroll-quiet max-h-[60vh] overflow-y-auto" label="Search results">
              {results.isError && !data ? (
                <p className="m-0 px-3 py-2.5 text-label text-alert-text">
                  Couldn't search. Check that Accountable is still running, then try again.
                </p>
              ) : !data ? (
                <Command.Loading>
                  <p className="m-0 px-3 py-2.5 text-label text-ink-muted">Searching...</p>
                </Command.Loading>
              ) : !found ? (
                <p className="m-0 px-3 py-2.5 text-label text-ink-muted">
                  No organizations, contacts or deals match “{query}”.
                </p>
              ) : (
                groups!.map(
                  (group) =>
                    group.items.length > 0 && (
                      <Command.Group
                        key={group.heading}
                        heading={group.heading}
                        className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-small [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-ink-muted"
                      >
                        {group.items.map((item) => (
                          <Command.Item
                            key={item.key}
                            value={item.key}
                            onSelect={() => go(item.to)}
                            className="flex min-w-0 cursor-pointer items-baseline gap-2 rounded-[6px] px-3 py-2 data-[selected=true]:bg-bg"
                          >
                            <span className="truncate font-medium">{item.name}</span>
                            {item.detail && <span className="truncate text-small text-ink-muted">{item.detail}</span>}
                          </Command.Item>
                        ))}
                      </Command.Group>
                    ),
                )
              )}
            </Command.List>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </Command>
  )
}
