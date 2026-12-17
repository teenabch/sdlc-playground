"""Merged timelines of activities and stage changes, for deals, contacts and organizations
(spec R3.1 to R3.5, D5), and the dashboard's recent activity (R6.8).

One union_all, newest first, then by kind and id, so paging with limit and offset stays
stable when entries share a time. Each entry appears once and names the contact or deal it
came from.
"""

from datetime import datetime
from typing import Annotated

from fastapi import Query
from sqlalchemy import Connection, ColumnElement, String, cast, literal, null, select, union_all
from sqlalchemy.orm import aliased

from accountable.crm.rules import STAGE_BY_KEY, to_stored
from accountable.crm.tables import activities, contacts, deals, stage_changes

# The ?limit=&offset= of every timeline route.
TimelineLimit = Annotated[int, Query(ge=1, le=200)]
TimelineOffset = Annotated[int, Query(ge=0)]


def _entries(activity_where: ColumnElement | None, stage_where: ColumnElement | None):
    contact = aliased(contacts)
    deal = aliased(deals)
    activity_rows = select(
        literal("activity").label("kind"),
        activities.c.id,
        activities.c.occurred_at.label("at"),
        activities.c.type,
        activities.c.description,
        activities.c.follow_up_date,
        activities.c.follow_up_done,
        cast(null(), String).label("from_stage"),
        cast(null(), String).label("to_stage"),
        activities.c.contact_id,
        contact.c.name.label("contact_name"),
        activities.c.deal_id,
        deal.c.name.label("deal_name"),
    ).select_from(
        activities.outerjoin(contact, activities.c.contact_id == contact.c.id).outerjoin(deal, activities.c.deal_id == deal.c.id)
    )
    stage_rows = select(
        literal("stage_change").label("kind"),
        stage_changes.c.id,
        stage_changes.c.changed_at.label("at"),
        cast(null(), String).label("type"),
        cast(null(), String).label("description"),
        null().label("follow_up_date"),
        null().label("follow_up_done"),
        stage_changes.c.from_stage,
        stage_changes.c.to_stage,
        cast(null(), deals.c.id.type).label("contact_id"),
        cast(null(), String).label("contact_name"),
        stage_changes.c.deal_id,
        deals.c.name.label("deal_name"),
    ).select_from(stage_changes.join(deals, stage_changes.c.deal_id == deals.c.id))
    if activity_where is not None:
        activity_rows = activity_rows.where(activity_where)
    if stage_where is not None:
        stage_rows = stage_rows.where(stage_where)
    return union_all(activity_rows, stage_rows).subquery()


def _page(conn: Connection, entries, limit: int, offset: int, *where) -> dict:
    query = (
        select(entries)
        .where(*where)
        .order_by(entries.c.at.desc(), entries.c.kind, entries.c.id.desc())
        .limit(limit + 1)
        .offset(offset)
    )
    rows = conn.execute(query).all()
    return {"entries": [_entry(row) for row in rows[:limit]], "has_more": len(rows) > limit}


def _entry(row) -> dict:
    entry = {
        "kind": row.kind,
        "id": row.id,
        "at": row.at.replace(microsecond=0).isoformat() + "Z",
        "contact": {"id": row.contact_id, "name": row.contact_name} if row.contact_id is not None else None,
        "deal": {"id": row.deal_id, "name": row.deal_name} if row.deal_id is not None else None,
    }
    if row.kind == "activity":
        entry |= {
            "type": row.type,
            "description": row.description,
            "follow_up_date": row.follow_up_date.isoformat() if row.follow_up_date else None,
            "follow_up_done": bool(row.follow_up_done),
        }
    else:
        before, after = STAGE_BY_KEY[row.from_stage].label, STAGE_BY_KEY[row.to_stage].label
        entry |= {
            "type": "stage_change",
            "description": f"Moved from {before} to {after}",
            "from_stage": row.from_stage,
            "to_stage": row.to_stage,
        }
    return entry


def deal_timeline(conn: Connection, deal_id: int, limit: int, offset: int) -> dict:
    return _page(conn, _entries(activities.c.deal_id == deal_id, stage_changes.c.deal_id == deal_id), limit, offset)


def contact_timeline(conn: Connection, contact_id: int, limit: int, offset: int) -> dict:
    """Their own activities, plus everything on deals where they're the main contact now."""
    their_deals = select(deals.c.id).where(deals.c.main_contact_id == contact_id)
    return _page(
        conn,
        _entries(
            (activities.c.contact_id == contact_id) | activities.c.deal_id.in_(their_deals),
            stage_changes.c.deal_id.in_(their_deals),
        ),
        limit,
        offset,
    )


def organization_timeline(conn: Connection, organization_id: int, limit: int, offset: int) -> dict:
    """Everything on its contacts and its deals. One row per activity, so each appears once."""
    its_contacts = select(contacts.c.id).where(contacts.c.organization_id == organization_id)
    its_deals = select(deals.c.id).where(deals.c.organization_id == organization_id)
    return _page(
        conn,
        _entries(
            activities.c.contact_id.in_(its_contacts) | activities.c.deal_id.in_(its_deals),
            stage_changes.c.deal_id.in_(its_deals),
        ),
        limit,
        offset,
    )


def recent_entries(conn: Connection, now: datetime, limit: int = 10) -> list[dict]:
    """The newest activities and stage changes, leaving out anything dated after now."""
    entries = _entries(None, None)
    return _page(conn, entries, limit, 0, entries.c.at <= to_stored(now))["entries"]
