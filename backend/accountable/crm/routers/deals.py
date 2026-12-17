"""Deals: list, add, read, edit, delete, delete-impact (R1, R2, R3.3, R5, R8).

A stage change from the form goes through rules.change_stage, like a move on the board.
"""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import Connection, Table, delete, func, select, update
from sqlalchemy.orm import aliased

from accountable.crm import rules
from accountable.crm.schemas import Deal, DealCreate, DealSaved, DealUpdate, FieldErrors, sent_fields
from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes
from accountable.crm.timeline import deal_timeline
from accountable.deps import Conn, Now, Today

router = APIRouter()

# The ?limit=&offset= of every timeline route: this one, and the contact and organization ones.
TimelineLimit = Annotated[int, Query(ge=1, le=200)]
TimelineOffset = Annotated[int, Query(ge=0)]

MISSING = "This deal no longer exists."
FUTURE_CLOSE = "A won or lost deal can't close in the future. Enter today or an earlier date."


def deal_query():
    """Deals with their organization's and main contact's names, in one query."""
    contact = aliased(contacts)
    return (
        select(deals, organizations.c.name.label("organization_name"), contact.c.name.label("main_contact_name"))
        .select_from(
            deals.outerjoin(organizations, deals.c.organization_id == organizations.c.id).outerjoin(
                contact, deals.c.main_contact_id == contact.c.id
            )
        )
        .order_by(deals.c.close_date, deals.c.id)
    )


def to_deal(row, today: date) -> Deal:
    return Deal(
        **row._asdict(),
        expected_revenue=rules.expected_revenue(row.value, row.probability) if rules.is_open(row.stage) else 0,
        is_late=rules.is_late(row, today),
    )


def deal_rows(conn: Connection, today: date, *where) -> list[Deal]:
    return [to_deal(row, today) for row in conn.execute(deal_query().where(*where))]


def get_deal(conn: Connection, deal_id: int, today: date) -> Deal:
    rows = deal_rows(conn, today, deals.c.id == deal_id)
    if not rows:
        raise HTTPException(404, MISSING)
    return rows[0]


def _exists(conn: Connection, table: Table, record_id: int) -> bool:
    """Whether the table has a row with this id.

    Args:
        conn: the open connection.
        table: the table to look in.
        record_id: the id to look for.

    Returns:
        True if the row exists.
    """
    return conn.execute(select(table.c.id).where(table.c.id == record_id)).first() is not None


def check_links(conn: Connection, values: dict) -> None:
    errors = {}
    if values.get("organization_id") is not None and not _exists(conn, organizations, values["organization_id"]):
        errors["organization_id"] = "That organization no longer exists. Choose another."
    if values.get("main_contact_id") is not None and not _exists(conn, contacts, values["main_contact_id"]):
        errors["main_contact_id"] = "That contact no longer exists. Choose another."
    if errors:
        raise FieldErrors(errors)


def check_close_date(stage: str, close_date: date | None, today: date) -> None:
    if not rules.is_open(stage) and close_date is not None and close_date > today:
        raise FieldErrors({"close_date": FUTURE_CLOSE})


def saved(conn: Connection, deal_id: int, today: date, new_customer: dict | None) -> DealSaved:
    return DealSaved(**get_deal(conn, deal_id, today).model_dump(), new_customer=new_customer)


@router.get("/deals")
def list_deals(conn: Conn, today: Today) -> list[Deal]:
    return deal_rows(conn, today)


@router.post("/deals", status_code=201)
def add_deal(body: DealCreate, conn: Conn, today: Today, now: Now) -> DealSaved:
    check_links(conn, body.model_dump())
    check_close_date(body.stage, body.close_date, today)
    deal_id, new_customer = rules.create_deal(conn, at=now, **body.model_dump())
    return saved(conn, deal_id, today, new_customer)


@router.get("/deals/{deal_id}")
def read_deal(deal_id: int, conn: Conn, today: Today) -> Deal:
    return get_deal(conn, deal_id, today)


@router.patch("/deals/{deal_id}")
def edit_deal(deal_id: int, body: DealUpdate, conn: Conn, today: Today, now: Now) -> DealSaved:
    current = get_deal(conn, deal_id, today)
    values = sent_fields(body, not_null=("value", "close_date"))
    # The organization is required only if the deal already has one, so an edit for another
    # reason never forces a choice after the organization was deleted.
    if "organization_id" in values and values["organization_id"] is None and current.organization_id is not None:
        raise FieldErrors({"organization_id": "Choose an organization."})
    check_links(conn, values)

    new_stage = values.pop("stage", current.stage)
    probability = values.pop("probability", None)
    close_date = values.get("close_date")
    check_close_date(new_stage, close_date, today)

    # Plain fields first, so a move to Won makes the new main contact a customer.
    if new_stage != current.stage and not rules.is_open(new_stage):
        values.pop("close_date", None)  # change_stage sets it
    if new_stage == current.stage and rules.is_open(new_stage) and probability is not None:
        values["probability"] = probability  # set by hand (R5.4)
    if values:
        conn.execute(update(deals).where(deals.c.id == deal_id).values(**values))

    new_customer = None
    if new_stage != current.stage:
        result = rules.change_stage(conn, deal_id, new_stage, at=now, probability=probability, close_date=close_date)
        new_customer = result.new_customer
    return saved(conn, deal_id, today, new_customer)


@router.get("/deals/{deal_id}/delete-impact")
def deal_delete_impact(deal_id: int, conn: Conn, today: Today) -> dict:
    """Its timeline entries are deleted. A won deal's revenue leaves the dashboard (R8.1)."""
    deal = get_deal(conn, deal_id, today)
    count = lambda table: conn.execute(
        select(func.count()).select_from(table).where(table.c.deal_id == deal_id)
    ).scalar_one()
    return {
        "timeline_entries": count(activities) + count(stage_changes),
        "won": deal.stage == "won",
        "value": deal.value,
    }


@router.delete("/deals/{deal_id}", status_code=204)
def delete_deal(deal_id: int, conn: Conn, today: Today) -> Response:
    get_deal(conn, deal_id, today)
    conn.execute(delete(deals).where(deals.c.id == deal_id))
    return Response(status_code=204)


@router.get("/deals/{deal_id}/timeline")
def read_deal_timeline(
    deal_id: int, conn: Conn, today: Today, limit: TimelineLimit = 50, offset: TimelineOffset = 0
) -> dict:
    get_deal(conn, deal_id, today)
    return deal_timeline(conn, deal_id, limit, offset)
