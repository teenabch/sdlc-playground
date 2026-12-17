"""Spec R1, R5.2, R5.6, R12 and D6: adding, reading, editing and deleting records."""

from datetime import date, timedelta

import pytest

TODAY = date(2026, 12, 16)


def post(client, path, body, status=201):
    reply = client.post(f"/api{path}", json=body)
    assert reply.status_code == status, reply.text
    return reply.json()


def patch(client, path, body, status=200):
    reply = client.patch(f"/api{path}", json=body)
    assert reply.status_code == status, reply.text
    return reply.json()


def get(client, path, status=200):
    reply = client.get(f"/api{path}")
    assert reply.status_code == status, reply.text
    return reply.json()


def errors(reply_json):
    return reply_json["errors"]


@pytest.fixture
def org(client):
    return post(
        client, "/organizations", {"name": "Northwind Ltd", "website": "northwind.example", "industry": "Logistics"}
    )


@pytest.fixture
def contact(client, org):
    return post(client, "/contacts", {"name": "Ana Ruiz", "organization_id": org["id"]})


def new_deal(client, org, **fields):
    body = {
        "name": "Website rebuild",
        "organization_id": org["id"],
        "stage": "new",
        "value": 12500,
        "close_date": "2027-02-01",
        **fields,
    }
    return post(client, "/deals", body)


# Organizations


def test_organization_add_read_edit_delete(client):
    added = post(client, "/organizations", {"name": "  Northwind Ltd ", "industry": "Logistics", "notes": "Big"})
    assert added["name"] == "Northwind Ltd"
    assert get(client, f"/organizations/{added['id']}")["notes"] == "Big"

    edited = patch(client, f"/organizations/{added['id']}", {"notes": "Bigger"})
    assert (edited["name"], edited["notes"], edited["industry"]) == ("Northwind Ltd", "Bigger", "Logistics")

    assert client.delete(f"/api/organizations/{added['id']}").status_code == 204
    get(client, f"/organizations/{added['id']}", status=404)


def test_organization_page_has_its_contacts_and_deals(client, org, contact):
    deal = new_deal(client, org, main_contact_id=contact["id"])
    page = get(client, f"/organizations/{org['id']}")
    assert [c["id"] for c in page["contacts"]] == [contact["id"]]
    assert [d["id"] for d in page["deals"]] == [deal["id"]]


def test_industries_are_suggested_from_those_used(client, org):
    post(client, "/organizations", {"name": "Other", "industry": "Retail"})
    post(client, "/organizations", {"name": "Again", "industry": "Retail"})
    assert get(client, "/meta")["industries"] == ["Logistics", "Retail"]


def test_meta_lists_the_fixed_values(client):
    meta = get(client, "/meta")
    assert [s["key"] for s in meta["stages"]] == ["new", "qualified", "proposal", "negotiation", "won", "lost"]
    assert meta["statuses"] == ["lead", "qualified", "customer"]
    assert meta["activity_types"] == ["note", "call", "email"]


@pytest.mark.parametrize(
    "given, saved",
    [
        ("northwind.example", "https://northwind.example"),
        ("http://northwind.example/about", "http://northwind.example/about"),
        ("HTTPS://Northwind.example", "HTTPS://Northwind.example"),
        ("northwind.example:8080/x", "https://northwind.example:8080/x"),
        ("", None),
        (None, None),
    ],
)
def test_websites_get_https_added(client, given, saved):
    assert post(client, "/organizations", {"name": "W", "website": given})["website"] == saved


@pytest.mark.parametrize(
    "bad",
    [
        "javascript:alert(1)",
        "JavaScript:alert(1)",
        "data:text/html,hi",
        "ftp://files.example",
        "mailto:a@b.example",
        "http://",
        "https:///x",
        "two words.example",
    ],
)
def test_websites_other_than_http_and_https_are_refused(client, bad):
    reply = client.post("/api/organizations", json={"name": "W", "website": bad})
    assert reply.status_code == 422
    assert errors(reply.json()) == {"website": "Enter a website address starting with http:// or https://."}


def test_an_edit_cannot_save_a_javascript_website(client, org):
    reply = client.patch(f"/api/organizations/{org['id']}", json={"website": "javascript:alert(1)"})
    assert reply.status_code == 422


# Required fields and their messages


@pytest.mark.parametrize("name", [None, "", "   "])
def test_a_name_is_required(client, name):
    body = {} if name is None else {"name": name}
    for path in ("/organizations", "/contacts"):
        reply = client.post(f"/api{path}", json=body)
        assert reply.status_code == 422
        assert errors(reply.json()) == {"name": "Enter a name."}


def test_a_deal_needs_its_required_fields(client):
    reply = client.post("/api/deals", json={})
    assert reply.status_code == 422
    assert errors(reply.json()) == {
        "name": "Enter a name.",
        "organization_id": "Choose an organization.",
        "stage": "Choose a stage.",
        "value": "Enter a value of zero or more, in whole dollars.",
        "close_date": "Enter a close date.",
    }


def test_an_edit_cannot_blank_a_name(client, org):
    reply = client.patch(f"/api/organizations/{org['id']}", json={"name": ""})
    assert errors(reply.json()) == {"name": "Enter a name."}


@pytest.mark.parametrize("value", [-1, 12.5, "lots"])
def test_value_is_a_whole_number_zero_or_more(client, org, value):
    reply = client.post(
        "/api/deals",
        json={"name": "D", "organization_id": org["id"], "stage": "new", "value": value, "close_date": "2027-01-01"},
    )
    assert errors(reply.json()) == {"value": "Enter a value of zero or more, in whole dollars."}


@pytest.mark.parametrize("probability", [-1, 101, 33.3])
def test_probability_is_a_whole_number_from_0_to_100(client, org, probability):
    reply = client.post(
        "/api/deals",
        json={
            "name": "D",
            "organization_id": org["id"],
            "stage": "new",
            "value": 1,
            "probability": probability,
            "close_date": "2027-01-01",
        },
    )
    assert errors(reply.json()) == {"probability": "Enter a probability from 0 to 100."}


def test_value_and_probability_limits_are_allowed(client, org):
    deal = new_deal(client, org, value=0, probability=0)
    assert (deal["value"], deal["probability"]) == (0, 0)
    assert new_deal(client, org, probability=100)["probability"] == 100


def test_a_body_that_is_not_an_object_is_refused(client):
    reply = client.post("/api/organizations", content="[1, 2]", headers={"content-type": "application/json"})
    assert reply.status_code == 422
    assert reply.json() == {"detail": "Send the request body as a JSON object."}


# Contacts


def test_contact_add_read_edit_delete(client, org):
    added = post(
        client, "/contacts", {"name": "Ana Ruiz", "email": "ana@northwind.example", "organization_id": org["id"]}
    )
    assert (added["status"], added["organization_name"]) == ("lead", "Northwind Ltd")
    edited = patch(client, f"/contacts/{added['id']}", {"status": "qualified", "job_title": "CFO"})
    assert (edited["status"], edited["job_title"], edited["email"]) == ("qualified", "CFO", "ana@northwind.example")
    assert client.delete(f"/api/contacts/{added['id']}").status_code == 204
    get(client, f"/contacts/{added['id']}", status=404)


def test_a_contacts_status_can_be_changed_by_hand_but_not_to_nonsense(client, contact):
    assert patch(client, f"/contacts/{contact['id']}", {"status": "customer"})["status"] == "customer"
    reply = client.patch(f"/api/contacts/{contact['id']}", json={"status": "vip"})
    assert errors(reply.json()) == {"status": "Choose a status."}


def test_a_contact_page_has_the_deals_where_they_are_the_main_contact(client, org, contact):
    theirs = new_deal(client, org, main_contact_id=contact["id"])
    new_deal(client, org, name="Not theirs")
    page = get(client, f"/contacts/{contact['id']}")
    assert [d["id"] for d in page["deals"]] == [theirs["id"]]


def test_blank_links_save_as_blank_and_stay_blank(client):
    lead = post(client, "/contacts", {"name": "Lone Lead", "organization_id": None, "email": ""})
    assert (lead["organization_id"], lead["organization_name"], lead["email"]) == (None, None, None)
    edited = patch(client, f"/contacts/{lead['id']}", {"phone": "555-0100"})
    assert edited["organization_id"] is None


def test_a_link_to_a_missing_record_is_refused(client, org):
    reply = client.post("/api/contacts", json={"name": "X", "organization_id": 999})
    assert reply.status_code == 422 and "organization_id" in errors(reply.json())
    reply = client.post(
        "/api/deals",
        json={
            "name": "D",
            "organization_id": org["id"],
            "main_contact_id": 999,
            "stage": "new",
            "value": 1,
            "close_date": "2027-01-01",
        },
    )
    assert reply.status_code == 422 and "main_contact_id" in errors(reply.json())


def test_two_records_can_share_a_name(client):
    a = post(client, "/organizations", {"name": "Acme"})
    b = post(client, "/organizations", {"name": "Acme"})
    assert a["id"] != b["id"]
    post(client, "/contacts", {"name": "Sam Lee"})
    post(client, "/contacts", {"name": "Sam Lee"})
    assert len([c for c in get(client, "/contacts") if c["name"] == "Sam Lee"]) == 2


# Deals


def test_deal_add_read_edit_delete(client, org, contact):
    deal = new_deal(client, org, main_contact_id=contact["id"])
    assert (deal["stage"], deal["probability"], deal["expected_revenue"]) == ("new", 5, 625)
    assert (deal["organization_name"], deal["main_contact_name"]) == ("Northwind Ltd", "Ana Ruiz")
    assert get(client, f"/deals/{deal['id']}")["name"] == "Website rebuild"
    edited = patch(client, f"/deals/{deal['id']}", {"value": 20000})
    assert (edited["value"], edited["expected_revenue"], edited["stage"]) == (20000, 1000, "new")
    assert client.delete(f"/api/deals/{deal['id']}").status_code == 204
    get(client, f"/deals/{deal['id']}", status=404)


def test_a_missing_record_is_404(client):
    for path in ("/organizations/999", "/contacts/999", "/deals/999"):
        reply = client.get(f"/api{path}")
        assert reply.status_code == 404
        assert "no longer exists" in reply.json()["detail"]
    assert client.patch("/api/deals/999", json={"name": "x"}).status_code == 404
    assert client.delete("/api/contacts/999").status_code == 404
    assert client.patch("/api/activities/999", json={"description": "x"}).status_code == 404


def test_a_deal_needs_an_organization_on_create(client):
    reply = client.post(
        "/api/deals",
        json={"name": "D", "organization_id": None, "stage": "new", "value": 1, "close_date": "2027-01-01"},
    )
    assert errors(reply.json()) == {"organization_id": "Choose an organization."}


def test_on_edit_the_organization_is_required_only_if_the_deal_has_one(client, org):
    deal = new_deal(client, org)
    reply = client.patch(f"/api/deals/{deal['id']}", json={"organization_id": None})
    assert errors(reply.json()) == {"organization_id": "Choose an organization."}

    client.delete(f"/api/organizations/{org['id']}")
    edited = patch(client, f"/deals/{deal['id']}", {"name": "Renamed", "organization_id": None})
    assert (edited["name"], edited["organization_id"]) == ("Renamed", None)


def test_a_stage_change_in_the_form_follows_the_rules(client, org, contact):
    deal = new_deal(client, org, main_contact_id=contact["id"], close_date="2027-02-01")
    moved = patch(client, f"/deals/{deal['id']}", {"stage": "proposal"})
    assert (moved["stage"], moved["probability"], moved["close_date"]) == ("proposal", 40, "2027-02-01")

    won = patch(client, f"/deals/{deal['id']}", {"stage": "won", "probability": 100, "close_date": TODAY.isoformat()})
    assert (won["stage"], won["probability"], won["close_date"], won["expected_revenue"]) == (
        "won",
        100,
        "2026-12-16",
        0,
    )
    assert won["new_customer"] == {"id": contact["id"], "name": "Ana Ruiz"}
    assert get(client, f"/contacts/{contact['id']}")["status"] == "customer"


def test_what_the_form_shows_is_saved(client, org):
    """R5.5: an overtyped probability or Won date is kept."""
    deal = new_deal(client, org)
    moved = patch(client, f"/deals/{deal['id']}", {"stage": "qualified", "probability": 35})
    assert moved["probability"] == 35
    won = patch(client, f"/deals/{deal['id']}", {"stage": "won", "close_date": "2026-12-01"})
    assert won["close_date"] == "2026-12-01"


def test_a_probability_set_by_hand_is_kept_until_the_stage_changes(client, org):
    deal = new_deal(client, org, stage="proposal")
    assert patch(client, f"/deals/{deal['id']}", {"probability": 55})["probability"] == 55
    assert patch(client, f"/deals/{deal['id']}", {"name": "Renamed"})["probability"] == 55
    assert patch(client, f"/deals/{deal['id']}", {"stage": "negotiation"})["probability"] == 70


def test_a_new_main_contact_and_won_in_one_edit_makes_the_new_one_a_customer(client, org, contact):
    other = post(client, "/contacts", {"name": "Sam Carter"})
    deal = new_deal(client, org, main_contact_id=contact["id"], stage="negotiation")
    won = patch(client, f"/deals/{deal['id']}", {"stage": "won", "main_contact_id": other["id"]})
    assert won["new_customer"]["name"] == "Sam Carter"
    assert get(client, f"/contacts/{contact['id']}")["status"] == "lead"


def test_a_future_close_date_on_won_or_lost_is_refused(client, org):
    tomorrow = (TODAY + timedelta(days=1)).isoformat()
    reply = client.post(
        "/api/deals",
        json={"name": "D", "organization_id": org["id"], "stage": "won", "value": 1, "close_date": tomorrow},
    )
    assert reply.status_code == 422 and "close_date" in errors(reply.json())

    deal = new_deal(client, org, stage="negotiation")
    reply = client.patch(f"/api/deals/{deal['id']}", json={"stage": "lost", "close_date": tomorrow})
    assert reply.status_code == 422 and "close_date" in errors(reply.json())

    won = patch(client, f"/deals/{deal['id']}", {"stage": "won"})
    reply = client.patch(f"/api/deals/{won['id']}", json={"close_date": tomorrow})
    assert reply.status_code == 422 and "close_date" in errors(reply.json())
    assert patch(client, f"/deals/{won['id']}", {"close_date": "2026-11-30"})["close_date"] == "2026-11-30"


def test_a_failed_edit_changes_nothing(client, org):
    deal = new_deal(client, org, stage="negotiation")
    tomorrow = (TODAY + timedelta(days=1)).isoformat()
    client.patch(f"/api/deals/{deal['id']}", json={"name": "Changed", "stage": "won", "close_date": tomorrow})
    assert get(client, f"/deals/{deal['id']}")["name"] == "Website rebuild"


def test_a_late_deal_is_marked(client, org):
    late = new_deal(client, org, close_date=(TODAY - timedelta(days=1)).isoformat())
    due_today = new_deal(client, org, close_date=TODAY.isoformat())
    assert get(client, f"/deals/{late['id']}")["is_late"] is True
    assert get(client, f"/deals/{due_today['id']}")["is_late"] is False


def test_a_deal_added_at_won_makes_its_contact_a_customer(client, org, contact):
    deal = new_deal(client, org, stage="won", main_contact_id=contact["id"], close_date=TODAY.isoformat())
    assert (deal["probability"], deal["close_date"]) == (100, "2026-12-16")
    assert deal["new_customer"]["id"] == contact["id"]


# Activities


def test_activity_log_edit_delete(client, contact):
    logged = post(
        client,
        "/activities",
        {"type": "call", "description": "Intro call", "contact_id": contact["id"], "follow_up_date": "2026-12-20"},
    )
    assert (logged["type"], logged["follow_up_done"], logged["deal_id"]) == ("call", False, None)
    done = patch(client, f"/activities/{logged['id']}", {"follow_up_done": True})
    assert done["follow_up_done"] is True and done["description"] == "Intro call"
    undone = patch(
        client, f"/activities/{logged['id']}", {"follow_up_done": False, "description": "Intro call, rescheduled"}
    )
    assert (undone["follow_up_done"], undone["description"]) == (False, "Intro call, rescheduled")
    assert client.delete(f"/api/activities/{logged['id']}").status_code == 204
    assert client.delete(f"/api/activities/{logged['id']}").status_code == 404


def test_an_activity_defaults_to_a_note_logged_now(client, contact):
    logged = post(client, "/activities", {"description": "Thought", "contact_id": contact["id"]})
    assert logged["type"] == "note"
    assert logged["occurred_at"].startswith("2026-12-1")  # today, in UTC


def test_an_activity_needs_exactly_one_contact_or_deal(client, org, contact):
    deal = new_deal(client, org)
    for body in ({}, {"contact_id": contact["id"], "deal_id": deal["id"]}):
        reply = client.post("/api/activities", json={"description": "x", **body})
        assert reply.status_code == 422
        assert errors(reply.json()) == {"contact_id": "Choose a contact or a deal."}
    reply = client.post("/api/activities", json={"description": "x", "deal_id": 999})
    assert reply.status_code == 422


def test_an_activity_needs_a_description_and_a_known_type(client, contact):
    reply = client.post("/api/activities", json={"contact_id": contact["id"], "type": "meeting"})
    assert errors(reply.json()) == {"type": "Choose note, call or email.", "description": "Enter a description."}


def test_an_activitys_contact_or_deal_cannot_be_changed(client, org, contact):
    deal = new_deal(client, org)
    logged = post(client, "/activities", {"description": "x", "contact_id": contact["id"]})
    for body in ({"contact_id": None}, {"deal_id": deal["id"]}, {"contact_id": contact["id"] + 1}):
        reply = client.patch(f"/api/activities/{logged['id']}", json=body)
        assert reply.status_code == 422, body
    # Sending the same link back, as an edit form might, is fine.
    assert (
        patch(client, f"/activities/{logged['id']}", {"contact_id": contact["id"], "description": "y"})["description"]
        == "y"
    )


def test_stage_changes_have_no_edit_or_delete_route(client):
    assert client.patch("/api/stage-changes/1", json={}).status_code in (404, 405)
    assert client.delete("/api/stage-changes/1").status_code in (404, 405)


# Lists and times


def test_list_replies_carry_their_counts_and_open_values(client, org, contact):
    new_deal(client, org, value=10000, stage="proposal")
    new_deal(client, org, value=5000)
    new_deal(client, org, value=7000, stage="won", close_date=TODAY.isoformat())
    empty = post(client, "/organizations", {"name": "Empty Co"})
    rows = {o["id"]: o for o in get(client, "/organizations")}
    assert (rows[org["id"]]["contact_count"], rows[org["id"]]["open_deal_count"], rows[org["id"]]["open_value"]) == (
        1,
        2,
        15000,
    )
    assert (
        rows[empty["id"]]["contact_count"],
        rows[empty["id"]]["open_deal_count"],
        rows[empty["id"]]["open_value"],
    ) == (0, 0, 0)


def test_deal_list_carries_names_and_expected_revenue(client, org, contact):
    new_deal(client, org, main_contact_id=contact["id"], value=12350, stage="new")
    row = get(client, "/deals")[0]
    assert (row["organization_name"], row["main_contact_name"], row["expected_revenue"]) == (
        "Northwind Ltd",
        "Ana Ruiz",
        618,
    )


def test_times_end_in_z(client, org, contact):
    logged = post(
        client,
        "/activities",
        {"description": "x", "contact_id": contact["id"], "occurred_at": "2026-12-10T09:30:00-06:00"},
    )
    assert logged["occurred_at"] == "2026-12-10T15:30:00Z"
    for record in (org, contact, get(client, "/organizations")[0], get(client, "/contacts")[0]):
        assert record["created_at"].endswith("Z") and record["updated_at"].endswith("Z")


def test_list_routes_answer_on_an_empty_database(client):
    for path in ("/organizations", "/contacts", "/deals"):
        assert get(client, path) == []


def test_a_request_that_fails_after_writing_rolls_back(client):
    """get_conn: one transaction a request, so a failure partway leaves nothing behind."""
    from sqlalchemy import insert

    from accountable.crm.schemas import FieldErrors
    from accountable.crm.tables import organizations
    from accountable.deps import Conn

    @client.app.post("/api/test-half-write")
    def half_write(conn: Conn):
        conn.execute(insert(organizations).values(name="Half written"))
        raise FieldErrors({"name": "Refused after writing."})

    reply = client.post("/api/test-half-write", json={})
    assert reply.status_code == 422
    assert [o["name"] for o in get(client, "/organizations")] == []


def test_a_write_is_committed(client):
    """A write is committed: another connection sees it. (Committing before the reply is sent,
    rather than just after, is FastAPI's Depends(scope="function"); the test client waits for
    the whole request, so it cannot tell the two apart.)"""
    from accountable import db

    added = post(client, "/organizations", {"name": "Committed"})
    engine = db.make_engine(db.db_path())
    with engine.connect() as conn:
        from sqlalchemy import select

        from accountable.crm.tables import organizations

        assert (
            conn.execute(select(organizations.c.name).where(organizations.c.id == added["id"])).scalar_one()
            == "Committed"
        )
    engine.dispose()
