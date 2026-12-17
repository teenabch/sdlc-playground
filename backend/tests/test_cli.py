"""Spec R9.3 and R9.4: the backend commands behind npm run seed, npm run empty and npm run dev."""

import json
import threading
import time

from sqlalchemy import inspect, select

from accountable import cli, db
from accountable.crm.tables import organizations

SAMPLE_COUNTS = {"organizations": 16, "contacts": 50, "deals": 60, "activities": 150}


def counts(capsys) -> dict[str, int]:
    capsys.readouterr()
    cli.main(["counts"])
    return json.loads(capsys.readouterr().out)


def test_init_creates_and_fills_a_new_database(test_db_path, capsys):
    cli.main(["init"])
    assert "Created a new database with sample data" in capsys.readouterr().out
    assert test_db_path.exists()
    cli.main(["init"])
    assert capsys.readouterr().out == ""


def test_counts_prints_the_right_numbers(test_db_path, capsys):
    cli.main(["init"])
    printed = counts(capsys)
    assert {k: printed[k] for k in SAMPLE_COUNTS} == SAMPLE_COUNTS
    assert printed["stage_changes"] > 0


def test_counts_on_a_missing_database_prints_zeros_and_creates_nothing(test_db_path, capsys):
    assert set(counts(capsys).values()) == {0}
    assert not test_db_path.exists()


def test_empty_then_seed_leave_the_tables_in_place(test_db_path, capsys):
    cli.main(["init"])
    cli.main(["empty"])
    assert set(counts(capsys).values()) == {0}
    engine = db.make_engine(test_db_path)
    assert set(db.metadata.tables) <= set(inspect(engine).get_table_names())
    engine.dispose()

    cli.main(["seed"])
    printed = counts(capsys)
    assert {k: printed[k] for k in SAMPLE_COUNTS} == SAMPLE_COUNTS


def test_seed_replaces_rather_than_adds(test_db_path, capsys):
    cli.main(["init"])
    cli.main(["seed"])
    assert counts(capsys)["organizations"] == 16


def test_empty_works_on_a_missing_database(test_db_path, capsys):
    cli.main(["empty"])
    assert test_db_path.exists()
    assert set(counts(capsys).values()) == {0}


def test_seed_and_empty_work_while_another_connection_is_reading(test_db_path, capsys):
    """The app may be reading when the data commands run (plan risk 15)."""
    cli.main(["init"])
    engine = db.make_engine(test_db_path)
    reading = threading.Event()

    def reader():
        with engine.connect() as conn:
            conn.execute(select(organizations)).all()  # holds a read lock until the transaction ends
            reading.set()
            time.sleep(1.0)
            conn.rollback()

    thread = threading.Thread(target=reader)
    thread.start()
    reading.wait()
    cli.main(["empty"])
    cli.main(["seed"])
    thread.join()
    engine.dispose()
    assert counts(capsys)["deals"] == 60
