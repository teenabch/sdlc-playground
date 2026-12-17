"""Organizations: list, add, read, edit, delete, delete-impact (R1, R2, R3.1, R8)."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import Connection, delete, func, insert, select, update

from accountable.crm.routers.contacts import contact_rows
from accountable.crm.routers.deals import deal_rows
from accountable.crm.rules import OPEN_STAGES
from accountable.crm.schemas import (
    Organization,
    OrganizationCreate,
    OrganizationDetail,
    OrganizationRow,
    OrganizationUpdate,
    sent_fields,
)
from accountable.crm.tables import contacts, deals, organizations
from accountable.crm.timeline import organization_timeline
from accountable.deps import Conn, Today

router = APIRouter()


TimelineLimit = Annotated[int, Query(ge=1, le=200)]
TimelineOffset = Annotated[int, Query(ge=0)]
MISSING = "This organization no longer exists."


def get_organization(conn: Connection, organization_id: int) -> Organization:
    row = conn.execute(select(organizations).where(organizations.c.id == organization_id)).first()
    if row is None:
        raise HTTPException(404, MISSING)
    return Organization.model_validate(row)


@router.get("/organizations")
def list_organizations(conn: Conn) -> list[OrganizationRow]:
    """Every row, with its counts and open value from grouped subqueries: no query per row."""
    contact_counts = (
        select(contacts.c.organization_id, func.count().label("contact_count"))
        .group_by(contacts.c.organization_id)
        .subquery()
    )
    open_deals = (
        select(deals.c.organization_id, func.count().label("open_deal_count"), func.sum(deals.c.value).label("open_value"))
        .where(deals.c.stage.in_(OPEN_STAGES))
        .group_by(deals.c.organization_id)
        .subquery()
    )
    query = (
        select(
            organizations,
            func.coalesce(contact_counts.c.contact_count, 0).label("contact_count"),
            func.coalesce(open_deals.c.open_deal_count, 0).label("open_deal_count"),
            func.coalesce(open_deals.c.open_value, 0).label("open_value"),
        )
        .select_from(
            organizations.outerjoin(contact_counts, contact_counts.c.organization_id == organizations.c.id).outerjoin(
                open_deals, open_deals.c.organization_id == organizations.c.id
            )
        )
        .order_by(organizations.c.name, organizations.c.id)
    )
    return [OrganizationRow.model_validate(row) for row in conn.execute(query)]


@router.post("/organizations", status_code=201)
def add_organization(body: OrganizationCreate, conn: Conn) -> Organization:
    organization_id = conn.execute(insert(organizations).values(**body.model_dump())).inserted_primary_key[0]
    return get_organization(conn, organization_id)


@router.get("/organizations/{organization_id}")
def read_organization(organization_id: int, conn: Conn, today: Today) -> OrganizationDetail:
    organization = get_organization(conn, organization_id)
    return OrganizationDetail(
        **organization.model_dump(),
        contacts=contact_rows(conn, contacts.c.organization_id == organization_id),
        deals=deal_rows(conn, today, deals.c.organization_id == organization_id),
    )


@router.patch("/organizations/{organization_id}")
def edit_organization(organization_id: int, body: OrganizationUpdate, conn: Conn) -> Organization:
    get_organization(conn, organization_id)
    values = sent_fields(body)
    if values:
        conn.execute(update(organizations).where(organizations.c.id == organization_id).values(**values))
    return get_organization(conn, organization_id)


@router.get("/organizations/{organization_id}/delete-impact")
def organization_delete_impact(organization_id: int, conn: Conn) -> dict[str, int]:
    """Its contacts and deals stay, with no organization (R8.1)."""
    get_organization(conn, organization_id)
    count = lambda table: conn.execute(select(func.count()).select_from(table).where(table.c.organization_id == organization_id)).scalar_one()  # noqa: E731
    return {"contacts": count(contacts), "deals": count(deals)}


@router.delete("/organizations/{organization_id}", status_code=204)
def delete_organization(organization_id: int, conn: Conn) -> Response:
    get_organization(conn, organization_id)
    conn.execute(delete(organizations).where(organizations.c.id == organization_id))
    return Response(status_code=204)


@router.get("/organizations/{organization_id}/timeline")
def read_organization_timeline(organization_id: int, conn: Conn, limit: TimelineLimit = 50, offset: TimelineOffset = 0) -> dict:
    get_organization(conn, organization_id)
    return organization_timeline(conn, organization_id, limit, offset)
