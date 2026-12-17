// A stand-in for the backend's JSON API, and the whole app drawn at an address, for tests of
// screens. Each test gives the replies it needs; anything else answers 404.

import { QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { toast, Toaster } from 'sonner'
import { afterEach, vi } from 'vitest'
import { appRoutes } from '../App'
import type { Board, Card } from '../crm/deals'
import type { Contact, Dashboard, Deal, Meta, OrganizationRow, StageKey } from '../crm/queries'
import { crmNav, crmRoutes } from '../crm/routes'
import { createQueryClient } from '../lib/api'

/** A reply: a status and a JSON body. A function works it out from the request. */
type ReplyBody = { status?: number; body?: unknown }
export type Reply = ReplyBody | ((request: FakeRequest) => ReplyBody | Promise<ReplyBody>)
export type FakeRequest = { method: string; path: string; body: unknown }

// sonner keeps its toasts between renders, so one test's toast would show in the next.
afterEach(() => toast.dismiss())

const STAMP = '2026-12-01T10:00:00Z'

export const META: Meta = {
  stages: [
    { key: 'new', label: 'New', probability: 5, is_open: true },
    { key: 'qualified', label: 'Qualified', probability: 20, is_open: true },
    { key: 'proposal', label: 'Proposal', probability: 40, is_open: true },
    { key: 'negotiation', label: 'Negotiation', probability: 70, is_open: true },
    { key: 'won', label: 'Won', probability: 100, is_open: false },
    { key: 'lost', label: 'Lost', probability: 0, is_open: false },
  ],
  statuses: ['lead', 'qualified', 'customer'],
  activity_types: ['note', 'call', 'email'],
  industries: ['Software', 'Retail'],
}

export const organization = (extra: Partial<OrganizationRow> = {}): OrganizationRow => ({
  id: 1,
  name: 'Acme Corp',
  website: 'https://acme.example.com/',
  industry: 'Software',
  notes: 'Long-time partner',
  created_at: STAMP,
  updated_at: STAMP,
  contact_count: 1,
  open_deal_count: 1,
  open_value: 12500,
  ...extra,
})

export const contact = (extra: Partial<Contact> = {}): Contact => ({
  id: 2,
  name: 'Ana Ruiz',
  email: 'ana@acme.example.com',
  phone: '555-0100',
  job_title: 'Buyer',
  status: 'lead',
  organization_id: 1,
  organization_name: 'Acme Corp',
  created_at: STAMP,
  updated_at: STAMP,
  ...extra,
})

export const deal = (extra: Partial<Deal> = {}): Deal => ({
  id: 3,
  name: 'Website rebuild',
  stage: 'proposal',
  value: 12500,
  probability: 40,
  expected_revenue: 5000,
  close_date: '2027-01-15',
  is_late: false,
  position: 1,
  organization_id: 1,
  organization_name: 'Acme Corp',
  main_contact_id: 2,
  main_contact_name: 'Ana Ruiz',
  created_at: STAMP,
  updated_at: STAMP,
  ...extra,
})

const STAGE_KEYS: StageKey[] = ['new', 'qualified', 'proposal', 'negotiation', 'won', 'lost']

export function board(cards: Card[] = [deal()]): Board {
  const columns = STAGE_KEYS.map((stage) => {
    const inStage = cards.filter((c) => c.stage === stage)
    const isOpen = stage !== 'won' && stage !== 'lost'
    return {
      stage,
      label: META.stages.find((s) => s.key === stage)!.label,
      is_open: isOpen,
      count: inStage.length,
      value: inStage.reduce((sum, c) => sum + c.value, 0),
      expected_revenue: isOpen ? inStage.reduce((sum, c) => sum + c.expected_revenue, 0) : null,
      deals: inStage,
    }
  })
  const open = cards.filter((c) => c.stage !== 'won' && c.stage !== 'lost')
  return {
    columns,
    totals: {
      count: open.length,
      value: open.reduce((sum, c) => sum + c.value, 0),
      expected_revenue: open.reduce((sum, c) => sum + c.expected_revenue, 0),
      late_count: open.filter((c) => c.is_late).length,
    },
    closed_since: '2026-09-17',
  }
}

export function dashboard(extra: Partial<Dashboard> = {}): Dashboard {
  return {
    range: { key: '6m', label: 'Last 6 months', start: '2026-07-01', end: '2026-12-31' },
    today: '2026-12-16',
    revenue: { revenue: 48000, won_count: 3, lost_count: 1 },
    monthly: [
      { month: '2026-11', revenue: 20000, won: 1, lost: 1, current: false },
      { month: '2026-12', revenue: 28000, won: 2, lost: 0, current: true },
    ],
    pipeline: {
      value: 12500,
      count: 1,
      expected_revenue: 5000,
      expected_share: 0.4,
      late_count: 0,
      stages: [
        { stage: 'new', label: 'New', value: 0, count: 0 },
        { stage: 'qualified', label: 'Qualified', value: 0, count: 0 },
        { stage: 'proposal', label: 'Proposal', value: 12500, count: 1 },
        { stage: 'negotiation', label: 'Negotiation', value: 0, count: 0 },
      ],
    },
    funnel: [
      { stage: 'new', label: 'New', value: 12500, count: 1, share_of_previous: null },
      { stage: 'proposal', label: 'Proposal', value: 12500, count: 1, share_of_previous: 1 },
    ],
    follow_ups: {
      overdue: [],
      today: [],
      upcoming: [],
      later_count: 0,
      overdue_count: 0,
      upcoming_count: 0,
    },
    recent: [],
    ...extra,
  }
}

const EMPTY_TIMELINE = { entries: [], has_more: false }

/** Every request the app sent, as "GET /organizations". */
export const requests: FakeRequest[] = []

/** The reply given for a request, with the query string or without, or a default one. */
function findReply(replies: Record<string, Reply>, method: string, full: string): Reply | undefined {
  const path = full.split('?')[0]
  const keys = [`${method} ${full}`, `${method} ${path}`, ...(method === 'GET' ? [full, path] : [])]
  const given = keys.map((key) => replies[key]).find((reply) => reply !== undefined)
  if (given) return given
  if (path === '/meta') return { body: META }
  if (path.endsWith('/timeline')) return { body: EMPTY_TIMELINE }
  return undefined
}

/**
 * Stubs fetch. Replies are keyed "GET /organizations/1"; a key without a method matches GET.
 * The query string is left out of the key, except where a key gives one. /meta and every
 * timeline answer by default.
 */
export function fakeApi(replies: Record<string, Reply>) {
  requests.length = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const full = url.replace(/^\/api/, '')
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      const request = { method, path: full, body }
      requests.push(request)
      const reply = findReply(replies, method, full) ?? { status: 404, body: { detail: 'Not found.' } }
      const { status = 200, body: replyBody = null } = typeof reply === 'function' ? await reply(request) : reply
      if (status === 204) return new Response(null, { status })
      return new Response(JSON.stringify(replyBody), { status, headers: { 'Content-Type': 'application/json' } })
    }),
  )
}

/** The whole app, with its shell and search, at an address. */
export function renderApp(address: string) {
  const router = createMemoryRouter(appRoutes(crmRoutes, crmNav), { initialEntries: [address] })
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
      <Toaster />
    </QueryClientProvider>,
  )
  return { router, user: userEvent.setup() }
}

export const sent = (method: string, path: string) => requests.filter((r) => r.method === method && r.path === path)
