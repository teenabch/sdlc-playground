// A searchable picker for an organization or a contact, in a form (spec D4.5). If nothing
// matches, it offers to add the record in a second dialog, then selects it. Escape closes
// one layer at a time: the list, then the second dialog, then the form.

import { Command } from 'cmdk'
import { Check, ChevronsUpDown, Plus } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useId, useState, type ReactNode } from 'react'
import { Dialog } from './Dialog'
import { matchesSearch } from './DataTable'

export type PickerOption = { id: number; label: string; hint?: string | null; group?: string }

export type AddProps = { name: string; onSaved: (option: PickerOption) => void; onCancel: () => void }

type Props = {
  id?: string
  value: number | null
  options: PickerOption[]
  onChange: (id: number | null, option: PickerOption | null) => void
  /** Offer "None", for a link that can stay blank (R1.2). */
  allowNone?: boolean
  /** The record's kind, as in "Add organization". */
  noun: string
  /** The form for a missing record, shown in a second dialog. */
  renderAdd?: (props: AddProps) => ReactNode
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
}

/** The options, with a record just added here if the list doesn't have it yet. */
const withAdded = (options: PickerOption[], added: PickerOption | null) =>
  added && !options.some((o) => o.id === added.id) ? [...options, added] : options

export function RecordPicker({
  id,
  value,
  options,
  onChange,
  allowNone,
  noun,
  renderAdd,
  invalid,
  describedBy,
  disabled,
}: Props) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState<string | null>(null)
  // A record just added shows by name before the lists refresh.
  const [added, setAdded] = useState<PickerOption | null>(null)

  const all = withAdded(options, added)
  const selected = all.find((o) => o.id === value) ?? null
  const matches = all.filter((o) => matchesSearch([o.label, o.hint], search))
  const groups = [...new Set(matches.map((o) => o.group ?? ''))]
  const typed = search.trim()

  const choose = (option: PickerOption | null) => {
    onChange(option?.id ?? null, option)
    setOpen(false)
    setSearch('')
  }

  return (
    <>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            id={id}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            disabled={disabled}
            className="flex h-9 w-full items-center gap-2 rounded-control bg-bg px-3 text-left text-body aria-[invalid=true]:outline-2 aria-[invalid=true]:outline-alert-text disabled:opacity-60"
          >
            <span className={`min-w-0 flex-1 truncate ${selected ? 'text-ink' : 'text-ink-muted'}`}>
              {selected?.label ?? 'None'}
            </span>
            <ChevronsUpDown className="size-4 flex-none text-ink-muted" aria-hidden="true" />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            id={listId}
            align="start"
            sideOffset={4}
            className="z-50 w-[var(--radix-popover-trigger-width)] min-w-64 rounded-control bg-panel p-1 shadow-(--shadow-dialog)"
          >
            <Command shouldFilter={false} label={`Choose ${noun}`}>
              <Command.Input
                value={search}
                onValueChange={setSearch}
                placeholder={`Search ${noun}s`}
                className="mb-1 h-9 w-full rounded-control bg-bg px-3 text-body outline-none"
              />
              <Command.List className="max-h-64 overflow-y-auto">
                {allowNone && !typed && (
                  <Item value="none" onSelect={() => choose(null)} selected={value === null}>
                    <span className="text-ink-muted">None</span>
                  </Item>
                )}
                {groups.map((group) => (
                  <Command.Group
                    key={group}
                    heading={group || undefined}
                    className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-small [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-ink-muted"
                  >
                    {matches
                      .filter((o) => (o.group ?? '') === group)
                      .map((option) => (
                        <Item
                          key={option.id}
                          value={String(option.id)}
                          onSelect={() => choose(option)}
                          selected={option.id === value}
                        >
                          <span className="min-w-0 flex-1 truncate">{option.label}</span>
                          {option.hint && <span className="truncate text-small text-ink-muted">{option.hint}</span>}
                        </Item>
                      ))}
                  </Command.Group>
                ))}
                {matches.length === 0 && (
                  <>
                    <p className="m-0 px-2 py-2 text-label text-ink-muted">No {noun} matches.</p>
                    {renderAdd && typed && (
                      <Item
                        value="add"
                        onSelect={() => {
                          setOpen(false)
                          setAdding(typed)
                        }}
                      >
                        <Plus className="size-4 flex-none" aria-hidden="true" />
                        <span className="truncate">
                          Add {noun} &ldquo;{typed}&rdquo;
                        </span>
                      </Item>
                    )}
                  </>
                )}
              </Command.List>
            </Command>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      {renderAdd && (
        <Dialog open={adding !== null} onOpenChange={(isOpen) => !isOpen && setAdding(null)} title={`Add ${noun}`}>
          {adding !== null &&
            renderAdd({
              name: adding,
              onSaved: (option) => {
                setAdded(option)
                setAdding(null)
                setSearch('')
                onChange(option.id, option)
              },
              onCancel: () => setAdding(null),
            })}
        </Dialog>
      )}
    </>
  )
}

function Item({
  value,
  onSelect,
  selected,
  children,
}: {
  value: string
  onSelect: () => void
  selected?: boolean
  children: ReactNode
}) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-body data-[selected=true]:bg-bg"
    >
      {children}
      {selected && <Check className="ml-auto size-4 flex-none text-primary-text" aria-hidden="true" />}
    </Command.Item>
  )
}
