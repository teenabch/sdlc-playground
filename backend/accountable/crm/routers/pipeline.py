"""The pipeline board: GET /pipeline and POST /deals/{id}/move (spec R5.7 to R5.11).

The four open columns hold every open deal. Won and Lost hold the deals whose close date
falls in the 30 days ending today, and stay out of the board's totals.
"""

from datetime import date, timedelta

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import and_, or_

from accountable.crm import rules
from accountable.crm.routers.deals import deal_query, get_deal, saved, to_deal
from accountable.crm.schemas import Deal, DealSaved, FieldErrors
from accountable.crm.tables import StageKey, deals
from accountable.deps import Conn, Now, Today

router = APIRouter()
CLOSED_COLUMN_DAYS = 30


class Move(BaseModel):
    stage: StageKey
    after_id: int | None = None


class Moved(DealSaved):
    stage_changed: bool
    close_date_set: bool


def closed_window(today: date) -> date:
    """The first day of the 30 days ending today."""
    return today - timedelta(days=CLOSED_COLUMN_DAYS - 1)


def board_column(stage: rules.Stage, cards: list[Deal]) -> dict:
    """One column of the board: its stage, its cards and their figures.

    Args:
        stage: the column's stage.
        cards: the column's deals, in board order.

    Returns:
        The column as the reply holds it. Closed columns have no expected revenue.
    """
    return {
        "stage": stage.key,
        "label": stage.label,
        "is_open": stage.is_open,
        "count": len(cards),
        "value": sum(card.value for card in cards),
        "expected_revenue": sum(card.expected_revenue for card in cards) if stage.is_open else None,
        "deals": [card.model_dump(mode="json") for card in cards],
    }


@router.get("/pipeline")
def read_pipeline(conn: Conn, today: Today) -> dict:
    query = (
        deal_query()
        .where(
            or_(
                deals.c.stage.in_(rules.OPEN_STAGES),
                and_(deals.c.stage.in_(rules.CLOSED_STAGES), deals.c.close_date.between(closed_window(today), today)),
            )
        )
        .order_by(None)
        .order_by(deals.c.position, deals.c.id)
    )
    by_stage: dict[str, list[Deal]] = {stage.key: [] for stage in rules.STAGES}
    for row in conn.execute(query):
        by_stage[row.stage].append(to_deal(row, today))

    columns = [board_column(stage, by_stage[stage.key]) for stage in rules.STAGES]
    open_cards = [card for stage in rules.STAGES if stage.is_open for card in by_stage[stage.key]]
    return {
        "columns": columns,
        "totals": {
            "count": len(open_cards),
            "value": sum(card.value for card in open_cards),
            "expected_revenue": sum(card.expected_revenue for card in open_cards),
            "late_count": sum(card.is_late for card in open_cards),
        },
        "closed_since": closed_window(today).isoformat(),
    }


@router.post("/deals/{deal_id}/move")
def move_deal(deal_id: int, body: Move, conn: Conn, today: Today, now: Now) -> Moved:
    """A drop on the board: a stage change, a new place in a column, or both."""
    get_deal(conn, deal_id, today)
    try:
        result = rules.move_deal(conn, deal_id, body.stage, body.after_id, at=now)
    except ValueError as exc:
        raise FieldErrors({"after_id": str(exc)}) from exc
    return Moved(
        **saved(conn, deal_id, today, result.new_customer).model_dump(),
        stage_changed=result.changed,
        close_date_set=result.close_date_set,
    )
