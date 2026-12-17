"""Alembic environment: foreign keys off, batch mode on, one transaction.

accountable.db.migrate() hands in a connection already inside a transaction. Run from the
alembic command line, as `uv run alembic revision --autogenerate -m "..."`, it opens its
own connection on db_path().
"""

from alembic import context

import accountable.crm.tables  # noqa: F401  (adds the CRM's tables to the shared metadata)
from accountable.db import db_path, make_engine, metadata


def run(connection) -> None:
    # Batch mode: SQLite changes a table by rebuilding it.
    context.configure(connection=connection, target_metadata=metadata, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    raise SystemExit("Accountable's migrations run online only.")

connection = context.config.attributes.get("connection")
if connection is not None:
    run(connection)
else:
    engine = make_engine(db_path(), foreign_keys=False)
    try:
        with engine.begin() as own_connection:
            run(own_connection)
    finally:
        engine.dispose()
