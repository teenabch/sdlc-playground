"""Spec R10.1: the replies stay quick with 1,000 contacts, 500 deals and 5,000 activities.

Each figure is the median of five readings, so one slow moment doesn't fail the run.
"""

import statistics
import time
from datetime import date

import pytest
from fastapi.testclient import TestClient

from accountable import db
from accountable.crm.sample_data import stress
from accountable.deps import get_today
from accountable.main import create_app

TODAY = date(2026, 12, 16)


@pytest.fixture(scope="module")
def stress_client(tmp_path_factory):
    path = tmp_path_factory.mktemp("stress") / "stress.db"
    db.ensure_database(path, lambda conn: stress(conn, TODAY))
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("ACCOUNTABLE_DB_PATH", str(path))
        app = create_app()
        app.dependency_overrides[get_today] = lambda: TODAY
        with TestClient(app, base_url="http://localhost") as client:
            yield client


def median_ms(client, path, params=None) -> float:
    readings = []
    for _ in range(5):
        start = time.perf_counter()
        reply = client.get(path, params=params)
        readings.append((time.perf_counter() - start) * 1000)
        assert reply.status_code == 200
    return statistics.median(readings)


def test_the_dashboard_replies_in_under_300ms(stress_client):
    for range_key in ("12m", "ytd", "3m"):
        assert median_ms(stress_client, "/api/dashboard", {"range": range_key}) < 300


@pytest.mark.parametrize("path", ["/api/organizations", "/api/contacts", "/api/deals", "/api/pipeline"])
def test_lists_reply_well_under_a_second(stress_client, path):
    assert median_ms(stress_client, path) < 500


@pytest.mark.parametrize("kind", ["organizations", "contacts", "deals"])
def test_a_timeline_page_replies_well_under_a_second(stress_client, kind):
    busiest = max(stress_client.get(f"/api/{kind}").json(), key=lambda r: r.get("contact_count", 0))
    assert median_ms(stress_client, f"/api/{kind}/{busiest['id']}/timeline", {"limit": 50, "offset": 50}) < 500


def test_search_replies_quickly(stress_client):
    assert median_ms(stress_client, "/api/search", {"q": "an"}) < 200
