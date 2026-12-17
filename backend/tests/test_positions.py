"""Spec D5 positions and R5.8: where a deal goes in its column."""

import itertools
import threading
from datetime import timedelta

import pytest
from factories import AT, TODAY, add_deal
from sqlalchemy import select, update

from accountable import db
from accountable.crm.rules import change_stage, create_deal, move_deal, place_deal
from accountable.crm.tables import deals, stage_changes


def column(conn, stage):
    return conn.execute(select(deals.c.id).where(deals.c.stage == stage).order_by(deals.c.position)).scalars().all()


def new_deal(conn, name, stage="proposal"):
    deal_id, _ = create_deal(conn, at=AT, name=name, stage=stage, value=1000, close_date=TODAY + timedelta(days=30))
    return deal_id


@pytest.fixture
def three(conn):
    """A Proposal column of c, b, a from the top: each new deal goes to the top."""
    a = new_deal(conn, "a")
    b = new_deal(conn, "b")
    c = new_deal(conn, "c")
    assert column(conn, "proposal") == [c, b, a]
    return c, b, a


def test_a_new_deal_goes_to_the_top(conn, three):
    d = new_deal(conn, "d")
    assert column(conn, "proposal") == [d, *three]


def test_a_drop_between_two_cards_takes_the_midpoint(conn, three):
    c, b, a = three
    mover = new_deal(conn, "mover", stage="new")
    move_deal(conn, mover, "proposal", after_id=c, at=AT)
    assert column(conn, "proposal") == [c, mover, b, a]
    positions = dict(conn.execute(select(deals.c.id, deals.c.position)).all())
    assert positions[mover] == (positions[c] + positions[b]) / 2


def test_a_drop_at_the_top_of_another_column(conn, three):
    mover = new_deal(conn, "mover", stage="new")
    move_deal(conn, mover, "proposal", after_id=None, at=AT)
    assert column(conn, "proposal") == [mover, *three]


def test_a_drop_at_the_end_of_a_column(conn, three):
    c, b, a = three
    mover = new_deal(conn, "mover", stage="new")
    move_deal(conn, mover, "proposal", after_id=a, at=AT)
    assert column(conn, "proposal") == [c, b, a, mover]


def test_a_drop_into_an_empty_column(conn, three):
    c, _, _ = three
    move_deal(conn, c, "negotiation", after_id=None, at=AT)
    assert column(conn, "negotiation") == [c]


def test_a_move_within_a_column_adds_no_stage_change(conn, three):
    c, b, a = three
    move_deal(conn, c, "proposal", after_id=a, at=AT)
    assert column(conn, "proposal") == [b, a, c]
    move_deal(conn, a, "proposal", after_id=None, at=AT)
    assert column(conn, "proposal") == [a, b, c]
    assert conn.execute(select(stage_changes)).all() == []


def test_a_drop_where_the_card_already_is_keeps_the_order(conn, three):
    c, b, a = three
    move_deal(conn, b, "proposal", after_id=c, at=AT)
    assert column(conn, "proposal") == [c, b, a]


def test_after_id_must_be_in_the_column(conn, three):
    other = new_deal(conn, "elsewhere", stage="new")
    with pytest.raises(ValueError):
        place_deal(conn, three[0], "proposal", after_id=other)


def test_a_tiny_gap_renumbers_the_stage_and_keeps_the_order(conn):
    ids = [
        add_deal(conn, f"d{i}", stage="proposal", position=p) for i, p in enumerate([1.0, 1.0 + 1e-7, 1.0 + 2e-7, 5.0])
    ]
    mover = add_deal(conn, "mover", stage="new")
    move_deal(conn, mover, "proposal", after_id=ids[0], at=AT)
    assert column(conn, "proposal") == [ids[0], mover, *ids[1:]]
    positions = sorted(conn.execute(select(deals.c.position).where(deals.c.stage == "proposal")).scalars())
    gaps = [b - a for a, b in itertools.pairwise(positions)]
    assert min(gaps) >= 0.5


def test_a_stage_change_from_the_form_goes_to_the_top_of_the_new_column(conn, three):
    mover = new_deal(conn, "mover", stage="new")
    change_stage(conn, mover, "proposal", at=AT)
    assert column(conn, "proposal")[0] == mover


def test_two_moves_sent_at_once_leave_a_clean_column(engine):
    """Requests run on several threads. Each write holds the write lock (plan risk 4)."""
    with db.write_transaction(engine) as conn:
        targets = [add_deal(conn, f"t{i}", stage="proposal", position=float(i)) for i in range(1, 6)]
        movers = [add_deal(conn, f"m{i}", stage="new", position=float(i)) for i in range(1, 21)]
        conn.execute(update(deals).where(deals.c.id.in_(targets)).values(value=1))

    errors = []
    start = threading.Barrier(2)

    def drop(batch, after_id):
        start.wait()
        try:
            for mover in batch:
                with db.write_transaction(engine) as conn:
                    move_deal(conn, mover, "proposal", after_id=after_id, at=AT)
        except Exception as exc:  # noqa: BLE001
            errors.append(exc)

    threads = [
        threading.Thread(target=drop, args=(movers[:10], targets[0])),
        threading.Thread(target=drop, args=(movers[10:], targets[2])),
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert errors == []
    with engine.connect() as conn:
        rows = conn.execute(select(deals.c.id, deals.c.position).where(deals.c.stage == "proposal")).all()
        assert len(rows) == 25
        assert len({r.position for r in rows}) == 25
        order = column(conn, "proposal")
        # The five old cards keep their order, and every mover sits after the card it was dropped after.
        assert [d for d in order if d in targets] == targets
        assert all(order.index(m) > order.index(targets[0]) for m in movers[:10])
        assert all(order.index(m) > order.index(targets[2]) for m in movers[10:])
        assert len(conn.execute(select(stage_changes)).all()) == 20
