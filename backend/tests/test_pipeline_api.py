"""Spec R5.7 to R5.11: the board's columns and totals, and moves."""

from datetime import date, timedelta

import pytest
from factories import add_contact, add_deal, add_organization

TODAY = date(2026, 12, 16)


def board(client):
    reply = client.get("/api/pipeline")
    assert reply.status_code == 200
    data = reply.json()
    return data, {c["stage"]: c for c in data["columns"]}


@pytest.fixture
def deals_on_board(client, engine):
    with engine.begin() as conn:
        org = add_organization(conn, "Northwind Ltd")
        ana = add_contact(conn, "Ana Ruiz", organization_id=org)
        ids = {
            "new": add_deal(
                conn, "New one", stage="new", value=10000, probability=5, organization_id=org, main_contact_id=ana
            ),
            "qualified_late": add_deal(
                conn, "Late one", stage="qualified", value=20000, probability=20, close_date=TODAY - timedelta(days=1)
            ),
            "proposal": add_deal(conn, "Proposal one", stage="proposal", value=12350, probability=5, close_date=TODAY),
            "negotiation": add_deal(conn, "Big one", stage="negotiation", value=50000, probability=70),
            "won_recent": add_deal(
                conn, "Won lately", stage="won", value=7000, probability=100, close_date=TODAY - timedelta(days=29)
            ),
            "won_old": add_deal(
                conn, "Won long ago", stage="won", value=9000, probability=100, close_date=TODAY - timedelta(days=30)
            ),
            "lost_today": add_deal(conn, "Lost today", stage="lost", value=3000, probability=0, close_date=TODAY),
        }
    return {"org": org, "ana": ana, **ids}


def test_six_columns_in_order(client, deals_on_board):
    data, _ = board(client)
    assert [c["stage"] for c in data["columns"]] == ["new", "qualified", "proposal", "negotiation", "won", "lost"]
    assert [c["label"] for c in data["columns"]] == ["New", "Qualified", "Proposal", "Negotiation", "Won", "Lost"]


def test_open_columns_hold_every_open_deal(client, deals_on_board):
    _, columns = board(client)
    assert [d["name"] for d in columns["qualified"]["deals"]] == ["Late one"]
    assert columns["qualified"]["deals"][0]["is_late"] is True
    assert columns["proposal"]["deals"][0]["is_late"] is False


def test_won_and_lost_hold_only_the_last_30_days(client, deals_on_board):
    data, columns = board(client)
    assert [d["name"] for d in columns["won"]["deals"]] == ["Won lately"]
    assert [d["name"] for d in columns["lost"]["deals"]] == ["Lost today"]
    assert data["closed_since"] == (TODAY - timedelta(days=29)).isoformat()


def test_column_and_board_totals(client, deals_on_board):
    data, columns = board(client)
    assert (columns["new"]["count"], columns["new"]["value"], columns["new"]["expected_revenue"]) == (1, 10000, 500)
    assert columns["proposal"]["expected_revenue"] == 618  # 12350 x 5%, the half rounded up
    assert (columns["won"]["count"], columns["won"]["value"], columns["won"]["expected_revenue"]) == (1, 7000, None)
    # Won and Lost are left out of the board's totals.
    assert data["totals"] == {"count": 4, "value": 92350, "expected_revenue": 500 + 4000 + 618 + 35000, "late_count": 1}


def test_cards_carry_what_the_card_shows(client, deals_on_board):
    _, columns = board(client)
    card = columns["new"]["deals"][0]
    assert (card["name"], card["value"], card["probability"], card["organization_name"], card["main_contact_name"]) == (
        "New one",
        10000,
        5,
        "Northwind Ltd",
        "Ana Ruiz",
    )


def test_cards_are_in_position_order(client, engine):
    with engine.begin() as conn:
        for name, position in [("third", 3.0), ("first", -1.0), ("second", 0.5)]:
            add_deal(conn, name, stage="proposal", position=position)
    _, columns = board(client)
    assert [d["name"] for d in columns["proposal"]["deals"]] == ["first", "second", "third"]


def move(client, deal_id, stage, after_id=None, status=200):
    reply = client.post(f"/api/deals/{deal_id}/move", json={"stage": stage, "after_id": after_id})
    assert reply.status_code == status, reply.text
    return reply.json()


def test_move_to_won_returns_what_else_changed(client, deals_on_board):
    moved = move(client, deals_on_board["new"], "won")
    assert (moved["stage"], moved["probability"], moved["close_date"]) == ("won", 100, TODAY.isoformat())
    assert moved["stage_changed"] is True and moved["close_date_set"] is True
    assert moved["new_customer"] == {"id": deals_on_board["ana"], "name": "Ana Ruiz"}
    _, columns = board(client)
    assert columns["won"]["deals"][0]["id"] == deals_on_board["new"]


def test_move_to_an_open_stage(client, deals_on_board):
    moved = move(client, deals_on_board["new"], "qualified", after_id=deals_on_board["qualified_late"])
    assert (moved["probability"], moved["stage_changed"], moved["close_date_set"], moved["new_customer"]) == (
        20,
        True,
        False,
        None,
    )
    _, columns = board(client)
    assert [d["id"] for d in columns["qualified"]["deals"]] == [deals_on_board["qualified_late"], deals_on_board["new"]]


def test_a_move_within_its_column_returns_no_stage_change(client, engine, deals_on_board):
    with engine.begin() as conn:
        other = add_deal(conn, "Another proposal", stage="proposal", position=10.0)
    moved = move(client, deals_on_board["proposal"], "proposal", after_id=other)
    assert moved["stage_changed"] is False and moved["probability"] == 5
    _, columns = board(client)
    assert [d["id"] for d in columns["proposal"]["deals"]] == [other, deals_on_board["proposal"]]


def test_a_move_after_a_card_in_another_column_is_refused(client, deals_on_board):
    reply = client.post(
        f"/api/deals/{deals_on_board['new']}/move",
        json={"stage": "proposal", "after_id": deals_on_board["negotiation"]},
    )
    assert reply.status_code == 422
    assert "after_id" in reply.json()["errors"]
    _, columns = board(client)
    assert [d["name"] for d in columns["new"]["deals"]] == ["New one"]


def test_moving_a_missing_deal_is_404(client):
    assert client.post("/api/deals/999/move", json={"stage": "won"}).status_code == 404


def test_an_empty_board(client):
    data, columns = board(client)
    assert all(c["count"] == 0 and c["deals"] == [] for c in columns.values())
    assert data["totals"] == {"count": 0, "value": 0, "expected_revenue": 0, "late_count": 0}
