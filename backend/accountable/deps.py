"""Request dependencies every business area uses: the connection, today's date and now.

Use them as `conn: Conn`, `today: Today` and `now: Now` in a route's parameters.
"""

from collections.abc import Iterator
from datetime import date, datetime, time
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import Connection

from accountable import db

WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def get_conn(request: Request) -> Iterator[Connection]:
    """One transaction for each request. Writes hold the write lock (plan risk 4).

    An error in the route rolls the transaction back. The dependency's scope is "function",
    so the commit happens before the reply is sent, and the next read sees it.
    """
    engine = request.app.state.engine
    if request.method in WRITE_METHODS:
        with db.write_transaction(engine) as conn:
            yield conn
    else:
        with engine.connect() as conn:
            yield conn


def get_today() -> date:
    """Today on this computer's clock. Tests override it to fix the date."""
    return date.today()


def get_now(today: Annotated[date, Depends(get_today)]) -> datetime:
    """Now, as a timezone-aware time. If a test has fixed today, it's noon on that day."""
    now = datetime.now().astimezone()
    if now.date() == today:
        return now
    return datetime.combine(today, time(12)).astimezone()


Conn = Annotated[Connection, Depends(get_conn, scope="function")]
Today = Annotated[date, Depends(get_today)]
Now = Annotated[datetime, Depends(get_now)]
