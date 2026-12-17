import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { DataTable, type TableColumn } from './DataTable'

type Row = { id: number; name: string; email: string | null; org: string | null; stage: number; value: number | null }

const STAGES = ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost']

const columns: TableColumn<Row>[] = [
  { id: 'name', header: 'Name', sortValue: (r) => r.name },
  { id: 'org', header: 'Organization', sortValue: (r) => r.org ?? undefined },
  { id: 'stage', header: 'Stage', sortValue: (r) => r.stage, cell: (r) => STAGES[r.stage] },
  { id: 'value', header: 'Value', sortValue: (r) => r.value ?? undefined, numeric: true },
]

function rowsOf(n: number): Row[] {
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    name: `Deal ${String(i + 1).padStart(2, '0')}`,
    email: null,
    org: null,
    stage: i % 6,
    value: (i + 1) * 100,
  }))
}

const SAMPLE: Row[] = [
  { id: 1, name: 'banana', email: 'b@fruit.example', org: 'Zeta', stage: 3, value: 300 },
  { id: 2, name: 'Apple', email: null, org: null, stage: 0, value: null },
  { id: 3, name: 'cherry', email: 'pit@stone.example', org: 'Acme', stage: 5, value: 100 },
  { id: 4, name: 'Date', email: null, org: 'Mid', stage: 1, value: 200 },
]

function Location() {
  const location = useLocation()
  return <output aria-label="address">{location.pathname + location.search}</output>
}

function setup(rows: Row[], { url = '/deals', allCount = rows.length } = {}) {
  const onEdit = vi.fn()
  const onDelete = vi.fn()
  const element = (
    <>
      <DataTable
        allCount={allCount}
        rows={rows}
        columns={columns}
        searchFields={(r) => [r.name, r.email, r.org]}
        searchLabel="Search deals"
        defaultSort={{ id: 'name', desc: false }}
        rowKey={(r) => r.id}
        rowHref={(r) => `/deals/${r.id}`}
        rowName={(r) => r.name}
        onEdit={onEdit}
        onDelete={onDelete}
        empty={{ message: 'No deals yet. Add the first one.', action: <button type="button">Add deal</button> }}
      />
      <Location />
    </>
  )
  const router = createMemoryRouter(
    [
      { path: '/deals', element },
      { path: '/deals/:id', element: <Location /> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
  return { onEdit, onDelete, user: userEvent.setup() }
}

const names = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent)
const url = () => screen.getByLabelText('address').textContent

describe('DataTable', () => {
  it('sorts by name A to Z by default, ignoring case', () => {
    setup(SAMPLE)
    expect(names()).toEqual(['Apple', 'banana', 'cherry', 'Date'])
  })

  it('searches ignoring case, anywhere, and in the extra fields', async () => {
    const { user } = setup(SAMPLE)
    const box = screen.getByRole('searchbox', { name: 'Search deals' })
    await user.type(box, 'AN')
    expect(names()).toEqual(['banana'])
    await user.clear(box)
    await user.type(box, 'stone') // an email
    expect(names()).toEqual(['cherry'])
    await user.clear(box)
    await user.type(box, 'acme') // an organization
    expect(names()).toEqual(['cherry'])
  })

  it('sorts up, then down, and a third click does not clear it', async () => {
    const { user } = setup(SAMPLE)
    const heading = screen.getByRole('button', { name: 'Value' })
    await user.click(heading)
    expect(names()).toEqual(['cherry', 'Date', 'banana', 'Apple'])
    await user.click(heading)
    expect(names()).toEqual(['banana', 'Date', 'cherry', 'Apple'])
    await user.click(heading)
    expect(names()).toEqual(['cherry', 'Date', 'banana', 'Apple'])
    expect(screen.getByRole('columnheader', { name: /Value/ })).toHaveAttribute('aria-sort', 'ascending')
  })

  it('puts blanks last in both directions', async () => {
    const { user } = setup(SAMPLE)
    const heading = screen.getByRole('button', { name: 'Organization' })
    await user.click(heading)
    expect(names()).toEqual(['cherry', 'Date', 'banana', 'Apple'])
    await user.click(heading)
    expect(names()).toEqual(['banana', 'Date', 'cherry', 'Apple'])
  })

  it('sorts stage in pipeline order, not by name', async () => {
    const { user } = setup(SAMPLE)
    await user.click(screen.getByRole('button', { name: 'Stage' }))
    expect(names()).toEqual(['Apple', 'Date', 'banana', 'cherry']) // New, Qualified, Negotiation, Lost
  })

  it('shows 25 rows a page, with the total, and pages through', async () => {
    const { user } = setup(rowsOf(60))
    expect(names()).toHaveLength(25)
    expect(screen.getByLabelText('Rows shown')).toHaveTextContent('1–25 of 60')
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(names()[0]).toBe('Deal 26')
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(names()).toHaveLength(10)
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()
  })

  it('shows the last page when the address names a page past the end, as after deleting its only row', () => {
    setup(rowsOf(25), { url: '/deals?page=2' })
    expect(names()).toHaveLength(25)
    expect(screen.getByLabelText('Rows shown')).toHaveTextContent('1–25 of 25')
  })

  it('searches and sorts every row, not just the page', async () => {
    const { user } = setup(rowsOf(60))
    await user.click(screen.getByRole('button', { name: 'Value' }))
    await user.click(screen.getByRole('button', { name: 'Value' }))
    expect(names()[0]).toBe('Deal 60')
    await user.type(screen.getByRole('searchbox'), '59')
    expect(names()).toEqual(['Deal 59'])
  })

  it('writes the view to the address', async () => {
    const { user } = setup(rowsOf(60))
    await user.click(screen.getByRole('button', { name: 'Value' }))
    await user.click(screen.getByRole('button', { name: 'Value' }))
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(url()).toBe('/deals?sort=-value&page=2')
    await user.type(screen.getByRole('searchbox'), 'Deal')
    expect(url()).toBe('/deals?sort=-value&q=Deal')
  })

  it('reads the view from the address', () => {
    setup(rowsOf(60), { url: '/deals?q=deal&sort=-value&page=2' })
    expect(screen.getByRole('searchbox')).toHaveValue('deal')
    expect(names()[0]).toBe('Deal 35')
  })

  it('opens the record on a row click, with labelled Edit and Delete buttons that do not', async () => {
    const { user, onEdit, onDelete } = setup(SAMPLE)
    await user.click(screen.getByRole('button', { name: 'Edit banana' }))
    expect(onEdit).toHaveBeenCalledWith(SAMPLE[0])
    await user.click(screen.getByRole('button', { name: 'Delete banana' }))
    expect(onDelete).toHaveBeenCalledWith(SAMPLE[0])
    expect(url()).toBe('/deals')
    await user.click(screen.getByText('Date'))
    expect(url()).toBe('/deals/4')
  })

  it('shows a blank as None', () => {
    setup(SAMPLE)
    const apple = screen.getAllByRole('row').find((row) => row.textContent?.startsWith('Apple'))!
    expect(within(apple).getAllByText('None')).toHaveLength(2)
  })

  it('invites the first record when there are none', () => {
    setup([])
    expect(screen.getByText('No deals yet. Add the first one.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add deal' })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('says when a search matches nothing, and offers to clear it', async () => {
    const { user } = setup(SAMPLE)
    await user.type(screen.getByRole('searchbox'), 'zzz')
    expect(screen.getByText('Nothing matches “zzz”.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(names()).toHaveLength(4)
    expect(url()).toBe('/deals')
  })
})
