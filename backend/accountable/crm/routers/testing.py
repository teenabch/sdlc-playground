"""POST /test/reset: puts the database back to a known state before each end-to-end test.

main.py mounts this only when ACCOUNTABLE_TEST=1. Otherwise the route doesn't exist.
"""

from datetime import date
from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel

from accountable import db
from accountable.crm.sample_data import sample, stress

router = APIRouter()


class Reset(BaseModel):
    data: Literal["sample", "empty", "stress"]


@router.post("/test/reset")
def reset(body: Reset, request: Request) -> dict[str, int]:
    with db.write_transaction(request.app.state.engine) as conn:
        db.delete_all_rows(conn)
        if body.data == "sample":
            sample(conn, date.today())
        elif body.data == "stress":
            stress(conn, date.today())
        return db.count_rows(conn)
