"""Spec R8: what deleting does to the linked records, and the counts the dialog shows."""

import pytest
from factories import NOW
from sqlalchemy import insert

from accountable.crm.tables import stage_changes


def post(client, path, body):
    reply = client.post(f"/api{path}", json=body)
    assert reply.status_code == 201, reply.text
    return reply.json()


@pytest.fixture
def records(client):
    org = post(client, "/organizations", {"name": "Northwind Ltd"})
    ana = post(client, "/contacts", {"name": "Ana Ruiz", "organization_id": org["id"]})
    sam = post(client, "/contacts", {"name": "Sam Carter", "organization_id": org["id"]})
    open_deal = post(
        client,
        "/deals",
        {
            "name": "Website rebuild",
            "organization_id": org["id"],
            "main_contact_id": ana["id"],
            "stage": "proposal",
            "value": 10000,
            "close_date": "2027-01-15",
        },
    )
    won = post(
        client,
        "/deals",
        {
            "name": "Support plan",
            "organization_id": org["id"],
            "main_contact_id": ana["id"],
            "stage": "won",
            "value": 8000,
            "close_date": "2026-12-01",
        },
    )
    for text in ("Call one", "Call two", "Call three"):
        post(client, "/activities", {"description": text, "contact_id": ana["id"]})
    post(client, "/activities", {"description": "On the deal", "deal_id": open_deal["id"]})
    client.patch(f"/api/deals/{open_deal['id']}", json={"stage": "negotiation"})
    return {"org": org, "ana": ana, "sam": sam, "open": open_deal, "won": won}


def impact(client, path):
    reply = client.get(f"/api{path}/delete-impact")
    assert reply.status_code == 200
    return reply.json()


def test_deleting_an_organization(client, records):
    org = records["org"]
    assert impact(client, f"/organizations/{org['id']}") == {"contacts": 2, "deals": 2}
    client.delete(f"/api/organizations/{org['id']}")
    for contact in (records["ana"], records["sam"]):
        assert client.get(f"/api/contacts/{contact['id']}").json()["organization_id"] is None
    for deal in (records["open"], records["won"]):
        row = client.get(f"/api/deals/{deal['id']}").json()
        assert (row["organization_id"], row["organization_name"]) == (None, None)


def test_deleting_a_contact(client, records):
    ana = records["ana"]
    assert impact(client, f"/contacts/{ana['id']}") == {"deals": 2, "activities": 3}
    client.delete(f"/api/contacts/{ana['id']}")
    for deal in (records["open"], records["won"]):
        row = client.get(f"/api/deals/{deal['id']}").json()
        assert (row["main_contact_id"], row["main_contact_name"]) == (None, None)


def test_a_deals_activities_stay_when_its_main_contact_is_deleted(client, records):
    client.delete(f"/api/contacts/{records['ana']['id']}")
    assert (
        impact(client, f"/deals/{records['open']['id']}")["timeline_entries"] == 2
    )  # the activity and the stage change


def test_a_won_deal_stays_after_its_organization_and_contact_are_deleted(client, records):
    client.delete(f"/api/organizations/{records['org']['id']}")
    client.delete(f"/api/contacts/{records['ana']['id']}")
    won = client.get(f"/api/deals/{records['won']['id']}").json()
    assert (won["stage"], won["value"], won["close_date"]) == ("won", 8000, "2026-12-01")
    assert [d["id"] for d in client.get("/api/deals").json() if d["stage"] == "won"] == [won["id"]]


def test_deleting_a_deal_removes_its_activities_and_stage_changes(client, records, engine):
    deal = records["open"]
    with engine.begin() as conn:
        conn.execute(
            insert(stage_changes).values(
                deal_id=deal["id"], from_stage="new", to_stage="proposal", changed_at=NOW, created_at=NOW
            )
        )
    assert impact(client, f"/deals/{deal['id']}") == {"timeline_entries": 3, "won": False, "value": 10000}
    client.delete(f"/api/deals/{deal['id']}")
    assert impact(client, f"/contacts/{records['ana']['id']}") == {"deals": 1, "activities": 3}
    with engine.connect() as conn:
        from sqlalchemy import func, select

        from accountable.crm.tables import activities

        assert conn.execute(select(func.count()).select_from(stage_changes)).scalar_one() == 0
        assert (
            conn.execute(
                select(func.count()).select_from(activities).where(activities.c.deal_id == deal["id"])
            ).scalar_one()
            == 0
        )


def test_the_delete_impact_of_a_won_deal_says_so(client, records):
    assert impact(client, f"/deals/{records['won']['id']}") == {"timeline_entries": 0, "won": True, "value": 8000}


def test_the_counts_match_what_really_happens(client, records, engine):
    from sqlalchemy import func, select

    from accountable.crm.tables import activities, contacts, deals

    org_counts = impact(client, f"/organizations/{records['org']['id']}")
    contact_counts = impact(client, f"/contacts/{records['ana']['id']}")
    with engine.connect() as conn:
        activities_before = conn.execute(select(func.count()).select_from(activities)).scalar_one()

    client.delete(f"/api/contacts/{records['ana']['id']}")
    client.delete(f"/api/organizations/{records['org']['id']}")
    with engine.connect() as conn:
        count = lambda q: conn.execute(q).scalar_one()
        assert count(select(func.count()).select_from(contacts)) == org_counts["contacts"] - 1  # Ana was deleted too
        assert count(select(func.count()).select_from(deals)) == org_counts["deals"]
        assert (
            count(select(func.count()).select_from(deals).where(deals.c.main_contact_id.is_(None)))
            == contact_counts["deals"]
        )
        assert count(select(func.count()).select_from(activities)) == activities_before - contact_counts["activities"]


def test_delete_impact_for_a_missing_record_is_404(client):
    for path in ("/organizations/999", "/contacts/999", "/deals/999"):
        assert client.get(f"/api{path}/delete-impact").status_code == 404
