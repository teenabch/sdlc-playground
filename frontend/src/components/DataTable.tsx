// The section tables (spec R2, D4.2): search, sort by heading, 25-row pages, with the view
// kept in the address so coming back from a record returns to it. TanStack Table stays
// behind this component (plan risk 17).

import {
  columnFilteringFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_basic,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
  type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Pencil, Search, Trash2, X } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Button, IconButton } from './Button'
import { EmptyState } from './EmptyState'

export const PAGE_SIZE = 25

const features = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { text: sortFn_text, basic: sortFn_basic },
})

export type TableColumn<T extends RowData> = {
  id: string
  header: string
  /** The value sorted on. Return undefined for a blank: blanks sort last either way (R2.2). */
  sortValue: (row: T) => string | number | undefined
  /** What the cell shows. Defaults to the sort value. */
  cell?: (row: T) => ReactNode
  numeric?: boolean
  /** A fixed width, as a Tailwind class. Numbers default to w-24; text columns share the rest. */
  width?: string
}

/** Case-insensitive, anywhere in the text (R2.1). */
export function matchesSearch(fields: (string | null | undefined)[], search: string): boolean {
  const needle = search.trim().toLowerCase()
  if (!needle) return true
  return fields.some((field) => field?.toLowerCase().includes(needle))
}

/** The search text in the address, for pages that count rows outside the table. */
export function useTableSearch(): string {
  const [params] = useSearchParams()
  return params.get('q') ?? ''
}

function readSort(value: string | null, fallback: { id: string; desc: boolean }): SortingState {
  if (!value) return [fallback]
  return value.startsWith('-') ? [{ id: value.slice(1), desc: true }] : [{ id: value, desc: false }]
}

type Props<T extends RowData> = {
  /** Everything in the section, before any filter the page applies. */
  allCount: number
  rows: T[]
  columns: TableColumn<T>[]
  searchFields: (row: T) => (string | null | undefined)[]
  searchLabel: string
  defaultSort: { id: string; desc: boolean }
  rowKey: (row: T) => number
  rowHref: (row: T) => string
  rowName: (row: T) => string
  onEdit: (row: T) => void
  onDelete: (row: T) => void
  /** "No deals yet. Add the first one." and its action (R2.8). */
  empty: { message: string; action: ReactNode }
  /** A filter beside the search box, such as the contacts' status filter. */
  filter?: ReactNode
  /** Clears the page's own filter, along with the search. */
  onClearFilter?: () => void
}

/** The page shown, from 0: the one asked for, or the last page if that's past the end. */
function shownPage(asked: string | null, matchingCount: number): number {
  const index = Math.max(0, Number(asked ?? '1') - 1 || 0)
  return Math.min(index, Math.max(0, Math.ceil(matchingCount / PAGE_SIZE) - 1))
}

export function DataTable<T extends RowData>({
  allCount,
  rows,
  columns,
  searchFields,
  searchLabel,
  defaultSort,
  rowKey,
  rowHref,
  rowName,
  onEdit,
  onDelete,
  empty,
  filter,
  onClearFilter,
}: Props<T>) {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const search = params.get('q') ?? ''
  const sorting = readSort(params.get('sort'), defaultSort)
  // Search covers the fields the section names, not only the columns shown. The table's
  // filter and the page count below both use this, so they always agree.
  const rowMatches = (row: T, text: string) => matchesSearch(searchFields(row), text)
  // A page past the end, as after deleting the only row on the last page, shows the last one.
  const matchingCount = search.trim() ? rows.filter((row) => rowMatches(row, search)).length : rows.length
  const pageIndex = shownPage(params.get('page'), matchingCount)

  const update = (changes: Record<string, string | null>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const [key, value] of Object.entries(changes)) {
          if (value === null || value === '') next.delete(key)
          else next.set(key, value)
        }
        return next
      },
      { replace: true },
    )

  const columnDefs = useMemo<ColumnDef<typeof features, T>[]>(
    () =>
      columns.map((column) => ({
        id: column.id,
        header: column.header,
        accessorFn: (row: T) => column.sortValue(row),
        sortUndefined: 'last',
        sortDescFirst: false,
        sortFn: column.numeric ? 'basic' : 'text',
      })),
    [columns],
  )

  const table = useTable({
    features,
    columns: columnDefs,
    data: rows,
    getRowId: (row: T) => String(rowKey(row)),
    state: { sorting, globalFilter: search, pagination: { pageIndex, pageSize: PAGE_SIZE } },
    onSortingChange: (updater) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater
      const first = next[0]
      update({ sort: first ? `${first.desc ? '-' : ''}${first.id}` : null, page: null })
    },
    onPaginationChange: (updater) => {
      const next = typeof updater === 'function' ? updater({ pageIndex, pageSize: PAGE_SIZE }) : updater
      update({ page: next.pageIndex ? String(next.pageIndex + 1) : null })
    },
    globalFilterFn: (row, _columnId, value) => rowMatches(row.original, String(value)),
    getColumnCanGlobalFilter: (column) => column.id === columns[0]?.id,
    enableSortingRemoval: false,
    enableMultiSort: false,
    autoResetPageIndex: false,
  })

  const shownCount = table.getFilteredRowModel().rows.length
  const pageRows = table.getRowModel().rows
  const pageCount = Math.max(1, Math.ceil(shownCount / PAGE_SIZE))
  const first = shownCount === 0 ? 0 : pageIndex * PAGE_SIZE + 1
  const last = Math.min(shownCount, (pageIndex + 1) * PAGE_SIZE)
  const filtered = Boolean(search.trim()) || rows.length !== allCount

  return (
    <div className="flex min-w-0 flex-none flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-9 w-80 items-center gap-2 rounded-control bg-panel px-3 text-ink-muted focus-within:outline-2 focus-within:outline-info">
          <Search className="size-4 flex-none" aria-hidden="true" />
          <input
            type="search"
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={search}
            onChange={(event) => update({ q: event.target.value, page: null })}
            className="min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-muted"
          />
          {search && (
            <button
              type="button"
              aria-label="Clear the search box"
              className="text-ink-muted hover:text-ink"
              onClick={() => update({ q: null, page: null })}
            >
              <X className="size-4" />
            </button>
          )}
        </label>
        {filter}
      </div>

      <div className="min-w-0 rounded-panel bg-panel px-3 pt-2 pb-3">
        {allCount === 0 ? (
          <EmptyState message={empty.message} action={empty.action} />
        ) : shownCount === 0 ? (
          <EmptyState
            message={search.trim() ? `Nothing matches “${search.trim()}”.` : 'Nothing matches this filter.'}
            action={
              <Button
                variant="quiet"
                onClick={() => {
                  update({ q: null, page: null })
                  onClearFilter?.()
                }}
              >
                {search.trim() ? 'Clear search' : 'Clear filter'}
              </Button>
            }
          />
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[900px] table-fixed border-separate border-spacing-y-0.5 text-body">
              <thead>
                <tr>
                  {table.getHeaderGroups()[0].headers.map((header, index) => {
                    const column = columns[index]
                    const sorted = header.column.getIsSorted()
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none'}
                        className={`h-10 px-3 text-label leading-4 font-semibold text-ink-muted ${column.numeric ? 'text-right' : 'text-left'} ${column.width ?? (column.numeric ? 'w-24' : '')}`}
                      >
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={`inline-flex items-center gap-1 rounded hover:text-ink ${column.numeric ? 'flex-row-reverse' : ''}`}
                        >
                          {column.header}
                          {sorted === 'asc' && <ArrowUp className="size-3.5" aria-hidden="true" />}
                          {sorted === 'desc' && <ArrowDown className="size-3.5" aria-hidden="true" />}
                        </button>
                      </th>
                    )
                  })}
                  <th scope="col" className="w-20">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => {
                  const record = row.original
                  return (
                    <tr
                      key={row.id}
                      onClick={() => navigate(rowHref(record))}
                      className="group h-11 cursor-pointer hover:bg-bg"
                    >
                      {columns.map((column, index) => (
                        <td
                          key={column.id}
                          className={`px-3 first:rounded-l-control ${column.numeric ? 'nums text-right text-number whitespace-nowrap' : ''} ${index === 0 ? 'font-semibold' : ''}`}
                        >
                          {column.numeric ? (
                            (column.cell?.(record) ?? column.sortValue(record) ?? <None />)
                          ) : (
                            // Text that doesn't fit is cut off, with the full text on hover, so rows stay 44px high.
                            <span className="block truncate" title={String(column.sortValue(record) ?? '')}>
                              {column.cell ? column.cell(record) : (column.sortValue(record) ?? <None />)}
                            </span>
                          )}
                        </td>
                      ))}
                      <td
                        className="rounded-r-control px-2 text-right whitespace-nowrap"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <IconButton label={`Edit ${rowName(record)}`} onClick={() => onEdit(record)}>
                          <Pencil />
                        </IconButton>
                        <IconButton
                          label={`Delete ${rowName(record)}`}
                          onClick={() => onDelete(record)}
                          className="hover:text-alert-chip"
                        >
                          <Trash2 />
                        </IconButton>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {allCount > 0 && shownCount > 0 && (
        <div className="flex items-center gap-3 text-label text-ink-muted">
          <span aria-label="Rows shown">
            <span className="nums">
              {first}&ndash;{last}
            </span>{' '}
            of <span className="nums">{shownCount}</span>
            {filtered && (
              <>
                {' '}
                (from <span className="nums">{allCount}</span>)
              </>
            )}
          </span>
          {pageCount > 1 && (
            <span className="ml-auto flex items-center gap-1">
              <IconButton label="Previous page" disabled={pageIndex === 0} onClick={() => table.previousPage()}>
                <ChevronLeft />
              </IconButton>
              <span className="nums">
                Page {pageIndex + 1} of {pageCount}
              </span>
              <IconButton label="Next page" disabled={pageIndex + 1 >= pageCount} onClick={() => table.nextPage()}>
                <ChevronRight />
              </IconButton>
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/** A blank link or field (R1.2). */
export function None() {
  return <span className="text-ink-muted">None</span>
}
