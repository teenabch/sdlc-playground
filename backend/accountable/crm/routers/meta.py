"""GET /meta: the fixed lists the frontend needs, and the industries already used (R1.4)."""

from fastapi import APIRouter
from sqlalchemy import select

from accountable.crm.rules import STAGES
from accountable.crm.tables import ACTIVITY_TYPES, STATUSES, organizations
from accountable.deps import Conn

router = APIRouter()


@router.get("/meta")
def get_meta(conn: Conn) -> dict:
    industries = (
        conn.execute(
            select(organizations.c.industry)
            .where(organizations.c.industry.is_not(None))
            .distinct()
            .order_by(organizations.c.industry)
        )
        .scalars()
        .all()
    )
    return {
        "stages": [stage._asdict() for stage in STAGES],
        "statuses": list(STATUSES),
        "activity_types": list(ACTIVITY_TYPES),
        "industries": industries,
    }
