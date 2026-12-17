// The CRM's API types and TanStack Query hooks. Every write invalidates every query, so
// each screen shows the server's figures after a change (spec D8).

import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import type { Board, PendingMove } from './deals'

export type StageKey = 'new' | 'qualified' | 'proposal' | 'negotiation' | 'won' | 'lost'
export type Status = 'lead' | 'qualified' | 'customer'
export type ActivityType = 'note' | 'call' | 'email'
export type Ref = { id: number; name: string }

export type Meta = {
  stages: { key: StageKey; label: string; probability: number; is_open: boolean }[]
  statuses: Status[]
  activity_types: ActivityType[]
  industries: string[]
}

export type Organization = {
  id: number
  name: string
  website: string | null
  industry: string | null
  notes: string | null
  created_at: string
  updated_at: string
}
export type OrganizationRow = Organization & { contact_count: number; open_deal_count: number; open_value: number }

export type Contact = {
  id: number
  name: string
  email: string | null
  phone: string | null
  job_title: string | null
  status: Status
  organization_id: number | null
  organization_name: string | null
  created_at: string
  updated_at: string
}

export type Deal = {
  id: number
  name: string
  stage: StageKey
  value: number
  probability: number
  expected_revenue: number
  close_date: string
  is_late: boolean
  position: number
  organization_id: number | null
  organization_name: string | null
  main_contact_id: number | null
  main_contact_name: string | null
  created_at: string
  updated_at: string
}
export type DealSaved = Deal & { new_customer: Ref | null }
/** A board move's reply: the deal, and what else changed (R5.11). */
export type Moved = DealSaved & { stage_changed: boolean; close_date_set: boolean }

export type OrganizationDetail = Organization & { contacts: Contact[]; deals: Deal[] }
export type ContactDetail = Contact & { deals: Deal[] }

export type Activity = {
  id: number
  type: ActivityType
  description: string
  occurred_at: string
  follow_up_date: string | null
  follow_up_done: boolean
  contact_id: number | null
  deal_id: number | null
}

export type ActivityInput = {
  type: ActivityType
  description: string
  /** Null logs a new activity at the moment it's saved. Left out, an edit keeps the stored time. */
  occurred_at?: string | null
  follow_up_date: string | null
  contact_id?: number | null
  deal_id?: number | null
}

/** One entry of a timeline: an activity, or a stage change, which can't be edited. */
export type TimelineEntry = {
  kind: 'activity' | 'stage_change'
  id: number
  at: string
  type: ActivityType | 'stage_change'
  description: string
  contact: Ref | null
  deal: Ref | null
  follow_up_date?: string | null
  follow_up_done?: boolean
  from_stage?: StageKey
  to_stage?: StageKey
}
export type TimelinePage = { entries: TimelineEntry[]; has_more: boolean }

export type OrganizationInput = { name: string; website: string | null; industry: string | null; notes: string | null }
export type ContactInput = {
  name: string
  email: string | null
  phone: string | null
  job_title: string | null
  status: Status
  organization_id: number | null
}
export type DealInput = {
  name: string
  organization_id: number | null
  main_contact_id: number | null
  stage: StageKey
  value: number
  probability: number
  close_date: string
}

export type OrganizationImpact = { contacts: number; deals: number }
export type ContactImpact = { deals: number; activities: number }
export type DealImpact = { timeline_entries: number; won: boolean; value: number }

export const keys = {
  meta: ['meta'] as const,
  organizations: ['organizations'] as const,
  organization: (id: number) => ['organizations', id] as const,
  contacts: ['contacts'] as const,
  contact: (id: number) => ['contacts', id] as const,
  deals: ['deals'] as const,
  pipeline: ['pipeline'] as const,
  dashboard: (range: RangeKey) => ['dashboard', range] as const,
  search: (text: string) => ['search', text] as const,
  deal: (id: number) => ['deals', id] as const,
  impact: (kind: RecordKind, id: number) => ['delete-impact', kind, id] as const,
  // Under the record's own key, so deleting the record stops its timeline being read again.
  timeline: (kind: RecordKind, id: number) => [kind, id, 'timeline'] as const,
}

export type RecordKind = 'organizations' | 'contacts' | 'deals'

function useRead<T>(queryKey: QueryKey, path: string, enabled = true) {
  return useQuery({ queryKey, queryFn: ({ signal }) => api<T>(path, { signal }), enabled })
}

export const useMeta = () => useRead<Meta>(keys.meta, '/meta')
export const useOrganizations = (enabled = true) =>
  useRead<OrganizationRow[]>(keys.organizations, '/organizations', enabled)
export const useOrganization = (id: number) =>
  useRead<OrganizationDetail>(keys.organization(id), `/organizations/${id}`)
export const useContacts = (enabled = true) => useRead<Contact[]>(keys.contacts, '/contacts', enabled)
export const useContact = (id: number) => useRead<ContactDetail>(keys.contact(id), `/contacts/${id}`)
export const useDeals = () => useRead<Deal[]>(keys.deals, '/deals')
export const useDeal = (id: number) => useRead<Deal>(keys.deal(id), `/deals/${id}`)

export const TIMELINE_PAGE = 50

/** A record's timeline, 50 entries at a time, newest first (R3.5). */
export function useTimeline(kind: RecordKind, id: number) {
  return useInfiniteQuery({
    queryKey: keys.timeline(kind, id),
    queryFn: ({ pageParam, signal }) =>
      api<TimelinePage>(`/${kind}/${id}/timeline?limit=${TIMELINE_PAGE}&offset=${pageParam}`, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last, _all, offset) => (last.has_more ? offset + TIMELINE_PAGE : undefined),
  })
}

/** The counts a delete dialog shows. Read fresh each time the dialog opens. */
export function useDeleteImpact<T>(kind: RecordKind, id: number | null) {
  return useQuery({
    queryKey: keys.impact(kind, id ?? 0),
    queryFn: ({ signal }) => api<T>(`/${kind}/${id}/delete-impact`, { signal }),
    enabled: id !== null,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
}

// Delete counts are read fresh each time a dialog opens, so a refresh leaves them alone.
const refreshable = (query: { queryKey: QueryKey }) => query.queryKey[0] !== 'delete-impact'

/** A write that refreshes every screen once it settles. */
export function useWrite<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    onSettled: () => client.invalidateQueries({ predicate: refreshable }),
  })
}

/**
 * A delete, then every screen refreshes, except the deleted record's own reads. Asking for a
 * record that no longer exists would only log a 404. (Removing those queries instead would
 * make a screen still showing them fetch them again.)
 */
export function useDeleteRecord() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: deleteRecord,
    onSettled: (_result, _error, { kind, id }) =>
      client.invalidateQueries({
        predicate: (query) => refreshable(query) && !(query.queryKey[0] === kind && query.queryKey[1] === id),
      }),
  })
}

export const saveOrganization = ({ id, values }: { id?: number; values: OrganizationInput }) =>
  id
    ? api<Organization>(`/organizations/${id}`, { method: 'PATCH', body: values })
    : api<Organization>('/organizations', { method: 'POST', body: values })

export const saveContact = ({ id, values }: { id?: number; values: ContactInput }) =>
  id
    ? api<Contact>(`/contacts/${id}`, { method: 'PATCH', body: values })
    : api<Contact>('/contacts', { method: 'POST', body: values })

export const saveDeal = ({ id, values }: { id?: number; values: DealInput }) =>
  id
    ? api<DealSaved>(`/deals/${id}`, { method: 'PATCH', body: values })
    : api<DealSaved>('/deals', { method: 'POST', body: values })

export const deleteRecord = ({ kind, id }: { kind: RecordKind | 'activities'; id: number }) =>
  api<void>(`/${kind}/${id}`, { method: 'DELETE' })

export const saveActivity = ({ id, values }: { id?: number; values: ActivityInput }) =>
  id
    ? api<Activity>(`/activities/${id}`, { method: 'PATCH', body: values })
    : api<Activity>('/activities', { method: 'POST', body: values })

/**
 * Marks a follow-up done or undone. The tick shows at once from the mutation's variables, and
 * the mutation stays pending until the screens have refreshed, so the box never flickers back.
 * If the server refuses, the box shows the old state again (R11.5); the caller says so.
 */
export function useFollowUpTick() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, done }: { id: number; done: boolean }) =>
      api<Activity>(`/activities/${id}`, { method: 'PATCH', body: { follow_up_done: done } }),
    onSettled: () => client.invalidateQueries({ predicate: refreshable }),
  })
}

/** The board as the server has it, with when that read started (see useMoveDeal). */
export type PipelineRead = { board: Board; startedAt: number }

export function usePipeline() {
  return useQuery({
    queryKey: keys.pipeline,
    queryFn: async ({ signal }): Promise<PipelineRead> => {
      const startedAt = performance.now()
      return { board: await api<Board>('/pipeline', { signal }), startedAt }
    },
  })
}

type TrackedMove = { key: number; move: PendingMove; savedAt: number | null }

/** True while a move is drawn: not saved yet, or saved after the last read started. */
const stillNeeded = (t: TrackedMove, lastRead: number | undefined) =>
  t.savedAt === null || lastRead === undefined || t.savedAt > lastRead

/**
 * Card moves (R5.10, plan risk 4). Moves share one mutation scope, so they're sent one at a
 * time, in order. Reads of the board and the deals are cancelled before each move, so an
 * older reply can't overwrite it.
 *
 * `moves` is what the board draws on top of the server's board: every move still on its
 * way, and every saved move the last read may have missed because it started before the
 * save. A refused move drops out, so its card goes back without undoing any other.
 */
export function useMoveDeal(lastRead: number | undefined) {
  const client = useQueryClient()
  const [tracked, setTracked] = useState<TrackedMove[]>([])
  const counter = useRef(0)
  const lastReadRef = useRef(lastRead)
  useEffect(() => {
    lastReadRef.current = lastRead
  })
  const mutation = useMutation({
    scope: { id: 'board-moves' },
    mutationFn: async (move: PendingMove) => {
      const moved = await api<Moved>(`/deals/${move.dealId}/move`, {
        method: 'POST',
        body: { stage: move.stage, after_id: move.afterId },
      })
      return { moved, savedAt: performance.now() }
    },
    onMutate: () =>
      Promise.all([client.cancelQueries({ queryKey: keys.pipeline }), client.cancelQueries({ queryKey: keys.deals })]),
    onSettled: () => void client.invalidateQueries({ predicate: refreshable }),
  })
  const { mutateAsync } = mutation

  const move = useCallback(
    async (next: PendingMove): Promise<Moved> => {
      const key = ++counter.current
      // Moves the last read already includes are dropped as the next one starts.
      setTracked((list) => [
        ...list.filter((t) => stillNeeded(t, lastReadRef.current)),
        { key, move: next, savedAt: null },
      ])
      try {
        const { moved, savedAt } = await mutateAsync(next)
        setTracked((list) => list.map((t) => (t.key === key ? { ...t, savedAt } : t)))
        return moved
      } catch (error) {
        setTracked((list) => list.filter((t) => t.key !== key))
        throw error
      }
    },
    [mutateAsync],
  )

  const moves = useMemo(() => tracked.filter((t) => stillNeeded(t, lastRead)).map((t) => t.move), [tracked, lastRead])
  return { move, moves }
}

export type RangeKey = '3m' | '6m' | '12m' | 'ytd'

export type FollowUpItem = {
  id: number
  type: ActivityType
  description: string
  follow_up_date: string
  days_late: number
  contact: Ref | null
  deal: Ref | null
}

/** GET /dashboard: every figure on the dashboard, worked out by the server (R6.9). */
export type Dashboard = {
  range: { key: RangeKey; label: string; start: string; end: string }
  today: string
  revenue: { revenue: number; won_count: number; lost_count: number }
  monthly: { month: string; revenue: number; won: number; lost: number; current: boolean }[]
  pipeline: {
    value: number
    count: number
    expected_revenue: number
    expected_share: number
    late_count: number
    stages: { stage: StageKey; label: string; value: number; count: number }[]
  }
  funnel: { stage: StageKey; label: string; value: number; count: number; share_of_previous: number | null }[]
  follow_ups: {
    overdue: FollowUpItem[]
    today: FollowUpItem[]
    upcoming: FollowUpItem[]
    later_count: number
    overdue_count: number
    upcoming_count: number
  }
  recent: TimelineEntry[]
}

/** The dashboard for a range. A new range keeps the old figures showing, faded, until it arrives. */
export function useDashboard(range: RangeKey) {
  return useQuery({
    queryKey: keys.dashboard(range),
    queryFn: ({ signal }) => api<Dashboard>(`/dashboard?range=${range}`, { signal }),
    placeholderData: keepPreviousData,
  })
}

/** GET /search: up to 5 of each kind of record, matching by name (R7.2). */
export type SearchResults = {
  organizations: { id: number; name: string; industry: string | null }[]
  contacts: { id: number; name: string; email: string | null; organization_name: string | null }[]
  deals: { id: number; name: string; stage: StageKey; organization_name: string | null }[]
}

/** The top bar's search. While the next results load, the last ones stay, so the list doesn't flicker. */
export function useSearch(text: string) {
  return useQuery({
    queryKey: keys.search(text),
    queryFn: ({ signal }) => api<SearchResults>(`/search?q=${encodeURIComponent(text)}`, { signal }),
    enabled: text !== '',
    placeholderData: keepPreviousData,
  })
}
