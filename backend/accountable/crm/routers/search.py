"""GET /search?q=: the top bar's search across organizations, contacts and deals (R7).

Names match ignoring case, anywhere in the name. Contacts also match on email, and deals on
their organization's name. Up to 5 results per type, grouped.
"""

from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import or_, select

from accountable.crm.tables import contacts, deals, organizations
from accountable.deps import Conn

router = APIRouter()
PER_TYPE = 5


@router.get("/search")
def search(conn: Conn, q: Annotated[str, Query(max_length=200)] = "") -> dict:
    text = q.strip()
    if not text:
        return {"organizations": [], "contacts": [], "deals": []}
    match = lambda column: column.icontains(text, autoescape=True)  # noqa: E731

    found_organizations = conn.execute(
        select(organizations.c.id, organizations.c.name, organizations.c.industry)
        .where(match(organizations.c.name))
        .order_by(organizations.c.name, organizations.c.id)
        .limit(PER_TYPE)
    ).all()
    found_contacts = conn.execute(
        select(contacts.c.id, contacts.c.name, contacts.c.email, organizations.c.name.label("organization_name"))
        .select_from(contacts.outerjoin(organizations, contacts.c.organization_id == organizations.c.id))
        .where(or_(match(contacts.c.name), match(contacts.c.email)))
        .order_by(contacts.c.name, contacts.c.id)
        .limit(PER_TYPE)
    ).all()
    found_deals = conn.execute(
        select(deals.c.id, deals.c.name, deals.c.stage, organizations.c.name.label("organization_name"))
        .select_from(deals.outerjoin(organizations, deals.c.organization_id == organizations.c.id))
        .where(or_(match(deals.c.name), match(organizations.c.name)))
        .order_by(deals.c.name, deals.c.id)
        .limit(PER_TYPE)
    ).all()
    return {
        "organizations": [row._asdict() for row in found_organizations],
        "contacts": [row._asdict() for row in found_contacts],
        "deals": [row._asdict() for row in found_deals],
    }
