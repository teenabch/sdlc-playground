"""The CRM's business rules: stages, lateness, expected revenue, adding a deal, changing its
stage, and its place in a column.

Every function takes the time or date as an argument, so tests and the sample data can fix
it. Times passed in are timezone-aware; "today" is their date on this computer's clock
(spec: "Today is the computer's local date"). Times are stored in UTC without a zone.
"""

from collections.abc import Sequence
from datetime import UTC, date, datetime
from typing import NamedTuple

from sqlalchemy import Connection, Row, func, insert, select, update

from accountable.crm.tables import contacts, deals, stage_changes


class Stage(NamedTuple):
    key: str
    label: str
    probability: int
    is_open: bool


STAGES: tuple[Stage, ...] = (
    Stage("new", "New", 5, True),
    Stage("qualified", "Qualified", 20, True),
    Stage("proposal", "Proposal", 40, True),
    Stage("negotiation", "Negotiation", 70, True),
    Stage("won", "Won", 100, False),
    Stage("lost", "Lost", 0, False),
)
STAGE_BY_KEY = {stage.key: stage for stage in STAGES}
OPEN_STAGES = tuple(stage.key for stage in STAGES if stage.is_open)
CLOSED_STAGES = ("won", "lost")

# Below this gap between two cards, the column is renumbered before a drop between them.
MIN_POSITION_GAP = 1e-6


def usual_probability(stage: str) -> int:
    return STAGE_BY_KEY[stage].probability


def is_open(stage: str) -> bool:
    return STAGE_BY_KEY[stage].is_open


def expected_revenue(value: int, probability: int) -> int:
    """Value times probability, to the nearest dollar, halves rounding up.

    Whole-number arithmetic: Python's round() rounds halves to even, and floats make it
    worse (plan risk 9). The frontend does the same, against the same shared cases.
    """
    return (value * probability + 50) // 100


def is_late(deal, today: date) -> bool:
    """An open deal whose close date is before today. Due today isn't late."""
    return is_open(deal.stage) and deal.close_date < today


def local_date(at: datetime) -> date:
    return at.astimezone().date()


def to_stored(at: datetime) -> datetime:
    """A timezone-aware time as stored: UTC, without a zone."""
    return at.astimezone(UTC).replace(tzinfo=None)


class StageChange(NamedTuple):
    """What a stage change did, so the board can say what else changed (R5.11)."""

    changed: bool
    from_stage: str
    to_stage: str
    probability: int
    close_date: date
    close_date_set: bool
    new_customer: dict | None  # {"id", "name"} of a main contact made a customer


def _closed_fields(stage: str, close_date: date | None, today: date) -> dict:
    """Won and Lost: fixed probability, and today's date unless a past date was given."""
    kept = close_date is not None and close_date <= today
    return {"probability": usual_probability(stage), "close_date": close_date if kept else today}


def _make_customer(conn: Connection, contact_id: int | None, at: datetime) -> dict | None:
    if contact_id is None:
        return None
    contact = conn.execute(
        select(contacts.c.id, contacts.c.name, contacts.c.status).where(contacts.c.id == contact_id)
    ).one_or_none()
    if contact is None or contact.status == "customer":
        return None
    conn.execute(
        update(contacts).where(contacts.c.id == contact_id).values(status="customer", updated_at=to_stored(at))
    )
    return {"id": contact.id, "name": contact.name}


def create_deal(
    conn: Connection,
    *,
    at: datetime,
    name: str,
    stage: str,
    value: int,
    close_date: date | None,
    probability: int | None = None,
    organization_id: int | None = None,
    main_contact_id: int | None = None,
) -> tuple[int, dict | None]:
    """Adds a deal at the top of its column. Returns its id and any contact made a customer.

    Added straight into Won or Lost, it gets that stage's probability and today's date (or
    the past date given), and at Won its main contact becomes a customer. It gets no
    stage-change entry, because nothing moved.
    """
    today = local_date(at)
    with conn.begin_nested():
        if is_open(stage):
            fields = {
                "probability": usual_probability(stage) if probability is None else probability,
                "close_date": close_date,
            }
        else:
            fields = _closed_fields(stage, close_date, today)
        stored = to_stored(at)
        deal_id = conn.execute(
            insert(deals)
            .values(
                name=name,
                stage=stage,
                value=value,
                position=_top_position(conn, stage),
                organization_id=organization_id,
                main_contact_id=main_contact_id,
                created_at=stored,
                updated_at=stored,
                **fields,
            )
            .returning(deals.c.id)
        ).scalar_one()
        new_customer = _make_customer(conn, main_contact_id, at) if stage == "won" else None
    return deal_id, new_customer


def change_stage(
    conn: Connection,
    deal_id: int,
    new_stage: str,
    *,
    at: datetime,
    probability: int | None = None,
    close_date: date | None = None,
    after_id: int | None = None,
) -> StageChange:
    """Moves a deal to another stage (spec R5.2, D6 steps 1 to 5), all or nothing.

    1. Adds the stage-change entry.
    2. Sets the new stage's usual probability, unless one was given for an open stage.
    3. On Won or Lost, sets the close date to today, unless a date was given that isn't in
       the future.
    4. On Won, makes the main contact a customer, if there is one.
    5. Puts the deal at the top of the new column, or after after_id.

    Naming the deal's current stage changes nothing.
    """
    today = local_date(at)
    deal = conn.execute(select(deals).where(deals.c.id == deal_id)).one()
    if new_stage == deal.stage:
        return StageChange(False, deal.stage, deal.stage, deal.probability, deal.close_date, False, None)

    with conn.begin_nested():
        stored = to_stored(at)
        conn.execute(
            insert(stage_changes).values(
                deal_id=deal_id, from_stage=deal.stage, to_stage=new_stage, changed_at=stored, created_at=stored
            )
        )
        if is_open(new_stage):
            fields = {"probability": usual_probability(new_stage) if probability is None else probability}
        else:
            fields = _closed_fields(new_stage, close_date, today)
        conn.execute(update(deals).where(deals.c.id == deal_id).values(stage=new_stage, updated_at=stored, **fields))
        new_customer = _make_customer(conn, deal.main_contact_id, at) if new_stage == "won" else None
        place_deal(conn, deal_id, new_stage, after_id)

    return StageChange(
        changed=True,
        from_stage=deal.stage,
        to_stage=new_stage,
        probability=fields["probability"],
        close_date=fields.get("close_date", deal.close_date),
        close_date_set="close_date" in fields,
        new_customer=new_customer,
    )


def move_deal(conn: Connection, deal_id: int, stage: str, after_id: int | None, *, at: datetime) -> StageChange:
    """A drop on the board: a stage change and a place, or only a new place in its own column."""
    result = change_stage(conn, deal_id, stage, at=at, after_id=after_id)
    if not result.changed:
        place_deal(conn, deal_id, stage, after_id)
    return result


def _top_position(conn: Connection, stage: str, exclude_id: int | None = None) -> float:
    query = select(func.min(deals.c.position)).where(deals.c.stage == stage)
    if exclude_id is not None:
        query = query.where(deals.c.id != exclude_id)
    top = conn.execute(query).scalar_one()
    return 1.0 if top is None else top - 1.0


def _column(conn: Connection, stage: str, exclude_id: int) -> Sequence[Row]:
    return conn.execute(
        select(deals.c.id, deals.c.position)
        .where(deals.c.stage == stage, deals.c.id != exclude_id)
        .order_by(deals.c.position, deals.c.id)
    ).all()


def _renumber(conn: Connection, stage: str, exclude_id: int) -> None:
    for number, row in enumerate(_column(conn, stage, exclude_id), start=1):
        conn.execute(
            update(deals).where(deals.c.id == row.id).values(position=float(number), updated_at=deals.c.updated_at)
        )


def place_deal(conn: Connection, deal_id: int, stage: str, after_id: int | None) -> None:
    """Puts the deal at the top of the stage's column, or straight after after_id.

    Between two cards it takes the midpoint of their positions. When that gap is too small,
    the column is renumbered first, keeping its order. The caller holds the write lock,
    because this reads the column before writing it.
    """
    if after_id is None:
        position = _top_position(conn, stage, exclude_id=deal_id)
    else:
        column = _column(conn, stage, exclude_id=deal_id)
        index = next((i for i, row in enumerate(column) if row.id == after_id), None)
        if index is None:
            raise ValueError(f"Deal {after_id} isn't in the {stage} column.")
        if index + 1 < len(column) and column[index + 1].position - column[index].position < MIN_POSITION_GAP:
            _renumber(conn, stage, exclude_id=deal_id)
            column = _column(conn, stage, exclude_id=deal_id)
        before = column[index].position
        position = (before + column[index + 1].position) / 2 if index + 1 < len(column) else before + 1.0
    # A card's place isn't an edit to the deal, so updated_at stays as it was.
    conn.execute(update(deals).where(deals.c.id == deal_id).values(position=position, updated_at=deals.c.updated_at))
