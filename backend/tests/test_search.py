"""Spec R7: the top bar's search."""

import pytest

from factories import add_contact, add_deal, add_organization


def search(client, q):
    reply = client.get("/api/search", params={"q": q})
    assert reply.status_code == 200
    return reply.json()


def names(results, kind):
    return [r["name"] for r in results[kind]]


@pytest.fixture
def records(engine):
    with engine.begin() as conn:
        northwind = add_organization(conn, "Northwind Ltd")
        add_organization(conn, "Southwind Partners")
        add_contact(conn, "Ana Ruiz", email="ana@northwind.example", organization_id=northwind)
        add_contact(conn, "Sam Carter", email="sam.c@globex.example")
        add_deal(conn, "Website rebuild", organization_id=northwind)
        add_deal(conn, "Fleet tracking")


def test_case_is_ignored_and_matches_can_be_anywhere_in_the_name(client, records):
    assert names(search(client, "WIND"), "organizations") == ["Northwind Ltd", "Southwind Partners"]
    assert names(search(client, "rebu"), "deals") == ["Website rebuild"]
    assert names(search(client, "ruiz"), "contacts") == ["Ana Ruiz"]


def test_contacts_match_on_email(client, records):
    assert names(search(client, "globex"), "contacts") == ["Sam Carter"]


def test_deals_match_on_their_organizations_name(client, records):
    assert names(search(client, "northwind"), "deals") == ["Website rebuild"]


def test_results_are_grouped_by_type(client, records):
    results = search(client, "northwind")
    assert set(results) == {"organizations", "contacts", "deals"}
    assert names(results, "organizations") == ["Northwind Ltd"]
    assert names(results, "contacts") == ["Ana Ruiz"]  # by email
    assert results["deals"][0]["organization_name"] == "Northwind Ltd"


def test_up_to_5_results_per_type(client, engine):
    with engine.begin() as conn:
        for n in range(8):
            add_organization(conn, f"Acme {n}")
            add_contact(conn, f"Acme person {n}")
    results = search(client, "acme")
    assert len(results["organizations"]) == 5 and len(results["contacts"]) == 5


def test_wildcards_are_taken_literally(client, engine):
    with engine.begin() as conn:
        add_organization(conn, "100% Juice")
        add_organization(conn, "Under_score")
        add_organization(conn, "Plain")
    assert names(search(client, "%"), "organizations") == ["100% Juice"]
    assert names(search(client, "_"), "organizations") == ["Under_score"]


def test_an_empty_search_finds_nothing(client, records):
    for q in ("", "   "):
        assert search(client, q) == {"organizations": [], "contacts": [], "deals": []}
    assert search(client, "zzz") == {"organizations": [], "contacts": [], "deals": []}
