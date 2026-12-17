"""Spec D5, R1.1, R8.2, R8.3 and R9.1: the tables, their checks, migrations, and the
delete effects that come from foreign keys."""

import os
import shutil
from collections.abc import Callable
from pathlib import Path

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from factories import add_activity, add_contact, add_deal, add_organization, add_stage_change
from sqlalchemy import Connection, delete, inspect, select, update
from sqlalchemy.exc import IntegrityError

from accountable import db
from accountable.crm import tables
from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes

CRM_TABLES = {"organizations", "contacts", "deals", "activities", "stage_changes"}


def no_fill(_conn) -> None:
    pass


def fill_with(name: str = "Northwind Ltd") -> Callable[[Connection], None]:
    """A fill for ensure_database that adds one organization.

    Args:
        name: the organization's name.

    Returns:
        The fill function.
    """

    def fill(conn: Connection) -> None:
        add_organization(conn, name)

    return fill


def migrations_with(tmp_path: Path, extra_versions: dict[str, str]) -> Path:
    """A copy of the migrations folder with extra version files, for testing failures."""
    location = tmp_path / "migrations"
    shutil.copytree(db.MIGRATIONS_DIR, location, ignore=shutil.ignore_patterns("__pycache__"))
    for name, source in extra_versions.items():
        (location / "versions" / name).write_text(source)
    return location


FAILING_0002 = """
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("half_done", sa.Column("id", sa.Integer(), primary_key=True))
    with op.batch_alter_table("organizations") as batch:
        batch.add_column(sa.Column("size", sa.Integer()))
    raise RuntimeError("migration failed partway")
"""

REBUILDING_0002 = """
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    # Batch mode rebuilds the table: copy, drop the old one, rename.
    with op.batch_alter_table("organizations", recreate="always") as batch:
        batch.add_column(sa.Column("size", sa.Integer()))
    with op.batch_alter_table("contacts", recreate="always") as batch:
        batch.add_column(sa.Column("nickname", sa.Text()))
"""


# Foreign keys and delete effects


def test_foreign_keys_take_effect_on_every_connection(engine):
    for _ in range(3):
        with engine.begin() as conn:
            org = add_organization(conn)
            contact = add_contact(conn, organization_id=org)
            conn.execute(delete(organizations).where(organizations.c.id == org))
            assert conn.execute(select(contacts.c.organization_id).where(contacts.c.id == contact)).scalar_one() is None
        engine.dispose()  # the next round gets a brand new connection


def test_deleting_an_organization_keeps_its_contacts_and_deals_with_no_organization(engine):
    with engine.begin() as conn:
        org = add_organization(conn)
        contact = add_contact(conn, organization_id=org)
        deal = add_deal(conn, organization_id=org, main_contact_id=contact, stage="won", probability=100)
        conn.execute(delete(organizations).where(organizations.c.id == org))
        assert conn.execute(select(contacts.c.organization_id).where(contacts.c.id == contact)).scalar_one() is None
        won = conn.execute(select(deals).where(deals.c.id == deal)).one()
        assert won.organization_id is None and won.stage == "won"


def test_deleting_a_contact_keeps_their_deals_and_the_deals_activities(engine):
    with engine.begin() as conn:
        contact = add_contact(conn)
        deal = add_deal(conn, main_contact_id=contact, stage="won", probability=100)
        add_activity(conn, "On the contact", contact_id=contact)
        on_deal = add_activity(conn, "On the deal", deal_id=deal)
        conn.execute(delete(contacts).where(contacts.c.id == contact))

        assert conn.execute(select(deals.c.main_contact_id).where(deals.c.id == deal)).scalar_one() is None
        remaining = conn.execute(select(activities.c.id)).scalars().all()
        assert remaining == [on_deal]


def test_deleting_a_deal_removes_its_activities_and_stage_changes(engine):
    with engine.begin() as conn:
        contact = add_contact(conn)
        deal = add_deal(conn, main_contact_id=contact)
        add_activity(conn, deal_id=deal)
        add_stage_change(conn, deal)
        on_contact = add_activity(conn, contact_id=contact)
        conn.execute(delete(deals).where(deals.c.id == deal))

        assert conn.execute(select(stage_changes.c.id)).all() == []
        assert conn.execute(select(activities.c.id)).scalars().all() == [on_contact]
        assert conn.execute(select(contacts.c.id)).scalars().all() == [contact]


# Checks


@pytest.mark.parametrize(
    "add, fields",
    [
        (add_contact, {"status": "vip"}),
        (add_deal, {"stage": "maybe"}),
        (add_deal, {"value": -1}),
        (add_deal, {"probability": 101}),
        (add_deal, {"probability": -1}),
        (add_activity, {"type": "meeting", "contact_id": None, "deal_id": None}),
    ],
)
def test_checks_refuse_bad_values(engine, add, fields):
    with engine.connect() as conn:
        if add is add_activity:
            fields = {**fields, "contact_id": add_contact(conn)}
        with pytest.raises(IntegrityError):
            add(conn, **fields)


def test_an_activity_is_on_exactly_one_contact_or_deal(engine):
    with engine.connect() as conn:
        contact = add_contact(conn)
        deal = add_deal(conn)
        with pytest.raises(IntegrityError):
            add_activity(conn)
        with pytest.raises(IntegrityError):
            add_activity(conn, contact_id=contact, deal_id=deal)
        add_activity(conn, contact_id=contact)
        add_activity(conn, deal_id=deal)


def test_defaults(engine):
    with engine.begin() as conn:
        contact = add_contact(conn)
        row = conn.execute(select(contacts).where(contacts.c.id == contact)).one()
        assert row.status == "lead"
        assert row.created_at is not None and row.updated_at is not None
        activity = add_activity(conn, contact_id=contact)
        assert (
            conn.execute(select(activities.c.follow_up_done).where(activities.c.id == activity)).scalar_one() is False
        )


def test_ids_are_not_reused_after_a_delete(engine):
    with engine.begin() as conn:
        first = add_organization(conn)
        conn.execute(delete(organizations).where(organizations.c.id == first))
        assert add_organization(conn) == first + 1


# Migrations


def test_migrations_match_tables_py(engine):
    with engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), db.metadata)
    assert diff == []


def test_check_constraints_and_indexes_match_by_name(engine):
    """compare_metadata doesn't cover check constraints fully, so compare their names too."""
    inspector = inspect(engine)
    for table in db.metadata.sorted_tables:
        expected_checks = {c.name for c in table.constraints if c.__class__.__name__ == "CheckConstraint"}
        actual_checks = {c["name"] for c in inspector.get_check_constraints(table.name)}
        assert actual_checks == expected_checks, table.name

        expected_indexes = {(i.name, tuple(c.name for c in i.columns)) for i in table.indexes}
        actual_indexes = {(i["name"], tuple(i["column_names"])) for i in inspector.get_indexes(table.name)}
        assert actual_indexes == expected_indexes, table.name


def test_d5_indexes_exist(engine):
    inspector = inspect(engine)
    indexed = {(t, tuple(i["column_names"])) for t in CRM_TABLES for i in inspector.get_indexes(t)}
    for fk_table in CRM_TABLES:
        for fk in inspector.get_foreign_keys(fk_table):
            assert (fk_table, tuple(fk["constrained_columns"])) in indexed
    for wanted in [
        ("deals", ("stage", "position")),
        ("activities", ("occurred_at",)),
        ("activities", ("follow_up_date",)),
        ("stage_changes", ("changed_at",)),
    ]:
        assert wanted in indexed


def test_a_failed_migration_on_a_new_database_leaves_no_tables(test_db_path, tmp_path):
    location = migrations_with(tmp_path, {"0002_failing.py": FAILING_0002})
    with pytest.raises(RuntimeError, match="partway"):
        db.migrate(test_db_path, script_location=location)
    engine = db.make_engine(test_db_path)
    assert inspect(engine).get_table_names() == []
    engine.dispose()


def test_a_failed_migration_leaves_the_tables_and_rows_as_they_were(engine, test_db_path, tmp_path):
    with engine.begin() as conn:
        add_organization(conn, "Kept")
    engine.dispose()
    location = migrations_with(tmp_path, {"0002_failing.py": FAILING_0002})

    with pytest.raises(RuntimeError, match="partway"):
        db.migrate(test_db_path, script_location=location)

    inspector = inspect(engine)
    assert "half_done" not in inspector.get_table_names()
    assert "size" not in {c["name"] for c in inspector.get_columns("organizations")}
    with engine.connect() as conn:
        assert conn.execute(select(organizations.c.name)).scalars().all() == ["Kept"]
        assert conn.exec_driver_sql("SELECT version_num FROM alembic_version").scalar_one() == "0001"


def test_migrations_on_a_filled_database_keep_every_row_and_link(engine, test_db_path, tmp_path):
    """A table rebuild with foreign keys on would blank the links to it, or delete rows."""
    with engine.begin() as conn:
        org = add_organization(conn)
        contact = add_contact(conn, organization_id=org)
        deal = add_deal(conn, organization_id=org, main_contact_id=contact)
        add_activity(conn, contact_id=contact)
        add_stage_change(conn, deal)
        before = db.count_rows(conn)
    engine.dispose()

    db.migrate(test_db_path)  # already at head: nothing to do
    db.migrate(test_db_path, script_location=migrations_with(tmp_path, {"0002_rebuild.py": REBUILDING_0002}))

    with engine.connect() as conn:
        assert db.count_rows(conn) == before
        assert conn.execute(select(contacts.c.organization_id)).scalar_one() == org
        row = conn.execute(select(deals.c.organization_id, deals.c.main_contact_id)).one()
        assert tuple(row) == (org, contact)


# The database file


def test_ensure_database_builds_and_fills_a_new_database(test_db_path):
    assert db.ensure_database(test_db_path, fill_with("Filled")) is True
    assert test_db_path.exists()
    assert not db.building_path(test_db_path).exists()
    engine = db.make_engine(test_db_path)
    with engine.connect() as conn:
        assert conn.execute(select(organizations.c.name)).scalars().all() == ["Filled"]
    engine.dispose()


def test_an_interrupted_build_leaves_no_database_and_the_next_start_builds_again(test_db_path):
    def interrupted(conn):
        add_organization(conn, "Half")
        raise KeyboardInterrupt

    with pytest.raises(KeyboardInterrupt):
        db.ensure_database(test_db_path, interrupted)
    assert not test_db_path.exists()
    assert db.building_path(test_db_path).exists()

    assert db.ensure_database(test_db_path, fill_with("Whole")) is True
    assert not db.building_path(test_db_path).exists()
    engine = db.make_engine(test_db_path)
    with engine.connect() as conn:
        assert conn.execute(select(organizations.c.name)).scalars().all() == ["Whole"]
    engine.dispose()


def test_an_emptied_database_stays_empty(test_db_path):
    db.ensure_database(test_db_path, fill_with())
    engine = db.make_engine(test_db_path)
    with engine.begin() as conn:
        db.delete_all_rows(conn)
    engine.dispose()

    assert db.ensure_database(test_db_path, fill_with()) is False
    engine = db.make_engine(test_db_path)
    with engine.connect() as conn:
        assert set(db.count_rows(conn).values()) == {0}
    engine.dispose()


def test_delete_all_rows_leaves_the_tables_in_place(engine):
    with engine.begin() as conn:
        contact = add_contact(conn, organization_id=add_organization(conn))
        deal = add_deal(conn, main_contact_id=contact)
        add_activity(conn, deal_id=deal)
        add_stage_change(conn, deal)
        db.delete_all_rows(conn)
        assert set(db.count_rows(conn).values()) == {0}
    assert CRM_TABLES <= set(inspect(engine).get_table_names())


def test_data_survives_reopening(engine, test_db_path):
    with engine.begin() as conn:
        org = add_organization(conn, "Survivor")
        conn.execute(update(organizations).where(organizations.c.id == org).values(notes="kept"))
    engine.dispose()
    reopened = db.make_engine(test_db_path)
    with reopened.connect() as conn:
        assert conn.execute(select(organizations.c.notes)).scalar_one() == "kept"
    reopened.dispose()


def test_every_table_is_on_the_shared_metadata():
    assert set(db.metadata.tables) == CRM_TABLES
    for table in (organizations, contacts, deals, activities, stage_changes):
        assert table.metadata is db.metadata
    assert tables.metadata is db.metadata


def test_the_default_path_does_not_depend_on_the_working_folder(tmp_path, monkeypatch):
    monkeypatch.delenv("ACCOUNTABLE_DB_PATH")
    monkeypatch.chdir(tmp_path)
    assert db.db_path() == db.REPO_ROOT / "data" / "accountable.db"
    assert db.db_path().is_absolute()


def test_the_path_override_is_used(test_db_path):
    assert db.db_path() == test_db_path
    assert os.environ["ACCOUNTABLE_DB_PATH"] == str(test_db_path)
