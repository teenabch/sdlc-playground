"""The CRM's tables (spec D5), on the shared metadata.

Required links are enforced by the API, not here, because deletes must be able to blank
them. Ids are never reused (sqlite_autoincrement), so an old link can't open a different
record. Times are stored in UTC without a time zone; the API adds the Z.
"""

from datetime import UTC, datetime
from typing import Literal, get_args

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Table,
    Text,
)

from accountable.db import metadata

Status = Literal["lead", "qualified", "customer"]
StageKey = Literal["new", "qualified", "proposal", "negotiation", "won", "lost"]
ActivityType = Literal["note", "call", "email"]
STATUSES: tuple[str, ...] = get_args(Status)
STAGE_KEYS: tuple[str, ...] = get_args(StageKey)
ACTIVITY_TYPES: tuple[str, ...] = get_args(ActivityType)


def utc_now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _one_of(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


def _id() -> Column:
    return Column("id", Integer, primary_key=True)


def _created_at() -> Column:
    return Column("created_at", DateTime, nullable=False, default=utc_now)


def _updated_at() -> Column:
    return Column("updated_at", DateTime, nullable=False, default=utc_now, onupdate=utc_now)


organizations = Table(
    "organizations",
    metadata,
    _id(),
    Column("name", Text, nullable=False),
    Column("website", Text),
    Column("industry", Text),
    Column("notes", Text),
    _created_at(),
    _updated_at(),
    sqlite_autoincrement=True,
)

contacts = Table(
    "contacts",
    metadata,
    _id(),
    Column("name", Text, nullable=False),
    Column("email", Text),
    Column("phone", Text),
    Column("job_title", Text),
    Column("status", Text, nullable=False, default="lead"),
    Column("organization_id", Integer, ForeignKey("organizations.id", ondelete="SET NULL")),
    _created_at(),
    _updated_at(),
    CheckConstraint(_one_of("status", STATUSES), name="status"),
    Index(None, "organization_id"),
    sqlite_autoincrement=True,
)

deals = Table(
    "deals",
    metadata,
    _id(),
    Column("name", Text, nullable=False),
    Column("stage", Text, nullable=False),
    Column("value", Integer, nullable=False),
    Column("probability", Integer, nullable=False),
    Column("close_date", Date, nullable=False),
    Column("position", Float, nullable=False),
    Column("organization_id", Integer, ForeignKey("organizations.id", ondelete="SET NULL")),
    Column("main_contact_id", Integer, ForeignKey("contacts.id", ondelete="SET NULL")),
    _created_at(),
    _updated_at(),
    CheckConstraint(_one_of("stage", STAGE_KEYS), name="stage"),
    CheckConstraint("value >= 0", name="value"),
    CheckConstraint("probability BETWEEN 0 AND 100", name="probability"),
    Index(None, "organization_id"),
    Index(None, "main_contact_id"),
    Index(None, "stage", "position"),
    sqlite_autoincrement=True,
)

activities = Table(
    "activities",
    metadata,
    _id(),
    Column("type", Text, nullable=False, default="note"),
    Column("description", Text, nullable=False),
    Column("occurred_at", DateTime, nullable=False),
    Column("follow_up_date", Date),
    Column("follow_up_done", Boolean, nullable=False, default=False),
    Column("contact_id", Integer, ForeignKey("contacts.id", ondelete="CASCADE")),
    Column("deal_id", Integer, ForeignKey("deals.id", ondelete="CASCADE")),
    _created_at(),
    _updated_at(),
    CheckConstraint(_one_of("type", ACTIVITY_TYPES), name="type"),
    CheckConstraint("(contact_id IS NULL) != (deal_id IS NULL)", name="one_record"),
    Index(None, "contact_id"),
    Index(None, "deal_id"),
    Index(None, "occurred_at"),
    Index(None, "follow_up_date"),
    sqlite_autoincrement=True,
)

stage_changes = Table(
    "stage_changes",
    metadata,
    _id(),
    Column("deal_id", Integer, ForeignKey("deals.id", ondelete="CASCADE"), nullable=False),
    Column("from_stage", Text, nullable=False),
    Column("to_stage", Text, nullable=False),
    Column("changed_at", DateTime, nullable=False),
    _created_at(),
    CheckConstraint(_one_of("from_stage", STAGE_KEYS), name="from_stage"),
    CheckConstraint(_one_of("to_stage", STAGE_KEYS), name="to_stage"),
    Index(None, "deal_id"),
    Index(None, "changed_at"),
    sqlite_autoincrement=True,
)
