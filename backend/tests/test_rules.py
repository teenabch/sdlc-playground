"""Spec R5.1 to R5.6 and D6: stages, lateness, adding a deal and changing its stage."""

from datetime import date, timedelta
from types import SimpleNamespace

import pytest
from factories import AT, TODAY, add_contact, add_deal, local_time
from sqlalchemy import select

from accountable.crm import rules
from accountable.crm.rules import change_stage, create_deal, is_late
from accountable.crm.tables import contacts, deals, stage_changes


def deal_row(conn, deal_id):
    return conn.execute(select(deals).where(deals.c.id == deal_id)).one()


def status_of(conn, contact_id):
    return conn.execute(select(contacts.c.status).where(contacts.c.id == contact_id)).scalar_one()


def history(conn, deal_id):
    rows = conn.execute(
        select(stage_changes).where(stage_changes.c.deal_id == deal_id).order_by(stage_changes.c.id)
    ).all()
    return [(r.from_stage, r.to_stage) for r in rows]


def test_stages_and_their_usual_probabilities():
    assert [(s.key, s.probability) for s in rules.STAGES] == [
        ("new", 5),
        ("qualified", 20),
        ("proposal", 40),
        ("negotiation", 70),
        ("won", 100),
        ("lost", 0),
    ]
    assert rules.OPEN_STAGES == ("new", "qualified", "proposal", "negotiation")


# The rows of the R5.2 table


@pytest.mark.parametrize(
    "old, new",
    [
        ("new", "qualified"),
        ("qualified", "proposal"),
        ("proposal", "negotiation"),
        ("negotiation", "new"),
        ("new", "negotiation"),
    ],
)
def test_to_an_open_stage(conn, old, new):
    contact = add_contact(conn, status="lead")
    deal = add_deal(
        conn, stage=old, probability=rules.usual_probability(old), main_contact_id=contact, close_date=date(2027, 2, 1)
    )

    result = change_stage(conn, deal, new, at=AT)

    row = deal_row(conn, deal)
    assert (row.stage, row.probability, row.close_date) == (new, rules.usual_probability(new), date(2027, 2, 1))
    assert status_of(conn, contact) == "lead"
    assert history(conn, deal) == [(old, new)]
    assert result.changed and not result.close_date_set and result.new_customer is None


def test_to_won(conn):
    contact = add_contact(conn, "Sam Carter", status="qualified")
    deal = add_deal(conn, stage="negotiation", probability=70, main_contact_id=contact, close_date=date(2027, 2, 1))

    result = change_stage(conn, deal, "won", at=AT)

    row = deal_row(conn, deal)
    assert (row.stage, row.probability, row.close_date) == ("won", 100, TODAY)
    assert status_of(conn, contact) == "customer"
    assert history(conn, deal) == [("negotiation", "won")]
    assert result.close_date_set and result.close_date == TODAY
    assert result.new_customer == {"id": contact, "name": "Sam Carter"}


def test_to_lost(conn):
    contact = add_contact(conn, status="qualified")
    deal = add_deal(conn, stage="proposal", probability=40, main_contact_id=contact, close_date=date(2027, 2, 1))

    change_stage(conn, deal, "lost", at=AT)

    row = deal_row(conn, deal)
    assert (row.stage, row.probability, row.close_date) == ("lost", 0, TODAY)
    assert status_of(conn, contact) == "qualified"
    assert history(conn, deal) == [("proposal", "lost")]


@pytest.mark.parametrize("closed", ["won", "lost"])
def test_from_won_or_lost_to_an_open_stage(conn, closed):
    contact = add_contact(conn, status="customer")
    deal = add_deal(
        conn,
        stage=closed,
        probability=rules.usual_probability(closed),
        main_contact_id=contact,
        close_date=date(2026, 11, 3),
    )

    change_stage(conn, deal, "proposal", at=AT)

    row = deal_row(conn, deal)
    assert (row.stage, row.probability, row.close_date) == ("proposal", 40, date(2026, 11, 3))
    assert status_of(conn, contact) == "customer"
    assert history(conn, deal) == [(closed, "proposal")]


def test_reopening_a_won_deal_keeps_its_contact_a_customer(conn):
    contact = add_contact(conn, status="lead")
    deal = add_deal(conn, stage="negotiation", probability=70, main_contact_id=contact)
    change_stage(conn, deal, "won", at=AT)
    change_stage(conn, deal, "negotiation", at=AT + timedelta(minutes=5))
    assert status_of(conn, contact) == "customer"
    # Its close date stays today, so it's late tomorrow (spec concern 6).
    assert deal_row(conn, deal).close_date == TODAY


def test_naming_the_current_stage_changes_nothing(conn):
    deal = add_deal(conn, stage="proposal", probability=55, close_date=date(2027, 2, 1))
    before = deal_row(conn, deal)

    result = change_stage(conn, deal, "proposal", at=AT, probability=10, close_date=TODAY)

    assert deal_row(conn, deal) == before
    assert history(conn, deal) == []
    assert not result.changed


# Probabilities and close dates given in the request


def test_a_hand_set_probability_is_kept_until_the_stage_changes(conn):
    deal = add_deal(conn, stage="proposal", probability=55)
    change_stage(conn, deal, "proposal", at=AT)
    assert deal_row(conn, deal).probability == 55
    change_stage(conn, deal, "negotiation", at=AT)
    assert deal_row(conn, deal).probability == 70


def test_a_probability_given_for_an_open_stage_is_used(conn):
    deal = add_deal(conn, stage="new", probability=5)
    result = change_stage(conn, deal, "qualified", at=AT, probability=35)
    assert deal_row(conn, deal).probability == 35 == result.probability


@pytest.mark.parametrize("closed, fixed", [("won", 100), ("lost", 0)])
def test_won_and_lost_probabilities_are_fixed(conn, closed, fixed):
    deal = add_deal(conn, stage="negotiation", probability=70)
    change_stage(conn, deal, closed, at=AT, probability=50)
    assert deal_row(conn, deal).probability == fixed


@pytest.mark.parametrize("given", [TODAY, TODAY - timedelta(days=9)])
def test_a_won_or_lost_date_given_is_kept(conn, given):
    deal = add_deal(conn, stage="negotiation", probability=70)
    result = change_stage(conn, deal, "won", at=AT, close_date=given)
    assert deal_row(conn, deal).close_date == given == result.close_date


def test_a_future_won_date_becomes_today(conn):
    deal = add_deal(conn, stage="negotiation", probability=70)
    change_stage(conn, deal, "lost", at=AT, close_date=TODAY + timedelta(days=1))
    assert deal_row(conn, deal).close_date == TODAY


def test_today_is_the_local_date_of_the_time_given(conn):
    deal = add_deal(conn, stage="negotiation", probability=70)
    late_evening = local_time(TODAY, 23, 59)  # already tomorrow in UTC, in the Americas
    change_stage(conn, deal, "won", at=late_evening)
    assert deal_row(conn, deal).close_date == TODAY


# Main contacts


def test_won_with_no_main_contact(conn):
    deal = add_deal(conn, stage="negotiation", probability=70, main_contact_id=None)
    result = change_stage(conn, deal, "won", at=AT)
    assert deal_row(conn, deal).stage == "won"
    assert result.new_customer is None


def test_won_when_the_contact_is_already_a_customer_reports_no_new_customer(conn):
    contact = add_contact(conn, status="customer")
    deal = add_deal(conn, stage="negotiation", probability=70, main_contact_id=contact)
    assert change_stage(conn, deal, "won", at=AT).new_customer is None


def test_moving_to_qualified_leaves_the_contacts_status_alone(conn):
    contact = add_contact(conn, status="lead")
    deal = add_deal(conn, stage="new", main_contact_id=contact)
    change_stage(conn, deal, "qualified", at=AT)
    assert status_of(conn, contact) == "lead"


# Adding a deal


def test_a_deal_added_at_won_gets_today_and_makes_its_contact_a_customer(conn):
    contact = add_contact(conn, "Priya Shah", status="lead")
    deal, new_customer = create_deal(
        conn,
        at=AT,
        name="Quick win",
        stage="won",
        value=5000,
        close_date=TODAY + timedelta(days=30),
        main_contact_id=contact,
    )
    row = deal_row(conn, deal)
    assert (row.stage, row.probability, row.close_date) == ("won", 100, TODAY)
    assert status_of(conn, contact) == "customer"
    assert new_customer == {"id": contact, "name": "Priya Shah"}
    assert history(conn, deal) == []


def test_a_deal_added_at_lost_with_a_past_date_keeps_it(conn):
    deal, _ = create_deal(conn, at=AT, name="Gone", stage="lost", value=5000, close_date=TODAY - timedelta(days=3))
    row = deal_row(conn, deal)
    assert (row.probability, row.close_date) == (0, TODAY - timedelta(days=3))


def test_a_deal_added_at_an_open_stage(conn):
    deal, _ = create_deal(conn, at=AT, name="Pilot", stage="qualified", value=8000, close_date=date(2027, 3, 1))
    row = deal_row(conn, deal)
    assert (row.stage, row.probability, row.close_date) == ("qualified", 20, date(2027, 3, 1))
    deal, _ = create_deal(
        conn, at=AT, name="Pilot 2", stage="qualified", value=8000, close_date=date(2027, 3, 1), probability=33
    )
    assert deal_row(conn, deal).probability == 33


# All or nothing


def test_a_failure_partway_leaves_nothing_changed(conn, monkeypatch):
    contact = add_contact(conn, status="lead")
    deal = add_deal(conn, stage="negotiation", probability=70, main_contact_id=contact, close_date=date(2027, 2, 1))
    before = deal_row(conn, deal)

    def broken_place(*_args, **_kwargs):
        raise RuntimeError("disk full")

    monkeypatch.setattr(rules, "place_deal", broken_place)
    with pytest.raises(RuntimeError):
        change_stage(conn, deal, "won", at=AT)

    assert deal_row(conn, deal) == before
    assert status_of(conn, contact) == "lead"
    assert history(conn, deal) == []


# Lateness


def late(stage, close_date):
    return is_late(SimpleNamespace(stage=stage, close_date=close_date), TODAY)


def test_due_today_is_not_late():
    assert not late("proposal", TODAY)


def test_due_yesterday_is_late():
    assert late("proposal", TODAY - timedelta(days=1))


@pytest.mark.parametrize("closed", ["won", "lost"])
def test_a_closed_deal_is_never_late(closed):
    assert not late(closed, TODAY - timedelta(days=100))
