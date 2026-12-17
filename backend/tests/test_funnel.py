"""Spec R6.5 and R6.6: the funnel of value that reached each stage."""

from datetime import datetime

from factories import add_deal, add_stage_change

IN_RANGE = datetime(2026, 3, 1, 15)
BEFORE_RANGE = datetime(2025, 12, 1, 15)


def funnel(client, range_key="12m"):
    return {s["stage"]: s for s in client.get("/api/dashboard", params={"range": range_key}).json()["funnel"]}


def history(conn, deal, *stages):
    for n, (before, after) in enumerate(zip(stages, stages[1:])):
        add_stage_change(conn, deal, before, after, changed_at=datetime(2026, 3, 2 + n, 15))


def test_the_funnel(client, engine):
    with engine.begin() as conn:
        add_deal(conn, "Only new", stage="new", value=1000, created_at=IN_RANGE)
        skipped = add_deal(conn, "Skipped qualified", stage="proposal", value=2000, created_at=IN_RANGE)
        history(conn, skipped, "new", "proposal")
        back = add_deal(conn, "Moved back", stage="qualified", value=4000, created_at=IN_RANGE)
        history(conn, back, "new", "qualified", "proposal", "qualified")
        lost = add_deal(conn, "Lost at qualified", stage="lost", value=8000, created_at=IN_RANGE)
        history(conn, lost, "new", "qualified", "lost")
        add_deal(conn, "Added at won", stage="won", probability=100, value=16000, created_at=IN_RANGE)
        old = add_deal(conn, "Created before the range", stage="won", value=32000, created_at=BEFORE_RANGE)
        history(conn, old, "new", "won")

    stages = funnel(client)
    assert list(stages) == ["new", "qualified", "proposal", "negotiation", "won"]  # Lost isn't on the funnel
    assert {k: (s["value"], s["count"]) for k, s in stages.items()} == {
        "new": (31000, 5),          # every deal counts towards New
        "qualified": (30000, 4),    # a skipped stage still counts
        "proposal": (22000, 3),     # moving back keeps the furthest stage; lost counts up to the stage before Lost
        "negotiation": (16000, 1),
        "won": (16000, 1),          # a deal added at Won reaches every stage
    }
    assert stages["new"]["share_of_previous"] is None
    assert stages["qualified"]["share_of_previous"] == round(30000 / 31000, 4)
    assert stages["won"]["share_of_previous"] == 1.0


def test_only_deals_created_in_the_range(client, engine):
    with engine.begin() as conn:
        add_deal(conn, "March", stage="new", value=1000, created_at=IN_RANGE)
        add_deal(conn, "Last year", stage="new", value=5000, created_at=BEFORE_RANGE)
    assert funnel(client, "12m")["new"]["value"] == 1000
    assert funnel(client, "3m")["new"]["value"] == 0


def test_a_lost_deal_with_no_history_counts_as_new(client, engine):
    with engine.begin() as conn:
        add_deal(conn, "Added at lost", stage="lost", value=700, created_at=IN_RANGE)
    stages = funnel(client)
    assert (stages["new"]["value"], stages["qualified"]["value"]) == (700, 0)


def test_the_share_after_a_stage_with_no_value_is_zero(client, engine):
    with engine.begin() as conn:
        add_deal(conn, "Only new", stage="new", value=1000, created_at=IN_RANGE)
    stages = funnel(client)
    assert stages["qualified"]["share_of_previous"] == 0
    assert stages["proposal"]["share_of_previous"] == 0
