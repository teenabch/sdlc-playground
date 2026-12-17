"""Spec R9.2 and R10.1: the sample data and the stress data."""

import itertools
from collections import Counter
from datetime import UTC, date, datetime, timedelta
from urllib.parse import urlparse

import pytest
from sqlalchemy import select

from accountable import db
from accountable.crm import rules
from accountable.crm.sample_data import add_months, sample, stress
from accountable.crm.tables import activities, contacts, deals, organizations, stage_changes

SEED_DAYS = [
    date(2026, 12, 16),
    date(2026, 12, 1),
    date(2027, 1, 1),
    date(2027, 1, 31),
    date(2028, 2, 29),
    date(2026, 3, 31),
]


def local_date(stored: datetime) -> date:
    return stored.replace(tzinfo=UTC).astimezone().date()


def end_of_seed_day(today: date) -> datetime:
    """Midnight at the end of the seed day, as stored (UTC, no zone)."""
    return rules.to_stored(datetime.combine(today + timedelta(days=1), datetime.min.time()).astimezone())


def load(conn):
    return {
        name: conn.execute(select(table).order_by(table.c.id)).all()
        for name, table in [
            ("organizations", organizations),
            ("contacts", contacts),
            ("deals", deals),
            ("activities", activities),
            ("stage_changes", stage_changes),
        ]
    }


@pytest.fixture(scope="module", params=SEED_DAYS, ids=str)
def seeded(request, tmp_path_factory):
    today = request.param
    path = tmp_path_factory.mktemp("sample") / "sample.db"
    db.migrate(path)
    engine = db.make_engine(path)
    with engine.begin() as conn:
        sample(conn, today)
    with engine.connect() as conn:
        data = load(conn)
    engine.dispose()
    return today, data


def test_sizes(seeded):
    _, data = seeded
    assert len(data["organizations"]) == 16
    assert len(data["contacts"]) == 50
    assert len(data["deals"]) == 60
    assert len(data["activities"]) == 150


def test_organizations_span_at_least_six_industries(seeded):
    _, data = seeded
    assert len({o.industry for o in data["organizations"]}) >= 6


def test_contacts_at_every_status_and_one_with_no_organization(seeded):
    _, data = seeded
    assert {c.status for c in data["contacts"]} == {"lead", "qualified", "customer"}
    assert any(c.organization_id is None for c in data["contacts"])


def test_deals_at_every_stage_and_one_with_no_main_contact(seeded):
    _, data = seeded
    assert {d.stage for d in data["deals"]} == set(rules.STAGE_BY_KEY)
    assert any(d.main_contact_id is None for d in data["deals"])
    assert all(d.organization_id is not None for d in data["deals"])


def test_a_win_in_this_month_and_each_of_the_12_before_it(seeded):
    today, data = seeded
    won_months = {(d.close_date.year, d.close_date.month) for d in data["deals"] if d.stage == "won"}
    for months_ago in range(13):
        first = add_months(today, -months_ago)
        assert (first.year, first.month) in won_months, f"no win {months_ago} months before {today}"


def test_losses_spread_over_the_past_months(seeded):
    _, data = seeded
    lost_months = {(d.close_date.year, d.close_date.month) for d in data["deals"] if d.stage == "lost"}
    assert len(lost_months) >= 6


def test_no_close_date_after_today_for_won_and_lost(seeded):
    today, data = seeded
    assert all(d.close_date <= today for d in data["deals"] if not rules.is_open(d.stage))


def test_open_deals_close_in_each_of_the_next_3_months_and_some_are_late(seeded):
    today, data = seeded
    open_deals = [d for d in data["deals"] if rules.is_open(d.stage)]
    months = {(d.close_date.year, d.close_date.month) for d in open_deals}
    for ahead in (1, 2, 3):
        first = add_months(today, ahead)
        assert (first.year, first.month) in months
    assert sum(rules.is_late(d, today) for d in open_deals) >= 5


def test_the_main_contact_of_every_won_deal_is_a_customer(seeded):
    _, data = seeded
    status = {c.id: c.status for c in data["contacts"]}
    for deal in data["deals"]:
        if deal.stage == "won" and deal.main_contact_id is not None:
            assert status[deal.main_contact_id] == "customer", deal.name


def test_every_deal_past_new_has_a_full_history(seeded):
    _, data = seeded
    changes: dict[int, list] = {}
    for change in data["stage_changes"]:
        changes.setdefault(change.deal_id, []).append(change)
    for deal in data["deals"]:
        history = sorted(changes.get(deal.id, []), key=lambda c: c.changed_at)
        if deal.stage == "new" and not history:
            continue
        assert history, deal.name
        assert history[0].from_stage == "new"
        for before, after in itertools.pairwise(history):
            assert after.from_stage == before.to_stage
        assert history[-1].to_stage == deal.stage


def test_some_history_skips_stages_and_some_moves_back(seeded):
    _, data = seeded
    order = {s.key: i for i, s in enumerate(rules.STAGES)}
    pairs = [(order[c.from_stage], order[c.to_stage]) for c in data["stage_changes"]]
    assert any(to - fr > 1 and to <= order["negotiation"] for fr, to in pairs)
    assert any(to < fr for fr, to in pairs)


def test_dates_are_in_order_created_then_stage_changes_then_close(seeded):
    today, data = seeded
    changes: dict[int, list] = {}
    for change in data["stage_changes"]:
        changes.setdefault(change.deal_id, []).append(change.changed_at)
    end = end_of_seed_day(today)
    for deal in data["deals"]:
        times = sorted(changes.get(deal.id, []))
        assert all(deal.created_at < t <= end for t in times), deal.name
        assert local_date(deal.created_at) <= deal.close_date, deal.name
        if not rules.is_open(deal.stage):
            assert deal.close_date == local_date(times[-1]), deal.name


def test_records_exist_before_their_activities_and_deals(seeded):
    today, data = seeded
    created = {("contact", c.id): c.created_at for c in data["contacts"]}
    created |= {("deal", d.id): d.created_at for d in data["deals"]}
    organizations_created = {o.id: o.created_at for o in data["organizations"]}
    for contact in data["contacts"]:
        if contact.organization_id:
            assert organizations_created[contact.organization_id] < contact.created_at
    for deal in data["deals"]:
        if deal.main_contact_id:
            assert created[("contact", deal.main_contact_id)] < deal.created_at
    for activity in data["activities"]:
        key = ("contact", activity.contact_id) if activity.contact_id else ("deal", activity.deal_id)
        assert created[key] < activity.occurred_at
        assert local_date(activity.occurred_at) < today


def test_activities_of_all_three_types_with_follow_ups(seeded):
    today, data = seeded
    rows = data["activities"]
    assert set(Counter(a.type for a in rows)) == {"note", "call", "email"}
    pending = [a for a in rows if a.follow_up_date and not a.follow_up_done]
    assert sum(a.follow_up_date < today for a in pending) >= 5
    assert sum(today <= a.follow_up_date <= today + timedelta(days=14) for a in pending) >= 8
    assert sum(bool(a.follow_up_date and a.follow_up_done) for a in rows) >= 5
    assert all(a.follow_up_date >= local_date(a.occurred_at) for a in rows if a.follow_up_date)


def test_activities_on_closed_deals_happen_before_they_closed(seeded):
    _, data = seeded
    closed = {d.id: d.close_date for d in data["deals"] if not rules.is_open(d.stage)}
    for activity in data["activities"]:
        if activity.deal_id in closed:
            assert local_date(activity.occurred_at) <= closed[activity.deal_id]


def test_recent_activity_looks_like_real_work(seeded):
    """The dashboard's 10 newest entries mix activities with stage changes, at different times."""
    _, data = seeded
    entries = [("activity", a.occurred_at) for a in data["activities"]] + [
        ("stage_change", c.changed_at) for c in data["stage_changes"]
    ]
    newest = sorted(entries, key=lambda e: e[1], reverse=True)[:10]
    assert any(kind == "activity" for kind, _ in newest), newest
    assert max(Counter(at for _, at in newest).values()) <= 2, newest


def test_only_example_addresses(seeded):
    _, data = seeded
    for contact in data["contacts"]:
        assert contact.email.endswith(".example")
    for organization in data["organizations"]:
        url = urlparse(organization.website)
        assert url.scheme == "https" and url.hostname.endswith(".example")


def test_positions_are_unique_in_each_column(seeded):
    _, data = seeded
    seen = Counter((d.stage, d.position) for d in data["deals"])
    assert max(seen.values()) == 1


def test_two_runs_give_the_same_records(tmp_path):
    def run(name):
        path = tmp_path / name
        db.migrate(path)
        engine = db.make_engine(path)
        with engine.begin() as conn:
            sample(conn, date(2026, 12, 16))
        with engine.connect() as conn:
            data = load(conn)
        engine.dispose()
        return data

    assert run("one.db") == run("two.db")


def test_stress_reaches_the_r10_1_sizes(tmp_path):
    today = date(2026, 12, 16)
    path = tmp_path / "stress.db"
    db.migrate(path)
    engine = db.make_engine(path)
    with engine.begin() as conn:
        stress(conn, today)
    with engine.connect() as conn:
        counts = db.count_rows(conn)
        all_deals = conn.execute(select(deals)).all()
    engine.dispose()
    assert counts["contacts"] == 1000
    assert counts["deals"] == 500
    assert counts["activities"] == 5000
    recent_wins = [d for d in all_deals if d.stage == "won" and d.close_date > today - timedelta(days=30)]
    assert len(recent_wins) >= 50  # a long Won column on the board
    assert all(d.close_date <= today for d in all_deals if not rules.is_open(d.stage))
