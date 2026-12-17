"""Shared fixtures: a test database of its own, and a client on create_app()."""

from collections.abc import Iterator
from datetime import date, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from accountable import db
from accountable.deps import get_now, get_today
from accountable.main import create_app

REAL_DB = (Path(__file__).resolve().parents[2] / "data" / "accountable.db").resolve()


@pytest.fixture(autouse=True)
def test_db_path(tmp_path, monkeypatch) -> Path:
    """Points every test at a fresh database file under tmp_path (plan risk 1)."""
    path = tmp_path / "accountable.db"
    if path.resolve() == REAL_DB:
        pytest.exit("Refusing to run: the test database path is the real data/accountable.db.")
    monkeypatch.setenv("ACCOUNTABLE_DB_PATH", str(path))
    monkeypatch.delenv("ACCOUNTABLE_TEST", raising=False)
    return path


TODAY = date(2026, 12, 16)
NOON = datetime(2026, 12, 16, 12, 0).astimezone()  # local noon


@pytest.fixture
def client(test_db_path) -> Iterator[TestClient]:
    """A client on create_app(), with an empty database, today fixed at 2026-12-16 and now at noon."""
    db.ensure_database(test_db_path, lambda _conn: None)  # exists, so startup won't fill it
    app = create_app()
    app.dependency_overrides[get_today] = lambda: TODAY
    app.dependency_overrides[get_now] = lambda: NOON
    with TestClient(app, base_url="http://localhost") as c:
        yield c


@pytest.fixture
def engine(test_db_path):
    """A migrated, empty database, with foreign keys on."""
    db.migrate(test_db_path)
    engine = db.make_engine(test_db_path)
    yield engine
    engine.dispose()


@pytest.fixture
def conn(engine):
    """One connection inside a transaction, rolled back at the end."""
    with engine.connect() as connection, connection.begin():
        yield connection
