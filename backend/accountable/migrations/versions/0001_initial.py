"""The five tables of spec D5, with their checks and indexes.

Revision ID: 0001
Revises:
Created: 2026-12-16

Self-contained on purpose: it mustn't change when tables.py does. Names are wrapped in
op.f() because they are final: otherwise the naming convention in db.metadata applies again.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

STAGES = "('new', 'qualified', 'proposal', 'negotiation', 'won', 'lost')"


def _times(updated: bool = True) -> list[sa.Column]:
    columns = [sa.Column("created_at", sa.DateTime(), nullable=False)]
    if updated:
        columns.append(sa.Column("updated_at", sa.DateTime(), nullable=False))
    return columns


def upgrade() -> None:
    op.create_table(
        "organizations",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("website", sa.Text()),
        sa.Column("industry", sa.Text()),
        sa.Column("notes", sa.Text()),
        *_times(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_organizations")),
        sqlite_autoincrement=True,
    )

    op.create_table(
        "contacts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("email", sa.Text()),
        sa.Column("phone", sa.Text()),
        sa.Column("job_title", sa.Text()),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("organization_id", sa.Integer()),
        *_times(),
        sa.CheckConstraint("status IN ('lead', 'qualified', 'customer')", name=op.f("ck_contacts_status")),
        sa.ForeignKeyConstraint(
            ["organization_id"],
            ["organizations.id"],
            name=op.f("fk_contacts_organization_id_organizations"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_contacts")),
        sqlite_autoincrement=True,
    )
    op.create_index(op.f("ix_contacts_organization_id"), "contacts", ["organization_id"])

    op.create_table(
        "deals",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("stage", sa.Text(), nullable=False),
        sa.Column("value", sa.Integer(), nullable=False),
        sa.Column("probability", sa.Integer(), nullable=False),
        sa.Column("close_date", sa.Date(), nullable=False),
        sa.Column("position", sa.Float(), nullable=False),
        sa.Column("organization_id", sa.Integer()),
        sa.Column("main_contact_id", sa.Integer()),
        *_times(),
        sa.CheckConstraint(f"stage IN {STAGES}", name=op.f("ck_deals_stage")),
        sa.CheckConstraint("value >= 0", name=op.f("ck_deals_value")),
        sa.CheckConstraint("probability BETWEEN 0 AND 100", name=op.f("ck_deals_probability")),
        sa.ForeignKeyConstraint(
            ["organization_id"],
            ["organizations.id"],
            name=op.f("fk_deals_organization_id_organizations"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["main_contact_id"],
            ["contacts.id"],
            name=op.f("fk_deals_main_contact_id_contacts"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_deals")),
        sqlite_autoincrement=True,
    )
    op.create_index(op.f("ix_deals_organization_id"), "deals", ["organization_id"])
    op.create_index(op.f("ix_deals_main_contact_id"), "deals", ["main_contact_id"])
    op.create_index(op.f("ix_deals_stage_position"), "deals", ["stage", "position"])

    op.create_table(
        "activities",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("type", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(), nullable=False),
        sa.Column("follow_up_date", sa.Date()),
        sa.Column("follow_up_done", sa.Boolean(), nullable=False),
        sa.Column("contact_id", sa.Integer()),
        sa.Column("deal_id", sa.Integer()),
        *_times(),
        sa.CheckConstraint("type IN ('note', 'call', 'email')", name=op.f("ck_activities_type")),
        sa.CheckConstraint("(contact_id IS NULL) != (deal_id IS NULL)", name=op.f("ck_activities_one_record")),
        sa.ForeignKeyConstraint(
            ["contact_id"],
            ["contacts.id"],
            name=op.f("fk_activities_contact_id_contacts"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["deal_id"],
            ["deals.id"],
            name=op.f("fk_activities_deal_id_deals"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_activities")),
        sqlite_autoincrement=True,
    )
    op.create_index(op.f("ix_activities_contact_id"), "activities", ["contact_id"])
    op.create_index(op.f("ix_activities_deal_id"), "activities", ["deal_id"])
    op.create_index(op.f("ix_activities_occurred_at"), "activities", ["occurred_at"])
    op.create_index(op.f("ix_activities_follow_up_date"), "activities", ["follow_up_date"])

    op.create_table(
        "stage_changes",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("deal_id", sa.Integer(), nullable=False),
        sa.Column("from_stage", sa.Text(), nullable=False),
        sa.Column("to_stage", sa.Text(), nullable=False),
        sa.Column("changed_at", sa.DateTime(), nullable=False),
        *_times(updated=False),
        sa.CheckConstraint(f"from_stage IN {STAGES}", name=op.f("ck_stage_changes_from_stage")),
        sa.CheckConstraint(f"to_stage IN {STAGES}", name=op.f("ck_stage_changes_to_stage")),
        sa.ForeignKeyConstraint(
            ["deal_id"],
            ["deals.id"],
            name=op.f("fk_stage_changes_deal_id_deals"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_stage_changes")),
        sqlite_autoincrement=True,
    )
    op.create_index(op.f("ix_stage_changes_deal_id"), "stage_changes", ["deal_id"])
    op.create_index(op.f("ix_stage_changes_changed_at"), "stage_changes", ["changed_at"])


def downgrade() -> None:
    for table in ("stage_changes", "activities", "deals", "contacts", "organizations"):
        op.drop_table(table)
