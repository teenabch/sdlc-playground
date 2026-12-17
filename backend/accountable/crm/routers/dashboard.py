"""GET /dashboard?range=3m|6m|12m|ytd: every figure on the dashboard, in one reply (spec R6).

Worked out from the data on each request (R6.9), in this one place, so no two screens can
disagree. Nothing divides by zero: an empty pipeline or funnel stage gives a share of 0.

- Range: the current month plus the months before it: 2 for 3m, 5 for 6m, 11 for 12m, and
  January through this month for ytd. Open pipeline and expected revenue are figures for
  now, so the range doesn't apply to them.
- Monthly: revenue won, deals won and deals lost, by close date. Months with none are zero.
- Funnel: over the deals created in the range, each deal's furthest stage, from its stage
  changes and its current stage, with Lost ignored. Each deal counts towards every stage up
  to its furthest.
"""

from datetime import date, datetime, time, timedelta
from typing import Literal, TypedDict

from fastapi import APIRouter
from sqlalchemy import Connection, and_, func, select

from accountable.crm import rules
from accountable.crm.sample_data import add_months
from accountable.crm.tables import activities, contacts, deals, stage_changes
from accountable.crm.timeline import recent_entries
from accountable.deps import Conn, Now, Today

router = APIRouter()

RangeKey = Literal["3m", "6m", "12m", "ytd"]
RANGE_LABELS = {"3m": "last 3 months", "6m": "last 6 months", "12m": "last 12 months", "ytd": "this year"}
MONTHS_BEFORE = {"3m": 2, "6m": 5, "12m": 11}
FUNNEL_STAGES = ("new", "qualified", "proposal", "negotiation", "won")
FOLLOW_UP_DAYS = 14


def range_months(key: str, today: date) -> list[date]:
    """The first day of each month in the range, oldest first, ending with this month."""
    this_month = today.replace(day=1)
    before = today.month - 1 if key == "ytd" else MONTHS_BEFORE[key]
    return [add_months(this_month, -n) for n in range(before, -1, -1)]


def share(part: int, whole: int) -> float:
    return round(part / whole, 4) if whole else 0.0


class MonthFigures(TypedDict):
    """One month of closed deals, for the revenue and won and lost charts."""

    month: str
    revenue: int
    won: int
    lost: int
    current: bool


def monthly_figures(conn: Connection, months: list[date], today: date) -> tuple[list[MonthFigures], dict]:
    closed = conn.execute(
        select(deals.c.stage, deals.c.value, deals.c.close_date).where(
            deals.c.stage.in_(rules.CLOSED_STAGES), deals.c.close_date.between(months[0], today)
        )
    ).all()
    series = {
        (m.year, m.month): MonthFigures(month=m.isoformat()[:7], revenue=0, won=0, lost=0, current=False)
        for m in months
    }
    series[(today.year, today.month)]["current"] = True
    for deal in closed:
        figures = series[(deal.close_date.year, deal.close_date.month)]
        if deal.stage == "won":
            figures["revenue"] += deal.value
            figures["won"] += 1
        else:
            figures["lost"] += 1
    rows = list(series.values())
    totals = {
        "revenue": sum(r["revenue"] for r in rows),
        "won_count": sum(r["won"] for r in rows),
        "lost_count": sum(r["lost"] for r in rows),
    }
    return rows, totals


def pipeline_figures(conn: Connection, today: date) -> dict:
    open_deals = conn.execute(
        select(deals.c.stage, deals.c.value, deals.c.probability, deals.c.close_date).where(
            deals.c.stage.in_(rules.OPEN_STAGES)
        )
    ).all()
    stages = []
    for key in rules.OPEN_STAGES:
        in_stage = [d for d in open_deals if d.stage == key]
        stages.append(
            {
                "stage": key,
                "label": rules.STAGE_BY_KEY[key].label,
                "value": sum(d.value for d in in_stage),
                "count": len(in_stage),
            }
        )
    value = sum(d.value for d in open_deals)
    expected = sum(rules.expected_revenue(d.value, d.probability) for d in open_deals)
    return {
        "value": value,
        "count": len(open_deals),
        "expected_revenue": expected,
        "expected_share": share(expected, value),
        "late_count": sum(rules.is_late(d, today) for d in open_deals),
        "stages": stages,
    }


def funnel_figures(conn: Connection, since: datetime) -> list[dict]:
    created = conn.execute(select(deals.c.id, deals.c.stage, deals.c.value).where(deals.c.created_at >= since)).all()
    order = {key: index for index, key in enumerate(FUNNEL_STAGES)}
    furthest = {
        d.id: order.get(d.stage, 0) for d in created
    }  # Lost is ignored: it counts as New until history says more
    if created:
        reached = conn.execute(
            select(stage_changes.c.deal_id, stage_changes.c.from_stage, stage_changes.c.to_stage).where(
                stage_changes.c.deal_id.in_(select(deals.c.id).where(deals.c.created_at >= since))
            )
        ).all()
        for change in reached:
            for stage in (change.from_stage, change.to_stage):
                if stage in order:
                    furthest[change.deal_id] = max(furthest[change.deal_id], order[stage])

    funnel, previous = [], None
    for index, key in enumerate(FUNNEL_STAGES):
        at_least = [d for d in created if furthest[d.id] >= index]
        value = sum(d.value for d in at_least)
        funnel.append(
            {
                "stage": key,
                "label": rules.STAGE_BY_KEY[key].label,
                "value": value,
                "count": len(at_least),
                "share_of_previous": None if previous is None else share(value, previous),
            }
        )
        previous = value
    return funnel


def follow_up_figures(conn: Connection, today: date) -> dict:
    contact = contacts.alias("follow_up_contact")
    deal = deals.alias("follow_up_deal")
    pending = and_(activities.c.follow_up_date.is_not(None), activities.c.follow_up_done.is_(False))
    horizon = today + timedelta(days=FOLLOW_UP_DAYS)
    rows = conn.execute(
        select(
            activities.c.id,
            activities.c.type,
            activities.c.description,
            activities.c.follow_up_date,
            activities.c.contact_id,
            contact.c.name.label("contact_name"),
            activities.c.deal_id,
            deal.c.name.label("deal_name"),
        )
        .select_from(
            activities.outerjoin(contact, activities.c.contact_id == contact.c.id).outerjoin(
                deal, activities.c.deal_id == deal.c.id
            )
        )
        .where(pending, activities.c.follow_up_date <= horizon)
        .order_by(activities.c.follow_up_date, activities.c.id)
    ).all()
    later = conn.execute(
        select(func.count()).select_from(activities).where(pending, activities.c.follow_up_date > horizon)
    ).scalar_one()

    def item(row) -> dict:
        return {
            "id": row.id,
            "type": row.type,
            "description": row.description,
            "follow_up_date": row.follow_up_date.isoformat(),
            "days_late": max((today - row.follow_up_date).days, 0),
            "contact": {"id": row.contact_id, "name": row.contact_name} if row.contact_id else None,
            "deal": {"id": row.deal_id, "name": row.deal_name} if row.deal_id else None,
        }

    overdue = [item(r) for r in rows if r.follow_up_date < today]
    due_today = [item(r) for r in rows if r.follow_up_date == today]
    upcoming = [item(r) for r in rows if r.follow_up_date > today]
    return {
        "overdue": overdue,
        "today": due_today,
        "upcoming": upcoming,
        "later_count": later,
        "overdue_count": len(overdue),
        "upcoming_count": len(due_today) + len(upcoming) + later,
    }


@router.get("/dashboard")
def read_dashboard(conn: Conn, today: Today, now: Now, range: RangeKey = "12m") -> dict:
    months = range_months(range, today)
    monthly, totals = monthly_figures(conn, months, today)
    since = rules.to_stored(datetime.combine(months[0], time()).astimezone())
    return {
        "range": {"key": range, "label": RANGE_LABELS[range], "start": months[0].isoformat(), "end": today.isoformat()},
        "today": today.isoformat(),
        "revenue": totals,
        "monthly": monthly,
        "pipeline": pipeline_figures(conn, today),
        "funnel": funnel_figures(conn, since),
        "follow_ups": follow_up_figures(conn, today),
        "recent": recent_entries(conn, now),
    }
