// The pipeline (spec R5.7 to R5.13, D4.4): the summary strip, then the board. The board shows
// the server's board with every pending move applied, so the figures change the moment a
// card lands (R5.10), and the server's board replaces that guess once the moves settle.

import { Plus } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { PageHeader } from '../../components/PageHeader'
import { QueryState } from '../../components/QueryState'
import { money } from '../../lib/format'
import { useToday } from '../../lib/useToday'
import { Board } from '../board/Board'
import { applyMoves, STAGE, type Board as BoardData, type Card, type PendingMove } from '../deals'
import { DealForm } from '../forms/DealForm'
import { useMoveDeal, usePipeline, type Moved, type StageKey } from '../queries'
import { StageBand } from '../StageBand'
import { dealSavedMessage } from './DealsPage'

/** What a drop on Won or Lost changed besides the stage (R5.11). */
export function movedMessage(moved: Moved): string | null {
  if (!moved.stage_changed || (moved.stage !== 'won' && moved.stage !== 'lost')) return null
  const parts = [`Marked as ${STAGE[moved.stage].label}.`]
  if (moved.close_date_set) parts.push('Close date set to today.')
  if (moved.new_customer) parts.push(`${moved.new_customer.name} is now a customer.`)
  return parts.join(' ')
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function Figure({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="min-w-0">
      <div className="text-small font-semibold text-ink-muted">{label}</div>
      <div className="nums truncate text-figure font-medium">{value}</div>
      <div className="truncate text-small text-ink-muted">{sub}</div>
    </div>
  )
}

function Summary({ board }: { board: BoardData }) {
  const open = board.columns.filter((c) => c.is_open)
  return (
    <section
      aria-label="Pipeline summary"
      className="mb-3 grid flex-none grid-cols-[200px_200px_minmax(0,1fr)] items-center gap-5 rounded-panel bg-panel px-5 py-3.5 max-xl:grid-cols-2"
    >
      <Figure
        label="Open pipeline"
        value={money(board.totals.value)}
        sub={plural(board.totals.count, 'open deal', 'open deals')}
      />
      <Figure
        label="Expected revenue"
        value={money(board.totals.expected_revenue)}
        sub={plural(board.totals.late_count, 'deal running late', 'deals running late')}
      />
      {/* Below 1280px the band takes a row of its own, so the strip never runs wider than the page. */}
      <div className="min-w-0 max-xl:col-span-2">
        <StageBand stages={open.map((c) => ({ stage: c.stage, value: c.value, count: c.count }))} />
      </div>
    </section>
  )
}

export function PipelinePage() {
  const navigate = useNavigate()
  const today = useToday()
  const pipeline = usePipeline()
  const { move, moves } = useMoveDeal(pipeline.data?.startedAt)
  const [adding, setAdding] = useState<StageKey | null>(null)

  const shown = useMemo(
    () => (pipeline.data ? { ...pipeline.data, board: applyMoves(pipeline.data.board, moves, today) } : undefined),
    [pipeline.data, moves, today],
  )

  const onMove = useCallback(
    (next: PendingMove, card: Card) => {
      move(next).then(
        (moved) => {
          const message = movedMessage(moved)
          if (message) toast.success(message)
        },
        () => toast.error(`Couldn't move ${card.name}, so it's back where it was. Try again.`),
      )
    },
    [move],
  )
  const onOpen = useCallback((id: number) => navigate(`/deals/${id}`), [navigate])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Pipeline"
        actions={
          <Button icon={<Plus />} onClick={() => setAdding('new')}>
            Add deal
          </Button>
        }
      />
      <QueryState
        query={{ data: shown, isError: pipeline.isError, isFetching: pipeline.isFetching, refetch: pipeline.refetch }}
      >
        {({ board }) => (
          <>
            <Summary board={board} />
            {/* An empty board invites the first deal (R10.3); each column's "+" still works too. */}
            {board.columns.every((c) => c.deals.length === 0) && (
              <div className="mb-3 flex flex-none items-center gap-4 rounded-panel bg-panel px-5 py-3">
                <p className="m-0 font-serif text-greeting">No deals yet. Add the first one.</p>
                <Button icon={<Plus />} onClick={() => setAdding('new')}>
                  Add deal
                </Button>
              </div>
            )}
            <Board board={board} onMove={onMove} onAdd={setAdding} onOpen={onOpen} />
          </>
        )}
      </QueryState>

      <Dialog
        open={adding !== null}
        onOpenChange={(open) => !open && setAdding(null)}
        title={adding ? `Add deal at ${STAGE[adding].label}` : 'Add deal'}
        width={600}
      >
        {adding && (
          <DealForm
            initial={{ stage: adding }}
            onCancel={() => setAdding(null)}
            onSaved={(saved) => {
              setAdding(null)
              toast.success(dealSavedMessage(saved))
            }}
          />
        )}
      </Dialog>
    </div>
  )
}
