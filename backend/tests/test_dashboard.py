"""Spec R6: every dashboard figure, on a small dataset with known answers."""

from datetime import date, datetime, timedelta

import pytest
from factories import add_activity, add_contact, add_deal, add_organization

from accountable.deps import get_now, get_today

TODAY = date(2026, 12, 16)
RANGES = ("3m", "6m", "12m", "ytd")


def dashboard(client, range_key="12m"):
    reply = client.get("/api/dashboard", params={"range": range_key})
    assert reply.status_code == 200, reply.text
    return reply.json()


def fix_today(client, today: date):
    client.app.dependency_overrides[get_today] = lambda: today
    client.app.dependency_overrides[get_now] = lambda: datetime(today.year, today.month, today.day, 12).astimezone()


@pytest.fixture
def closed_deals(engine):
    with engine.begin() as conn:
        org = add_organization(conn)
        won = lambda name, value, day: add_deal(
            conn, name, stage="won", probability=100, value=value, close_date=day, organization_id=org
        )
        lost = lambda name, value, day: add_deal(
            conn, name, stage="lost", probability=0, value=value, close_date=day, organization_id=org
        )
        ids = {
            "this_month": won("This month", 10000, date(2026, 12, 10)),
            "last_day_nov": won("Last day of November", 20000, date(2026, 11, 30)),
            "first_dec": won("First of December", 5000, date(2026, 12, 1)),
            "june": won("June", 40000, date(2026, 6, 15)),
            "a_year_ago": won("A year ago", 70000, date(2025, 12, 20)),
            "lost_oct": lost("Lost October", 8000, date(2026, 10, 5)),
            "lost_jan": lost("Lost January", 1000, date(2026, 1, 2)),
        }
    return ids


@pytest.mark.parametrize(
    "range_key, revenue, won, lost, start, months",
    [
        ("3m", 35000, 3, 1, "2026-10-01", 3),
        ("6m", 35000, 3, 1, "2026-07-01", 6),
        ("12m", 75000, 4, 2, "2026-01-01", 12),
        ("ytd", 75000, 4, 2, "2026-01-01", 12),
    ],
)
def test_headline_figures_for_each_range(client, closed_deals, range_key, revenue, won, lost, start, months):
    data = dashboard(client, range_key)
    assert data["revenue"] == {"revenue": revenue, "won_count": won, "lost_count": lost}
    assert (data["range"]["start"], data["range"]["end"]) == (start, "2026-12-16")
    assert len(data["monthly"]) == months


def test_range_labels(client):
    labels = {key: dashboard(client, key)["range"]["label"] for key in RANGES}
    assert labels == {"3m": "last 3 months", "6m": "last 6 months", "12m": "last 12 months", "ytd": "this year"}


def test_the_default_range_is_12_months_and_a_bad_one_is_refused(client):
    assert client.get("/api/dashboard").json()["range"]["key"] == "12m"
    assert client.get("/api/dashboard", params={"range": "2y"}).status_code == 422


def test_this_year_in_january_is_just_january(client, engine):
    with engine.begin() as conn:
        add_deal(conn, "New year win", stage="won", probability=100, value=3000, close_date=date(2027, 1, 5))
        add_deal(conn, "December win", stage="won", probability=100, value=9000, close_date=date(2026, 12, 20))
    fix_today(client, date(2027, 1, 10))
    ytd = dashboard(client, "ytd")
    assert [m["month"] for m in ytd["monthly"]] == ["2027-01"]
    assert ytd["revenue"]["revenue"] == 3000
    twelve = dashboard(client, "12m")
    assert (twelve["monthly"][0]["month"], twelve["monthly"][-1]["month"]) == ("2026-02", "2027-01")
    assert twelve["revenue"]["revenue"] == 12000


def test_months_across_a_month_boundary(client, closed_deals):
    monthly = {m["month"]: m for m in dashboard(client)["monthly"]}
    assert (monthly["2026-11"]["revenue"], monthly["2026-11"]["won"]) == (20000, 1)
    assert (monthly["2026-12"]["revenue"], monthly["2026-12"]["won"]) == (15000, 2)
    assert monthly["2026-10"] == {"month": "2026-10", "revenue": 0, "won": 0, "lost": 1, "current": False}


def test_months_with_no_wins_are_zero_and_the_current_month_is_flagged(client, closed_deals):
    monthly = dashboard(client)["monthly"]
    assert [m["month"] for m in monthly] == [f"2026-{n:02d}" for n in range(1, 13)]
    assert monthly[2] == {"month": "2026-03", "revenue": 0, "won": 0, "lost": 0, "current": False}
    assert [m["current"] for m in monthly] == [False] * 11 + [True]


def test_an_edited_close_date_moves_revenue_to_another_month(client, closed_deals):
    client.patch(f"/api/deals/{closed_deals['this_month']}", json={"close_date": "2026-11-15"})
    monthly = {m["month"]: m for m in dashboard(client)["monthly"]}
    assert (monthly["2026-11"]["revenue"], monthly["2026-12"]["revenue"]) == (30000, 5000)


def test_a_reopened_deal_leaves_revenue(client, closed_deals):
    client.patch(f"/api/deals/{closed_deals['this_month']}", json={"stage": "negotiation"})
    data = dashboard(client)
    assert data["revenue"]["revenue"] == 65000
    assert data["pipeline"]["value"] == 10000


def test_a_deal_marked_won_counts_this_month(client, engine):
    with engine.begin() as conn:
        deal = add_deal(conn, "Closing now", stage="negotiation", probability=70, value=12000)
    client.post(f"/api/deals/{deal}/move", json={"stage": "won"})
    current = dashboard(client, "3m")["monthly"][-1]
    assert (current["revenue"], current["won"]) == (12000, 1)


def test_open_pipeline_and_expected_revenue(client, engine, closed_deals):
    with engine.begin() as conn:
        add_deal(conn, "Proposal", stage="proposal", probability=40, value=10000)
        add_deal(conn, "New", stage="new", probability=5, value=12350)
        add_deal(conn, "Late", stage="negotiation", probability=70, value=1000, close_date=TODAY - timedelta(days=1))
    pipeline = dashboard(client, "3m")["pipeline"]
    assert (pipeline["value"], pipeline["count"], pipeline["late_count"]) == (23350, 3, 1)
    assert pipeline["expected_revenue"] == 4000 + 618 + 700
    assert pipeline["expected_share"] == round(5318 / 23350, 4)
    assert pipeline["stages"] == [
        {"stage": "new", "label": "New", "value": 12350, "count": 1},
        {"stage": "qualified", "label": "Qualified", "value": 0, "count": 0},
        {"stage": "proposal", "label": "Proposal", "value": 10000, "count": 1},
        {"stage": "negotiation", "label": "Negotiation", "value": 1000, "count": 1},
    ]
    # Open pipeline is a figure for now: the range doesn't change it.
    assert dashboard(client, "12m")["pipeline"] == pipeline


def test_follow_ups(client, engine):
    with engine.begin() as conn:
        contact = add_contact(conn, "Ana Ruiz")
        deal = add_deal(conn, "Website rebuild")
        on = lambda text, day, **kw: add_activity(
            conn, text, contact_id=contact, occurred_at=datetime(2026, 11, 1, 15), follow_up_date=day, **kw
        )
        on("Overdue newer", date(2026, 12, 10))
        on("Overdue oldest", date(2026, 12, 1))
        on("Due today", TODAY)
        add_activity(
            conn, "In two weeks", deal_id=deal, occurred_at=datetime(2026, 11, 1, 15), follow_up_date=date(2026, 12, 30)
        )
        on("Tomorrow", date(2026, 12, 17))
        on("Day 15", date(2026, 12, 31))
        on("Next month", date(2027, 1, 20))
        on("Done already", date(2026, 12, 5), follow_up_done=True)
        on("No follow-up", None)
    f = dashboard(client)["follow_ups"]
    assert [i["description"] for i in f["overdue"]] == ["Overdue oldest", "Overdue newer"]
    assert [i["days_late"] for i in f["overdue"]] == [15, 6]
    assert [i["description"] for i in f["today"]] == ["Due today"]
    assert [i["description"] for i in f["upcoming"]] == ["Tomorrow", "In two weeks"]
    assert (f["later_count"], f["overdue_count"], f["upcoming_count"]) == (2, 2, 5)
    assert f["overdue"][0]["contact"] == {"id": contact, "name": "Ana Ruiz"}
    assert f["upcoming"][1]["deal"] == {"id": deal, "name": "Website rebuild"}


def test_a_follow_up_marked_done_leaves_the_dashboard(client, engine):
    with engine.begin() as conn:
        contact = add_contact(conn)
        activity = add_activity(conn, "Call back", contact_id=contact, follow_up_date=TODAY)
    assert len(dashboard(client)["follow_ups"]["today"]) == 1
    client.patch(f"/api/activities/{activity}", json={"follow_up_done": True})
    assert dashboard(client)["follow_ups"]["today"] == []
    client.patch(f"/api/activities/{activity}", json={"follow_up_done": False})
    assert len(dashboard(client)["follow_ups"]["today"]) == 1


def test_a_new_follow_up_appears(client, engine):
    with engine.begin() as conn:
        contact = add_contact(conn)
    client.post(
        "/api/activities", json={"description": "Send the quote", "contact_id": contact, "follow_up_date": "2026-12-18"}
    )
    assert [i["description"] for i in dashboard(client)["follow_ups"]["upcoming"]] == ["Send the quote"]


def test_recent_activity_is_the_10_newest_with_nothing_in_the_future(client, engine):
    from factories import add_stage_change

    with engine.begin() as conn:
        contact = add_contact(conn)
        deal = add_deal(conn, "Deal", main_contact_id=contact)
        for n in range(12):
            add_activity(
                conn, f"Past {n}", contact_id=contact, occurred_at=datetime(2026, 12, 1, 15) + timedelta(hours=n)
            )
        add_stage_change(conn, deal, "new", "qualified", changed_at=datetime(2026, 12, 10, 15))
        add_activity(conn, "Tomorrow's call", contact_id=contact, occurred_at=datetime(2026, 12, 17, 15))
    recent = dashboard(client)["recent"]
    assert len(recent) == 10
    assert recent[0]["description"] == "Moved from New to Qualified"
    assert [e["description"] for e in recent[1:]] == [f"Past {n}" for n in range(11, 2, -1)]
    assert "Tomorrow's call" not in [e["description"] for e in recent]


def test_an_empty_database_gives_zeros(client):
    for range_key in RANGES:
        data = dashboard(client, range_key)
        assert data["revenue"] == {"revenue": 0, "won_count": 0, "lost_count": 0}
        assert all(m["revenue"] == m["won"] == m["lost"] == 0 for m in data["monthly"])
        assert data["pipeline"]["expected_share"] == 0
        assert (data["pipeline"]["value"], data["pipeline"]["count"], data["pipeline"]["expected_revenue"]) == (0, 0, 0)
        assert [s["share_of_previous"] for s in data["funnel"]] == [None, 0, 0, 0, 0]
        assert data["follow_ups"]["overdue"] == data["follow_ups"]["today"] == data["follow_ups"]["upcoming"] == []
        assert data["recent"] == []
