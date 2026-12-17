"""Spec R3.1 to R3.5 and D5: the merged timelines of deals, contacts and organizations."""

from datetime import datetime, timedelta

import pytest
from factories import add_activity, add_contact, add_deal, add_organization, add_stage_change

T0 = datetime(2026, 12, 1, 15, 0)


def at(hours: int) -> datetime:
    return T0 + timedelta(hours=hours)


def timeline(client, kind, record_id, **params):
    reply = client.get(f"/api/{kind}/{record_id}/timeline", params=params)
    assert reply.status_code == 200, reply.text
    return reply.json()


def descriptions(page):
    return [e["description"] for e in page["entries"]]


@pytest.fixture
def records(client, engine):
    """An organization with two contacts and two deals, and entries at known times."""
    with engine.begin() as conn:
        org = add_organization(conn, "Northwind Ltd")
        other_org = add_organization(conn, "Elsewhere Inc")
        ana = add_contact(conn, "Ana Ruiz", organization_id=org)
        sam = add_contact(conn, "Sam Carter", organization_id=org)
        outsider = add_contact(conn, "Olu Outsider", organization_id=other_org)
        rebuild = add_deal(conn, "Website rebuild", organization_id=org, main_contact_id=ana, stage="negotiation")
        support = add_deal(conn, "Support plan", organization_id=org, main_contact_id=sam)
        foreign = add_deal(conn, "Foreign deal", organization_id=other_org, main_contact_id=ana)
        add_activity(conn, "Ana call", contact_id=ana, occurred_at=at(1))
        add_activity(
            conn,
            "Rebuild email",
            type="email",
            deal_id=rebuild,
            occurred_at=at(2),
            follow_up_date=T0.date(),
            follow_up_done=True,
        )
        add_stage_change(conn, rebuild, "proposal", "negotiation", changed_at=at(3))
        add_activity(conn, "Sam note", type="note", contact_id=sam, occurred_at=at(4))
        add_activity(conn, "Support call", deal_id=support, occurred_at=at(5))
        add_activity(conn, "Foreign note", deal_id=foreign, occurred_at=at(6))
        add_activity(conn, "Outsider call", contact_id=outsider, occurred_at=at(7))
    return {"org": org, "ana": ana, "sam": sam, "rebuild": rebuild, "support": support, "foreign": foreign}


def test_a_deal_timeline_has_its_activities_and_stage_changes_newest_first(client, records):
    page = timeline(client, "deals", records["rebuild"])
    assert descriptions(page) == ["Moved from Proposal to Negotiation", "Rebuild email"]
    change = page["entries"][0]
    assert (change["kind"], change["from_stage"], change["to_stage"]) == ("stage_change", "proposal", "negotiation")
    assert change["at"] == "2026-12-01T18:00:00Z"
    assert page["has_more"] is False


def test_a_contact_timeline_has_their_activities_and_their_deals_entries(client, records):
    page = timeline(client, "contacts", records["ana"])
    # Their own call, plus everything on the deals where they're the main contact.
    assert descriptions(page) == ["Foreign note", "Moved from Proposal to Negotiation", "Rebuild email", "Ana call"]


def test_an_organization_timeline_has_everything_on_its_contacts_and_deals_once(client, records):
    page = timeline(client, "organizations", records["org"])
    assert descriptions(page) == [
        "Support call",
        "Sam note",
        "Moved from Proposal to Negotiation",
        "Rebuild email",
        "Ana call",
    ]
    keys = [(e["kind"], e["id"]) for e in page["entries"]]
    assert len(keys) == len(set(keys))


def test_an_entry_on_a_contact_and_a_deal_of_one_organization_appears_once(client, engine, records):
    """An activity on Ana's deal belongs to both Ana and the deal: it's one row, so it shows once."""
    page = timeline(client, "organizations", records["org"])
    assert descriptions(page).count("Rebuild email") == 1


def test_entries_say_which_contact_or_deal_they_came_from(client, records):
    entries = {e["description"]: e for e in timeline(client, "organizations", records["org"])["entries"]}
    assert entries["Ana call"]["contact"] == {"id": records["ana"], "name": "Ana Ruiz"}
    assert entries["Ana call"]["deal"] is None
    assert entries["Support call"]["deal"] == {"id": records["support"], "name": "Support plan"}
    assert entries["Moved from Proposal to Negotiation"]["deal"]["name"] == "Website rebuild"


def test_a_contacts_timeline_follows_the_deals_current_main_contact(client, records):
    client.patch(f"/api/deals/{records['rebuild']}", json={"main_contact_id": records["sam"]})
    assert "Rebuild email" not in descriptions(timeline(client, "contacts", records["ana"]))
    assert "Rebuild email" in descriptions(timeline(client, "contacts", records["sam"]))
    assert "Rebuild email" in descriptions(timeline(client, "deals", records["rebuild"]))


def test_done_follow_ups_stay_marked_done(client, records):
    email = next(
        e for e in timeline(client, "deals", records["rebuild"])["entries"] if e["description"] == "Rebuild email"
    )
    assert (email["follow_up_date"], email["follow_up_done"], email["type"]) == ("2026-12-01", True, "email")


def test_paging_reaches_the_end_and_is_stable_when_entries_share_a_time(client, engine):
    with engine.begin() as conn:
        contact = add_contact(conn, "Busy Person")
        deal = add_deal(conn, "Busy deal", main_contact_id=contact)
        for n in range(60):
            add_activity(conn, f"Same time {n}", contact_id=contact, occurred_at=T0)
        for n in range(15):
            add_stage_change(conn, deal, "new", "qualified", changed_at=T0)
            add_activity(conn, f"Deal entry {n}", deal_id=deal, occurred_at=T0 + timedelta(minutes=n))

    seen = []
    offset = 0
    while True:
        page = timeline(client, "contacts", contact, limit=50, offset=offset)
        seen += [(e["kind"], e["id"]) for e in page["entries"]]
        offset += 50
        if not page["has_more"]:
            break
    assert len(seen) == 90 == len(set(seen))
    assert offset == 100  # two pages

    again = timeline(client, "contacts", contact, limit=50, offset=0)
    assert [(e["kind"], e["id"]) for e in again["entries"]] == seen[:50]
    times = [e["at"] for e in again["entries"]]
    assert times == sorted(times, reverse=True)


def test_the_first_page_is_50_entries(client, engine):
    with engine.begin() as conn:
        contact = add_contact(conn)
        for n in range(51):
            add_activity(conn, f"Entry {n}", contact_id=contact, occurred_at=T0 + timedelta(minutes=n))
    page = timeline(client, "contacts", contact)
    assert len(page["entries"]) == 50 and page["has_more"] is True
    assert page["entries"][0]["description"] == "Entry 50"


def test_a_timeline_of_a_missing_record_is_404(client):
    for kind in ("organizations", "contacts", "deals"):
        assert client.get(f"/api/{kind}/999/timeline").status_code == 404


def test_an_empty_timeline(client, engine):
    with engine.begin() as conn:
        org = add_organization(conn)
    assert timeline(client, "organizations", org) == {"entries": [], "has_more": False}
