from dataclasses import replace
from datetime import UTC, date, datetime
from decimal import Decimal as D
from unittest.mock import patch

import pytest
from django.test import Client

from pension.domain.capital import ZERO
from pension.domain.scenario import (
    ScenarioInput,
    ScenarioLimits,
    TerminalPositionValue,
    calculate_scenario,
)
from pension.domain.snapshot import Event, Payment, Position, Snapshot
from pension.onboarding import build_preview
from pension.schemas import OnboardingPreviewInput

AS_OF = date(2027, 1, 1)
PAYOUT_START = date(2052, 1, 1)
PAYOUT_YEARS = 20
PAYOUT_END = date(PAYOUT_START.year + PAYOUT_YEARS - 1, 12, 20)
ISSUES = ("EDU-LONG-01", "EDU-LONG-02")

POSITIONS = tuple(
    Position(
        issue,
        clean_price=D("998.33"),
        accrued_per_bond=ZERO,
        lot_size=1,
        lots=3000,
        purchase_fee=D("10"),
    )
    for issue in ISSUES
)
COUPONS = tuple(
    Event(issue, f"coupon-{year}-{quarter}", date(year, quarter * 3, 20), "coupon")
    for year in range(PAYOUT_START.year, PAYOUT_START.year + PAYOUT_YEARS)
    for quarter in range(1, 5)
    for issue in ISSUES
)
PRINCIPALS = tuple(Event(issue, "principal", PAYOUT_END, "principal") for issue in ISSUES)
SKIPPED_COUPON = COUPONS[0]

SNAPSHOT = Snapshot(
    version="long-horizon-v1",
    tax_version="explicit-net-coupons-v1",
    currency="RUB",
    valuation_date=PAYOUT_START,
    positions=POSITIONS,
    expected_events=COUPONS + PRINCIPALS,
    payments=tuple(Payment(event, D("45000")) for event in COUPONS)
    + tuple(Payment(event, D("3000000")) for event in PRINCIPALS),
)

INPUTS = ScenarioInput(
    as_of=AS_OF,
    monthly_income=D("30000"),
    money_basis="today",
    payout_start=PAYOUT_START,
    payout_months=PAYOUT_YEARS * 12,
    initial_capital=D("500000"),
    monthly_contribution=D("15000"),
    annual_inflation=ZERO,
    monthly_accumulation_rate=ZERO,
)

LIMITS = ScenarioLimits(
    version="long-horizon-demo-v1",
    max_issue_share=D("0.5"),
    minimum_terminal_capital=ZERO,
    terminal_values=tuple(TerminalPositionValue(issue, ZERO) for issue in ISSUES),
    monthly_reinvestment_rate=ZERO,
)


def test_long_horizon_conditionally_covers_twenty_years_and_preserves_principal():
    result = calculate_scenario(INPUTS, SNAPSHOT, limits=LIMITS)
    calendar = result.calendar

    assert result.target == D("30000")
    assert result.basket_cost == D("5990000")
    assert result.opening_reserve == D("60000")
    assert result.required_capital == D("6050000")
    assert result.accumulation.available_capital == D("5000000")
    assert result.accumulation.shortfall == D("1050000")
    assert result.accumulation.required_monthly_contribution == D("18500")

    assert len(calendar.months) == calendar.covered_months == 240
    assert calendar.months[0].cash_flow.month == date(2052, 1, 1)
    assert calendar.months[-1].cash_flow.month == date(2071, 12, 1)
    assert calendar.first_deficit_month is None
    assert calendar.max_shortfall == D("0")
    assert all(row.payout == D("30000") for row in calendar.months)
    assert sum(row.payout for row in calendar.months) == D("7200000")
    assert sum(row.cash_flow.net_coupon for row in calendar.months) == D("7200000")
    assert calendar.months[0].ending_reserve == D("30000")
    assert calendar.months[1].ending_reserve == D("0")
    assert calendar.months[2].ending_reserve == D("60000")
    assert calendar.months[-1].ending_reserve == D("60000")
    assert sum(row.cash_flow.principal for row in calendar.months) == D("6000000")
    assert result.terminal_capital == D("6060000")


@pytest.mark.parametrize(
    ("contribution", "available", "shortfall"),
    [
        ("0", "500000", "5550000"),
        ("18500", "6050000", "0"),
        ("20000", "6500000", "0"),
        ("22333.34", "7200002", "0"),
        ("25000", "8000000", "0"),
    ],
)
def test_bond_contribution_alternatives(contribution, available, shortfall):
    inputs = replace(INPUTS, monthly_contribution=D(contribution))
    result = calculate_scenario(inputs, SNAPSHOT, limits=LIMITS)
    assert result.accumulation.available_capital == D(available)
    assert result.accumulation.shortfall == D(shortfall)
    assert result.accumulation.required_monthly_contribution == D("18500")


def test_long_horizon_skip_one_quarterly_coupon_exposes_two_months_of_shortfall():
    result = calculate_scenario(INPUTS, SNAPSHOT, limits=LIMITS, skip_coupon=SKIPPED_COUPON)
    before = calculate_scenario(INPUTS, SNAPSHOT, limits=LIMITS)
    calendar = result.stress_calendar
    assert calendar is not None
    assert result.calendar == before.calendar
    assert result.opening_reserve == before.opening_reserve
    expected_months = [date(year, month, 1) for year in range(2052, 2072) for month in range(1, 13)]
    assert [row.cash_flow.month for row in calendar.months] == expected_months
    assert [row.cash_flow.month for row in result.calendar.months] == expected_months
    assert calendar.covered_months == 238
    assert calendar.first_deficit_month == date(2052, 4, 1)
    assert calendar.max_shortfall == D("30000")
    assert sum(row.shortfall for row in calendar.months) == D("45000")
    assert tuple(row.payout for row in calendar.months[:6]) == (
        D("30000"),
        D("30000"),
        D("30000"),
        D("15000"),
        D("0"),
        D("30000"),
    )
    assert calendar.months[2].cash_flow.net_coupon == D("45000")
    assert calendar.months[2].ending_reserve == D("15000")
    assert calendar.months[3].shortfall == D("15000")
    assert calendar.months[3].cash_flow.net_coupon == ZERO
    assert calendar.months[3].ending_reserve == ZERO
    assert calendar.months[5].ending_reserve == D("60000")
    assert sum(row.cash_flow.principal for row in calendar.months) == D("6000000")
    assert calendar.months[-1].ending_reserve == D("60000")
    assert calendar.months[6:] == before.calendar.months[6:]


def test_long_horizon_preview_spends_capital_and_has_distinct_results():
    payload = OnboardingPreviewInput.model_validate(
        {
            "confirmed": True,
            "take_home_income": "100000.00",
            "monthly_expenses": "80000.00",
            "monthly_income": "30000.00",
            "initial_capital": "500000.00",
            "monthly_contribution": "15000.00",
            "payout_start": "2052-01-01",
            "payout_months": 240,
        }
    )
    preview = build_preview(payload, INPUTS.as_of)
    assert preview.months_to_payout == 300
    assert preview.required_capital == "7200000.00"
    assert preview.projected_capital == "5000000.00"
    assert preview.capital_shortfall == "2200000.00"
    assert preview.projected_monthly_income == "20833.33"
    assert preview.required_monthly_contribution == "22333.34"


def post_preview(**changes):
    client = Client(enforce_csrf_checks=True)
    client.get("/api/auth/session")
    example = OnboardingPreviewInput.model_json_schema()["example"]
    with patch("pension.api.timezone") as clock:
        clock.now.return_value = datetime(2027, 1, 1, tzinfo=UTC)
        response = client.post(
            "/api/v1/onboarding/preview",
            example | changes,
            content_type="application/json",
            HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value,
        )
    assert response.status_code == 200
    return response.json()


@pytest.mark.parametrize(
    ("scenario", "income"), [(None, "20833.33"), ("cbr-2026-12-18", "14013.17")]
)
def test_d0_swagger_preview_matches_the_selected_price_scenario(scenario, income):
    result = post_preview(inflation_scenario=scenario)
    assert result["months_to_payout"] == 300
    assert result["inflation_scenario"] == scenario
    assert result["projected_monthly_income"] == income


def test_long_horizon_preview_repeats_the_same_dated_payments_via_http():
    preview = post_preview(inflation_scenario=None)
    assert preview == post_preview(inflation_scenario=None)
    assert preview["as_of"] == "2027-01-01"
    assert preview["months_to_payout"] == 300
    assert preview["projected_capital"] == "5000000.00"
    assert preview["projected_monthly_income"] == "20833.33"
    assert preview["monthly_income_shortfall"] == "9166.67"
    assert preview["capital_progress_percent"] == 69
    money_path = preview["money_path"]
    assert money_path["total_contributions"] == "4500000.00"
    assert money_path["total_payouts"] == "4999999.20"
    assert money_path["remaining_capital"] == "0.80"
    assert D(money_path["total_payouts"]) + D(money_path["remaining_capital"]) == D(
        preview["projected_capital"]
    )
    points = {point["months_elapsed"]: point for point in money_path["points"]}
    assert points[300] == {
        "months_elapsed": 300,
        "at": "2052-01-01",
        "capital": "5000000.00",
        "paid": "0.00",
        "contributed": "4500000.00",
        "capital_height_bps": 10000,
    }
    assert points[301] == {
        "months_elapsed": 301,
        "at": "2052-02-01",
        "capital": "4979166.67",
        "paid": "20833.33",
        "contributed": "4500000.00",
        "capital_height_bps": 9958,
    }
    assert points[540] == {
        "months_elapsed": 540,
        "at": "2072-01-01",
        "capital": "0.80",
        "paid": "4999999.20",
        "contributed": "4500000.00",
        "capital_height_bps": 0,
    }


def test_long_horizon_minimum_contribution_is_sufficient_to_the_kopeck():
    below = post_preview(inflation_scenario=None, monthly_contribution="22333.33")
    enough = post_preview(inflation_scenario=None, monthly_contribution="22333.34")
    assert below["capital_shortfall"] == "1.00"
    assert enough["capital_shortfall"] == "0.00"
    assert enough["projected_monthly_income"] == "30000.00"
