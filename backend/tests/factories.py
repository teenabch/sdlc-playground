"""Small known records for tests, inserted straight into the tables."""

from datetime import date, datetime

from sqlalchemy import Connection, insert

from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes

NOW = datetime(2026, 12, 16, 15, 0, 0)


def add_organization(conn: Connection, name: str = "Northwind Ltd", **fields) -> int:
    return conn.execute(insert(organizations).values(name=name, **fields).returning(organizations.c.id)).scalar_one()


def add_contact(conn: Connection, name: str = "Ana Ruiz", **fields) -> int:
    return conn.execute(insert(contacts).values(name=name, **fields).returning(contacts.c.id)).scalar_one()


def add_deal(conn: Connection, name: str = "Website rebuild", **fields) -> int:
    values = {
        "stage": "new",
        "value": 10_000,
        "probability": 5,
        "close_date": date(2027, 1, 31),
        "position": 1.0,
        **fields,
    }
    return conn.execute(insert(deals).values(name=name, **values).returning(deals.c.id)).scalar_one()


def add_activity(conn: Connection, description: str = "Intro call", **fields) -> int:
    values = {"type": "call", "occurred_at": NOW, **fields}
    return conn.execute(
        insert(activities).values(description=description, **values).returning(activities.c.id)
    ).scalar_one()


def add_stage_change(
    conn: Connection, deal_id: int, from_stage: str = "new", to_stage: str = "qualified", changed_at: datetime = NOW
) -> int:
    values = {"deal_id": deal_id, "from_stage": from_stage, "to_stage": to_stage, "changed_at": changed_at}
    return conn.execute(insert(stage_changes).values(**values).returning(stage_changes.c.id)).scalar_one()


def local_time(day: date, hour: int = 12, minute: int = 0) -> datetime:
    """A timezone-aware time on this computer's clock, whose local date is `day`."""
    return datetime(day.year, day.month, day.day, hour, minute).astimezone()


TODAY = date(2026, 12, 16)
AT = local_time(TODAY)
