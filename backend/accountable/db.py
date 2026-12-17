"""The database every business area shares: metadata, engine, write lock, migrations.

SQLite-specific code stays in this file, so a later move to another database starts here.
This module never imports a business area: ensure_database is handed the function that
fills a new database.
"""

import os
import sqlite3
import threading
from collections.abc import Callable, Generator
from contextlib import contextmanager
from pathlib import Path

from sqlalchemy import URL, Connection, Engine, MetaData, create_engine, delete, event, func, select

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB_PATH = REPO_ROOT / "data" / "accountable.db"
MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"

# Every area's tables join this one metadata, so there's one migration history. The naming
# convention gives every constraint a name, which batch migrations and the tests rely on.
metadata = MetaData(
    naming_convention={
        "pk": "pk_%(table_name)s",
        "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
        "ck": "ck_%(table_name)s_%(constraint_name)s",
        "uq": "uq_%(table_name)s_%(column_0_N_name)s",
        "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    }
)

# Every API write holds this. FastAPI runs routes on several threads, and moving a card
# reads a column before writing it (plan risk 4).
write_lock = threading.Lock()


@contextmanager
def write_transaction(engine: Engine) -> Generator[Connection]:
    """One transaction holding the write lock: how every write to the database is made."""
    with write_lock, engine.begin() as connection:
        yield connection


def db_path() -> Path:
    """ACCOUNTABLE_DB_PATH, or data/accountable.db at the repo root, whatever the working folder."""
    override = os.environ.get("ACCOUNTABLE_DB_PATH")
    path = Path(override) if override else DEFAULT_DB_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def make_engine(path: Path | str, foreign_keys: bool = True) -> Engine:
    """An engine whose every connection has foreign keys on (the app) or off (migrations).

    autocommit=False makes Python's sqlite3 open transactions the PEP 249 way, so DDL is
    transactional and a failed migration rolls back. With Python's default setting it
    commits before each DDL statement (plan risk 8). The 5-second timeout lets the data
    commands and the app share the file (plan risk 15).
    """
    engine = create_engine(
        URL.create("sqlite+pysqlite", database=str(path)),
        connect_args={"autocommit": False, "timeout": 5, "check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def _set_foreign_keys(dbapi_connection, _record) -> None:
        dbapi_connection.setconfig(sqlite3.SQLITE_DBCONFIG_ENABLE_FKEY, foreign_keys)

    return engine


def _alembic_config(connection: Connection, script_location: Path | None = None):
    from alembic.config import Config

    config = Config()
    config.set_main_option("script_location", str(script_location or MIGRATIONS_DIR))
    config.attributes["connection"] = connection
    return config


def migrate(path: Path | str, script_location: Path | None = None) -> None:
    """Runs the migrations to head, with foreign keys off, in one transaction.

    SQLite rebuilds a table to change it, and dropping the old table with foreign keys on
    would run its delete rules.
    """
    from alembic import command

    engine = make_engine(path, foreign_keys=False)
    try:
        with engine.begin() as connection:
            command.upgrade(_alembic_config(connection, script_location), "head")
    finally:
        engine.dispose()


def building_path(path: Path) -> Path:
    return path.with_name(f"{path.stem}.building{path.suffix}")


def _remove_with_journals(path: Path) -> None:
    for suffix in ("", "-journal", "-wal", "-shm"):
        Path(f"{path}{suffix}").unlink(missing_ok=True)


def ensure_database(path: Path | str, fill: Callable[[Connection], None]) -> bool:
    """Migrates an existing database, or builds and fills a new one. Returns True if new.

    "New" means the file didn't exist, so an emptied database stays empty. A new one is
    built under a temporary name and renamed when it's done, so an interrupted first start
    can't leave an empty database behind.
    """
    path = Path(path)
    if path.exists():
        migrate(path)
        return False

    building = building_path(path)
    _remove_with_journals(building)
    migrate(building)
    engine = make_engine(building)
    try:
        with engine.begin() as connection:
            fill(connection)
    finally:
        engine.dispose()
    os.replace(building, path)
    return True


def count_rows(connection: Connection) -> dict[str, int]:
    return {
        table.name: connection.execute(select(func.count()).select_from(table)).scalar_one()
        for table in metadata.sorted_tables
    }


def delete_all_rows(connection: Connection) -> None:
    """Deletes every row, children first, leaving the tables in place."""
    for table in reversed(metadata.sorted_tables):
        connection.execute(delete(table))
