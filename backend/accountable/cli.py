"""Backend commands, run as `python -m accountable.cli <command>`.

  serve --port N   run the API on 127.0.0.1
  init             create and fill the database if it's new, otherwise migrate it
  counts           print how many records there are, as JSON
  seed             delete everything and fill in fresh sample data
  empty            delete everything

seed and empty don't ask: scripts/data.mjs asks first. They delete the rows in one short
transaction and leave the file and tables in place, so they're safe while the app runs.
"""

import argparse
import json

from accountable import db
from accountable.crm import tables  # noqa: F401  (adds the CRM's tables to the shared metadata)
from accountable.crm.sample_data import fill_sample


def _no_fill(_connection) -> None:
    pass


def serve(port: int) -> None:
    import uvicorn

    # 127.0.0.1 only: there's no sign-in, so nothing else may reach the API (spec D12).
    uvicorn.run(
        "accountable.main:create_app",
        factory=True,
        host="127.0.0.1",
        port=port,
        log_level="warning",
        access_log=False,
    )


def init() -> None:
    path = db.db_path()
    if db.ensure_database(path, fill_sample):
        print(f"Created a new database with sample data at {path}")


def counts() -> dict[str, int]:
    path = db.db_path()
    if not path.exists():
        # Counting mustn't create the file: a new database is filled with sample data on the
        # first start, and an empty file would stop that.
        return {table.name: 0 for table in db.metadata.sorted_tables}
    db.migrate(path)
    engine = db.make_engine(path)
    try:
        with engine.connect() as connection:
            return db.count_rows(connection)
    finally:
        engine.dispose()


def reset(fill) -> None:
    path = db.db_path()
    # An existing database is migrated, and a missing one is created empty: it's about to be
    # wiped anyway.
    db.ensure_database(path, _no_fill)
    engine = db.make_engine(path)
    try:
        with engine.begin() as connection:
            db.delete_all_rows(connection)
            fill(connection)
    finally:
        engine.dispose()


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="accountable")
    commands = parser.add_subparsers(dest="command", required=True)
    serve_parser = commands.add_parser("serve", help="Run the API server")
    serve_parser.add_argument("--port", type=int, default=8765)
    commands.add_parser("init", help="Create the database if it's new, otherwise migrate it")
    commands.add_parser("counts", help="Print how many records there are, as JSON")
    commands.add_parser("seed", help="Delete everything and fill in fresh sample data")
    commands.add_parser("empty", help="Delete everything")
    args = parser.parse_args(argv)

    if args.command == "serve":
        serve(args.port)
    elif args.command == "init":
        init()
    elif args.command == "counts":
        print(json.dumps(counts()))
    elif args.command == "seed":
        reset(fill_sample)
    elif args.command == "empty":
        reset(_no_fill)


if __name__ == "__main__":
    main()
