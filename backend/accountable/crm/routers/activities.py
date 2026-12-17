"""Activities: log, edit (including marking a follow-up done), delete (R1.1, R4).

Read through the timelines (phase 5). An activity's contact or deal can't change.
"""

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import Connection, delete, insert, select, update

from accountable.crm.rules import to_stored
from accountable.crm.schemas import Activity, ActivityCreate, ActivityUpdate, FieldErrors, sent_fields
from accountable.crm.tables import activities, contacts, deals
from accountable.deps import Conn, Now

router = APIRouter()
MISSING = "This activity no longer exists."
FIXED_LINK = "An activity's contact or deal can't be changed."


def get_activity(conn: Connection, activity_id: int) -> Activity:
    row = conn.execute(select(activities).where(activities.c.id == activity_id)).first()
    if row is None:
        raise HTTPException(404, MISSING)
    return Activity.model_validate(row)


@router.post("/activities", status_code=201)
def log_activity(body: ActivityCreate, conn: Conn, now: Now) -> Activity:
    if (body.contact_id is None) == (body.deal_id is None):
        raise FieldErrors({"contact_id": "Choose a contact or a deal."})
    table, record_id, field = (
        (contacts, body.contact_id, "contact_id") if body.contact_id is not None else (deals, body.deal_id, "deal_id")
    )
    if conn.execute(select(table.c.id).where(table.c.id == record_id)).first() is None:
        raise FieldErrors({field: f"That {'contact' if table is contacts else 'deal'} no longer exists."})
    values = body.model_dump()
    values["occurred_at"] = values["occurred_at"] or to_stored(now)
    activity_id = conn.execute(insert(activities).values(**values).returning(activities.c.id)).scalar_one()
    return get_activity(conn, activity_id)


@router.patch("/activities/{activity_id}")
def edit_activity(activity_id: int, body: ActivityUpdate, conn: Conn) -> Activity:
    current = get_activity(conn, activity_id)
    values = sent_fields(body, not_null=("occurred_at", "follow_up_done"))
    for field in ("contact_id", "deal_id"):
        if field in values and values.pop(field) != getattr(current, field):
            raise FieldErrors({field: FIXED_LINK})
    if values:
        conn.execute(update(activities).where(activities.c.id == activity_id).values(**values))
    return get_activity(conn, activity_id)


@router.delete("/activities/{activity_id}", status_code=204)
def delete_activity(activity_id: int, conn: Conn) -> Response:
    get_activity(conn, activity_id)
    conn.execute(delete(activities).where(activities.c.id == activity_id))
    return Response(status_code=204)
