"""The sample data (spec R9.2) and the stress data (R10.1), dated from a given day.

Organization and deal names are hand-written, so the data reads like a real business, and
Faker on a fixed seed gives the people's names. Each deal is added at New on a past day,
then walked through rules.change_stage on later past days, so its history, probability,
close date and contact status can't contradict the rules.

Everything is fixed by the seed day: two runs on the same day give the same records.
"""

import random
import re
from calendar import monthrange
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from faker import Faker
from sqlalchemy import Connection, insert, update

from accountable.crm import rules
from accountable.crm.tables import activities, contacts, deals, organizations

SEED = 2026

# name, web address, industry, notes
ORGANIZATIONS = [
    ("Northwind Freight", "northwindfreight", "Logistics", "Regional trucking and warehousing across the Midwest."),
    (
        "Harbor & Pine Architects",
        "harborpine",
        "Architecture",
        "Mid-size practice, mostly civic and education buildings.",
    ),
    ("Bluegate Health Partners", "bluegatehealth", "Healthcare", "Group of six outpatient clinics."),
    ("Cedar Lane Dental", "cedarlanedental", "Healthcare", "Three practices, looking to standardize their systems."),
    ("Summit Ridge Software", "summitridge", "Software", "Builds scheduling tools for field service teams."),
    ("Brightloom Analytics", "brightloom", "Software", "Data consultancy. Fast-growing, price-sensitive."),
    ("Oakfield Manufacturing", "oakfieldmfg", "Manufacturing", "Precision parts for agricultural equipment."),
    ("Ironvale Tooling", "ironvale", "Manufacturing", "Family-owned, second generation. Decisions take time."),
    ("Greenleaf Grocers", "greenleafgrocers", "Retail", "Eleven neighborhood grocery stores."),
    ("Copperline Outfitters", "copperline", "Retail", "Outdoor gear, two stores and a busy online shop."),
    (
        "Meridian Credit Union",
        "meridiancu",
        "Financial services",
        "Member-owned, 40,000 members. Strict on security reviews.",
    ),
    (
        "Lakeshore Accounting Group",
        "lakeshoreaccounting",
        "Financial services",
        "Accounting firm with a busy tax season, January to April.",
    ),
    ("Riverstone Property Management", "riverstoneproperty", "Real estate", "Manages about 2,000 rental units."),
    ("Tidewater Hotels", "tidewaterhotels", "Hospitality", "Four boutique hotels on the coast."),
    ("Fieldhouse Fitness", "fieldhousefitness", "Hospitality", "Gyms and a climbing wall. Membership-driven."),
    ("Alder Education Trust", "alderedu", "Education", "Runs five charter schools. Budget set each spring."),
]

# Contacts per organization, in the order above: 49, plus one with no organization.
CONTACTS_PER_ORGANIZATION = [4, 3, 3, 3, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2]

JOB_TITLES = [
    "Operations Manager",
    "Chief Financial Officer",
    "IT Director",
    "Office Manager",
    "Head of Procurement",
    "Managing Director",
    "Practice Manager",
    "Owner",
    "Finance Manager",
    "Facilities Manager",
    "Head of Marketing",
    "Chief Operating Officer",
    "Purchasing Lead",
    "General Manager",
    "Controller",
]

AREA_CODES = ["312", "414", "608", "612", "616", "317", "502", "319"]

DEAL_NAMES = [
    "Fleet tracking rollout",
    "Website rebuild",
    "Annual support renewal",
    "Warehouse scanners",
    "Patient portal",
    "Payroll migration",
    "Office network upgrade",
    "Point of sale refresh",
    "Training program",
    "Data warehouse setup",
    "Security review",
    "Booking system",
    "Inventory software",
    "Cloud backup plan",
    "Help desk contract",
    "Laptop refresh",
    "Reporting dashboards",
    "Phone system upgrade",
    "Loyalty program",
    "Online store relaunch",
    "Compliance audit support",
    "Scheduling pilot",
    "Second site expansion",
    "Maintenance contract",
    "Staff onboarding tools",
    "CRM integration",
    "Equipment leasing",
    "Energy audit",
    "Digital signage",
    "Customer survey program",
    "Wi-Fi for guests",
    "Document management",
    "Shop floor tablets",
    "Analytics retainer",
    "Disaster recovery plan",
    "Mobile app",
    "Vendor portal",
    "Badge access system",
    "Classroom devices",
    "Accounting software migration",
    "Route planning tool",
    "Telehealth add-on",
    "Quality tracking",
    "Gift card program",
    "Tenant portal",
    "Expense management",
    "Server room move",
    "Marketing automation",
    "Supplier onboarding",
    "Records digitization",
    "Seasonal staffing tools",
    "Kiosk check-in",
    "Printer fleet contract",
    "Data cleanup project",
    "E-commerce integration",
    "Multi-year renewal",
    "Phase 2 rollout",
    "Field crew app",
    "Board reporting pack",
    "Audit trail upgrade",
]

TOPICS = [
    "pricing",
    "the rollout timeline",
    "contract terms",
    "the pilot results",
    "onboarding",
    "the renewal",
    "integration questions",
    "the security review",
    "volume discounts",
    "next quarter's budget",
    "training dates",
    "support hours",
    "the data migration",
    "payment terms",
    "the decision timeline",
]
DOCUMENTS = ["proposal", "revised quote", "case study", "contract draft", "pricing sheet", "implementation plan"]
DESCRIPTIONS = {
    "call": [
        "Call with {first} about {topic}",
        "Discovery call with {first}",
        "Left a voicemail for {first} about {topic}",
        "Checked in with {first} on {topic}",
    ],
    "email": [
        "Sent {first} the {document}",
        "Emailed {first} a recap of {topic}",
        "{first} replied with questions on {topic}",
        "Sent {first} a follow-up on {topic}",
    ],
    "note": [
        "{first} mentioned {topic} is the main concern",
        "Met {first} in person to talk through {topic}",
        "{first} confirmed budget for {topic}",
        "Internal note: {first} prefers email to calls",
    ],
}

# Stage paths after New. Closed deals end at Won or Lost; open deals end at their stage.
WON_PATHS = [
    ["qualified", "proposal", "negotiation", "won"],
    ["proposal", "negotiation", "won"],
    ["qualified", "proposal", "won"],
    ["qualified", "negotiation", "won"],
]
LOST_PATHS = [
    ["qualified", "lost"],
    ["qualified", "proposal", "lost"],
    ["qualified", "proposal", "negotiation", "lost"],
    ["lost"],
    ["proposal", "lost"],
]
OPEN_PATHS = {
    "new": [[]],
    "qualified": [["qualified"], ["qualified", "proposal", "qualified"]],
    "proposal": [["qualified", "proposal"], ["proposal"], ["qualified", "proposal", "negotiation", "proposal"]],
    "negotiation": [["qualified", "proposal", "negotiation"], ["proposal", "negotiation"]],
}

# Months ago of each won and lost deal's close date: a win in this month and in each of the
# 12 months before it.
WON_MONTHS = list(range(13)) + [1, 2, 3, 5, 6, 8, 10]
LOST_MONTHS = [0, 1, 2, 3, 4, 5, 6, 8, 9, 11]
OPEN_STAGES = ["new"] * 8 + ["qualified"] * 8 + ["proposal"] * 7 + ["negotiation"] * 7
# Days before today of the late deals' close dates, given to the open deals in this order.
LATE_DAYS = [4, 9, 15, 23, 31, 46]


def fill_sample(connection: Connection) -> None:
    """Fills a new or wiped database with the sample data, dated from today."""
    sample(connection, date.today())


# Dates and times


def local(day: date, hour: int = 10, minute: int = 0) -> datetime:
    """A timezone-aware time on this computer's clock."""
    return datetime.combine(day, time(hour, minute)).astimezone()


def stored(at: datetime) -> datetime:
    return rules.to_stored(at)


def add_months(day: date, months: int) -> date:
    """The first of the month `months` from day's month."""
    index = day.year * 12 + day.month - 1 + months
    return date(index // 12, index % 12 + 1, 1)


def day_in_month(first: date, wanted_day: int, latest: date) -> date:
    last = monthrange(first.year, first.month)[1]
    return min(first.replace(day=min(wanted_day, last)), latest)


def closing_time(day: date, today: date, minute: int) -> datetime:
    """When a deal closed. Today's closes happen just after midnight, so they're never later than now."""
    return local(day, 0, 1 + minute % 50) if day == today else local(day, 10 + minute % 7, minute % 60)


def between(start: datetime, end: datetime, steps: int) -> list[datetime]:
    """steps times spread evenly after start, the last one at end."""
    return [start + (end - start) * (i + 1) / steps for i in range(steps)]


# Records


@dataclass
class Person:
    id: int
    first: str
    organization: int | None
    created: datetime


@dataclass
class Deal:
    id: int
    contact: Person | None
    created: datetime
    end: datetime  # nothing happens on the deal after this
    stage: str


def slug(text: str) -> str:
    return re.sub(r"[^a-z]", "", text.lower())


def add_people(
    conn: Connection,
    fake: Faker,
    rng: random.Random,
    people: list[tuple[int | None, datetime]],
    domains: dict[int, str],
) -> list[Person]:
    added, seen = [], set()
    for number, (organization_id, created) in enumerate(people):
        first, last = fake.first_name(), fake.last_name()
        while (first, last) in seen:
            first, last = fake.first_name(), fake.last_name()
        seen.add((first, last))
        domain = domains.get(organization_id, "mail")
        status = "qualified" if number % 4 == 1 else "lead"
        contact_id = conn.execute(
            insert(contacts)
            .values(
                name=f"{first} {last}",
                email=f"{slug(first)}.{slug(last)}@{domain}.example",
                phone=f"({rng.choice(AREA_CODES)}) 555-01{number % 100:02d}",
                job_title=JOB_TITLES[number % len(JOB_TITLES)],
                status=status,
                organization_id=organization_id,
                created_at=stored(created),
                updated_at=stored(created),
            )
            .returning(contacts.c.id)
        ).scalar_one()
        added.append(Person(contact_id, first, organization_id, created))
    return added


def walk(conn: Connection, deal_id: int, path: list[str], times: list[datetime]) -> None:
    for stage, at in zip(path, times):
        rules.change_stage(conn, deal_id, stage, at=at)


def add_activity(
    conn: Connection,
    rows: list[dict],
    *,
    kind: str,
    on: Person | Deal,
    at: datetime,
    rng: random.Random,
    follow_up: date | None = None,
    done: bool = False,
) -> None:
    person = on if isinstance(on, Person) else on.contact
    text = rng.choice(DESCRIPTIONS[kind]).format(
        first=person.first if person else "the team", topic=rng.choice(TOPICS), document=rng.choice(DOCUMENTS)
    )
    text = text[0].upper() + text[1:]
    at = at.replace(second=0, microsecond=0)
    rows.append(
        {
            "type": kind,
            "description": text,
            "occurred_at": stored(at),
            "follow_up_date": follow_up,
            "follow_up_done": done,
            "contact_id": on.id if isinstance(on, Person) else None,
            "deal_id": on.id if isinstance(on, Deal) else None,
            "created_at": stored(at),
            "updated_at": stored(at),
        }
    )


def sample(conn: Connection, today: date) -> None:
    fake = Faker("en_US")
    fake.seed_instance(SEED)
    rng = random.Random(SEED)
    start = today - timedelta(days=600)
    yesterday = today - timedelta(days=1)

    # Organizations, then their people, all well before the first deal.
    organization_ids, domains = [], {}
    for number, (name, domain, industry, notes) in enumerate(ORGANIZATIONS):
        created = stored(local(start + timedelta(days=number * 3)))
        organization_id = conn.execute(
            insert(organizations)
            .values(
                name=name,
                website=f"https://www.{domain}.example",
                industry=industry,
                notes=notes,
                created_at=created,
                updated_at=created,
            )
            .returning(organizations.c.id)
        ).scalar_one()
        domains[organization_id] = domain
        organization_ids.append(organization_id)

    people_plan = [
        (organization_id, local(start + timedelta(days=50 + len(organization_ids) + n)))
        for organization_id, count in zip(organization_ids, CONTACTS_PER_ORGANIZATION)
        for n in range(count)
    ]
    people_plan.append((None, local(start + timedelta(days=120))))  # a lead whose company isn't known yet
    people = add_people(conn, fake, rng, people_plan, domains)
    by_organization: dict[int, list[Person]] = {}
    for person in people:
        if person.organization is not None:
            by_organization.setdefault(person.organization, []).append(person)

    names = iter(DEAL_NAMES)
    deal_number = 0
    added_deals: list[Deal] = []

    def new_deal(
        stage_path_end: str, created: datetime, end: datetime, close_date: date, no_contact: bool = False
    ) -> Deal:
        nonlocal deal_number
        organization_id = organization_ids[deal_number % len(organization_ids)]
        staff = by_organization[organization_id]
        contact = None if no_contact else staff[(deal_number // len(organization_ids)) % len(staff)]
        deal_number += 1
        value = rng.randrange(8, 96) * 500
        deal_id, _ = rules.create_deal(
            conn,
            at=created,
            name=next(names),
            stage="new",
            value=value,
            close_date=close_date,
            organization_id=organization_id,
            main_contact_id=contact.id if contact else None,
        )
        deal = Deal(deal_id, contact, created, end, stage_path_end)
        added_deals.append(deal)
        return deal

    # Won and lost deals, each closing on a day in its month, never after today.
    closed = [("won", m, WON_PATHS[i % len(WON_PATHS)]) for i, m in enumerate(WON_MONTHS)]
    closed += [("lost", m, LOST_PATHS[i % len(LOST_PATHS)]) for i, m in enumerate(LOST_MONTHS)]
    for number, (outcome, months_ago, path) in enumerate(closed):
        first = add_months(today, -months_ago)
        if months_ago == 0:
            # On the 1st, this month's close is today.
            close_day = first + timedelta(days=(today.day - 1) * (1 if outcome == "won" else 2) // 3)
        else:
            close_day = day_in_month(first, 3 + (number * 7) % 25, today)
        closed_at = closing_time(close_day, today, number)
        created = closed_at - timedelta(days=18 + (number * 5) % 30, hours=3)
        deal = new_deal(outcome, created, closed_at, close_day, no_contact=(number == 7))
        walk(conn, deal.id, path, between(created, closed_at, len(path)))

    # Open deals: a few late, the rest closing over the coming months.
    late_slots = {1, 9, 12, 17, 22, 27}
    late_days = iter(LATE_DAYS)
    for number, stage in enumerate(OPEN_STAGES):
        paths = OPEN_PATHS[stage]
        path = paths[number % len(paths)]
        if number in late_slots:
            close_day = today - timedelta(days=next(late_days))
        else:
            month = add_months(today, 1 + number % 3) if number % 5 else add_months(today, 4)
            close_day = day_in_month(month, 5 + (number * 9) % 23, month + timedelta(days=40))
        created = local(today - timedelta(days=70 + (number * 13) % 120), 9, number % 60)
        # Each deal's last move on a different recent day and hour, so recent activity looks like real work.
        recent = local(yesterday - timedelta(days=(number * 3) % 14), 9 + (number * 5) % 8, (number * 17) % 60)
        last_change = min(recent, local(close_day - timedelta(days=1), 16))
        deal = new_deal(stage, created, local(yesterday, 17), close_day, no_contact=(number == 3))
        walk(conn, deal.id, path, between(created, last_change, len(path)) if path else [])

    # One probability set by hand, kept until the stage changes (R5.4).
    hand_set = next(d for d in added_deals if d.stage == "negotiation")
    conn.execute(
        update(deals).where(deals.c.id == hand_set.id).values(probability=80, updated_at=stored(local(yesterday, 11)))
    )

    add_sample_activities(conn, rng, today, people, added_deals)


def add_sample_activities(
    conn: Connection, rng: random.Random, today: date, people: list[Person], all_deals: list[Deal]
) -> None:
    rows: list[dict] = []
    kinds = ["call", "email", "note"]
    open_deals = [d for d in all_deals if rules.is_open(d.stage)]

    # Follow-ups first: on contacts and open deals, alternately.
    def follow_up_target(n: int) -> Person | Deal:
        return people[(n * 7) % len(people)] if n % 2 == 0 else open_deals[(n * 5) % len(open_deals)]

    plans = (
        [(today - timedelta(days=1 + 3 * i), False) for i in range(6)]  # overdue
        + [(today + timedelta(days=d), False) for d in (0, 0, 1, 2, 3, 5, 7, 9, 11, 14)]  # due in the next 14 days
        + [(today + timedelta(days=d), False) for d in (21, 30, 45)]  # later
        + [(today - timedelta(days=2 + 4 * i), True) for i in range(6)]  # done
    )
    for n, (follow_up, done) in enumerate(plans):
        target = follow_up_target(n)
        occurred_day = min(follow_up, today) - timedelta(days=3 + n % 4)
        add_activity(
            conn,
            rows,
            kind=kinds[n % 3],
            on=target,
            at=local(occurred_day, 9 + n % 8, (n * 11) % 60),
            rng=rng,
            follow_up=follow_up,
            done=done,
        )

    # The rest spread over each record's life, none later than yesterday.
    latest = local(today - timedelta(days=1), 17)
    n = len(rows)
    while len(rows) < 150:
        target: Person | Deal = people[n % len(people)] if n % 5 in (0, 3) else all_deals[(n * 3) % len(all_deals)]
        start = target.created + timedelta(hours=2)
        end = min(target.end, latest) if isinstance(target, Deal) else latest
        at = start + (end - start) * rng.random()
        add_activity(conn, rows, kind=kinds[(n * 2) % 3], on=target, at=at, rng=rng)
        n += 1

    conn.execute(insert(activities), rows)


# The stress data (R10.1): 1,000 contacts, 500 deals and 5,000 activities.

STRESS_WORDS_A = [
    "North",
    "Blue",
    "Iron",
    "Green",
    "Silver",
    "Oak",
    "River",
    "Summit",
    "Harbor",
    "Cedar",
    "Bright",
    "Stone",
]
STRESS_WORDS_B = ["Freight", "Health", "Works", "Labs", "Foods", "Systems", "Partners", "Supply", "Studio", "Group"]


def stress(conn: Connection, today: date) -> None:
    fake = Faker("en_US")
    fake.seed_instance(SEED + 1)
    rng = random.Random(SEED + 1)
    start = today - timedelta(days=500)
    latest = local(today - timedelta(days=1), 17)

    organization_ids, domains = [], {}
    for number in range(120):
        name = f"{STRESS_WORDS_A[number % 12]} {STRESS_WORDS_B[(number // 12) % 10]}"
        created = stored(local(start))
        organization_ids.append(
            conn.execute(
                insert(organizations)
                .values(
                    name=name,
                    website=f"https://{slug(name)}{number}.example",
                    industry=["Software", "Retail", "Healthcare", "Logistics", "Manufacturing", "Education"][
                        number % 6
                    ],
                    created_at=created,
                    updated_at=created,
                )
                .returning(organizations.c.id)
            ).scalar_one()
        )
        domains[organization_ids[-1]] = f"{slug(name)}{number}"

    people = add_people(
        conn,
        fake,
        rng,
        [(organization_ids[n % 120] if n % 50 else None, local(start + timedelta(days=1))) for n in range(1000)],
        domains,
    )

    all_deals: list[Deal] = []
    for number in range(500):
        person = people[(number * 7) % 1000]
        organization_id = person.organization or organization_ids[number % 120]
        if number < 300:
            stage = rules.OPEN_STAGES[number % 4]
            created = local(today - timedelta(days=20 + number % 200))
            path = {
                "new": [],
                "qualified": ["qualified"],
                "proposal": ["qualified", "proposal"],
                "negotiation": ["proposal", "negotiation"],
            }[stage]
            close_day = today + timedelta(days=(number % 120) - 10)
            end = latest
            times = between(created, local(today - timedelta(days=2)), len(path))
        else:
            stage = "won" if number < 450 else "lost"
            # Many recent wins, for a long Won column on the board.
            days_ago = (number % 30) if number < 360 else 30 + (number * 3) % 330
            close_day = today - timedelta(days=days_ago)
            end = closing_time(close_day, today, number)
            created = end - timedelta(days=20 + number % 40)
            path = ["qualified", "proposal", stage]
            times = between(created, end, len(path))
        deal_id, _ = rules.create_deal(
            conn,
            at=created,
            name=f"{DEAL_NAMES[number % len(DEAL_NAMES)]} {number + 1}",
            stage="new",
            value=rng.randrange(2, 200) * 500,
            close_date=close_day,
            organization_id=organization_id,
            main_contact_id=person.id,
        )
        walk(conn, deal_id, path, times)
        all_deals.append(Deal(deal_id, person, created, end, stage))

    rows: list[dict] = []
    kinds = ["call", "email", "note"]
    for n in range(5000):
        target: Person | Deal = people[n % 1000] if n % 2 else all_deals[n % 500]
        start_at = target.created + timedelta(hours=1)
        end = min(target.end, latest) if isinstance(target, Deal) else latest
        follow_up = today + timedelta(days=(n % 40) - 10) if n % 10 == 0 else None
        add_activity(
            conn,
            rows,
            kind=kinds[n % 3],
            on=target,
            at=start_at + (end - start_at) * rng.random(),
            rng=rng,
            follow_up=follow_up,
            done=bool(follow_up and n % 30 == 0),
        )
    conn.execute(insert(activities), rows)
