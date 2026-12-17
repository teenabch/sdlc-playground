"""Expected revenue against the cases shared with the frontend (plan risk 9)."""

import json
from pathlib import Path

import pytest

from accountable.crm.rules import expected_revenue

CASES = json.loads((Path(__file__).resolve().parents[2] / "shared" / "expected-revenue-cases.json").read_text())[
    "cases"
]


@pytest.mark.parametrize("case", CASES, ids=lambda c: f"{c['value']}x{c['probability']}")
def test_shared_case(case):
    assert expected_revenue(case["value"], case["probability"]) == case["expected"]


def test_the_cases_include_halves_that_round_up():
    halves = [c for c in CASES if (c["value"] * c["probability"]) % 100 == 50]
    assert len(halves) >= 4
    # Python's round() would round some of these down, to even.
    assert any(round(c["value"] * c["probability"] / 100) != c["expected"] for c in halves)


def test_the_result_is_a_whole_number():
    assert isinstance(expected_revenue(12345, 33), int)
