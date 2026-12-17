"""Contacts: list, add, read, edit, delete, delete-impact (R1, R2, R3.2, R8)."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import Connection, delete, func, insert, select, update

from accountable.crm.routers.deals import deal_rows
from accountable.crm.schemas import Contact, ContactCreate, ContactDetail, ContactUpdate, FieldErrors, sent_fields
from accountable.crm.tables import activities, contacts, deals, organizations
from accountable.crm.timeline import contact_timeline
from accountable.deps import Conn, Today

router = APIRouter()


TimelineLimit = Annotated[int, Query(ge=1, le=200)]
TimelineOffset = Annotated[int, Query(ge=0)]
MISSING = "This contact no longer exists."


def contact_query():
    """Contacts with their organization's name, in one query."""
    return (
        select(contacts, organizations.c.name.label("organization_name"))
        .select_from(contacts.outerjoin(organizations, contacts.c.organization_id == organizations.c.id))
        .order_by(contacts.c.name, contacts.c.id)
    )


def contact_rows(conn: Connection, *where) -> list[Contact]:
    return [Contact.model_validate(row) for row in conn.execute(contact_query().where(*where))]


def get_contact(conn: Connection, contact_id: int) -> Contact:
    rows = contact_rows(conn, contacts.c.id == contact_id)
    if not rows:
        raise HTTPException(404, MISSING)
    return rows[0]


def check_organization(conn: Connection, organization_id: int | None) -> None:
    if organization_id is not None and conn.execute(select(organizations.c.id).where(organizations.c.id == organization_id)).first() is None:
        raise FieldErrors({"organization_id": "That organization no longer exists. Choose another."})


@router.get("/contacts")
def list_contacts(conn: Conn) -> list[Contact]:
    return contact_rows(conn)


@router.post("/contacts", status_code=201)
def add_contact(body: ContactCreate, conn: Conn) -> Contact:
    check_organization(conn, body.organization_id)
    contact_id = conn.execute(insert(contacts).values(**body.model_dump())).inserted_primary_key[0]
    return get_contact(conn, contact_id)


@router.get("/contacts/{contact_id}")
def read_contact(contact_id: int, conn: Conn, today: Today) -> ContactDetail:
    contact = get_contact(conn, contact_id)
    return ContactDetail(**contact.model_dump(), deals=deal_rows(conn, today, deals.c.main_contact_id == contact_id))


@router.patch("/contacts/{contact_id}")
def edit_contact(contact_id: int, body: ContactUpdate, conn: Conn) -> Contact:
    get_contact(conn, contact_id)
    values = sent_fields(body)
    if "organization_id" in values:
        check_organization(conn, values["organization_id"])
    if values:
        conn.execute(update(contacts).where(contacts.c.id == contact_id).values(**values))
    return get_contact(conn, contact_id)


@router.get("/contacts/{contact_id}/delete-impact")
def contact_delete_impact(contact_id: int, conn: Conn) -> dict[str, int]:
    """Their deals stay, with no main contact. Their own activities are deleted (R8.1)."""
    get_contact(conn, contact_id)
    count = lambda table, column: conn.execute(select(func.count()).select_from(table).where(column == contact_id)).scalar_one()  # noqa: E731
    return {"deals": count(deals, deals.c.main_contact_id), "activities": count(activities, activities.c.contact_id)}


@router.delete("/contacts/{contact_id}", status_code=204)
def delete_contact(contact_id: int, conn: Conn) -> Response:
    get_contact(conn, contact_id)
    conn.execute(delete(contacts).where(contacts.c.id == contact_id))
    return Response(status_code=204)


@router.get("/contacts/{contact_id}/timeline")
def read_contact_timeline(contact_id: int, conn: Conn, limit: TimelineLimit = 50, offset: TimelineOffset = 0) -> dict:
    get_contact(conn, contact_id)
    return contact_timeline(conn, contact_id, limit, offset)
