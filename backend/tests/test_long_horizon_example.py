import json
from dataclasses import replace
from datetime import UTC, date, datetime
from decimal import Decimal as D
from pathlib import Path
from unittest.mock import patch

import pytest
from django.core.management import call_command
from django.test import Client

from pension.domain.scenario import calculate_scenario
from pension.long_horizon_example import INPUTS, LIMITS, SKIPPED_COUPON, SNAPSHOT
from pension.onboarding import build_preview
from pension.schemas import OnboardingPreviewInput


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
    ],
)
def test_demo_contribution_alternatives(contribution, available, shortfall):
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
    assert calendar.months[5].ending_reserve == D("60000")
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


@pytest.mark.parametrize(
    ("scenario", "income"), [(None, "20833.33"), ("cbr-2026-12-18", "14013.17")]
)
def test_d0_swagger_preview_matches_the_selected_price_scenario(scenario, income):
    client = Client(enforce_csrf_checks=True)
    client.get("/api/auth/session")
    example = OnboardingPreviewInput.model_json_schema()["example"]
    with patch("pension.api.timezone") as clock:
        clock.now.return_value = datetime(2026, 12, 1, tzinfo=UTC)
        response = client.post(
            "/api/v1/onboarding/preview",
            example | {"payout_start": "2051-12-01", "inflation_scenario": scenario},
            content_type="application/json",
            HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value,
        )
    assert response.status_code == 200
    result = response.json()
    assert result["months_to_payout"] == 300
    assert result["inflation_scenario"] == scenario
    assert result["projected_monthly_income"] == income


def test_export_long_horizon_demo_contains_all_months_and_server_preview(tmp_path):
    output = tmp_path / "data.js"
    call_command("export_long_horizon_demo", output)
    published = Path(__file__).resolve().parents[2] / "docs/product/stage-0/prototype/data.js"
    assert output.read_bytes() == published.read_bytes()
    source = output.read_text(encoding="utf-8")
    data = json.loads(source.removeprefix("window.PENSION_DEMO = ").removesuffix(";\n"))
    choices = {choice["key"]: choice for choice in data["choices"]}
    assert data["accumulation_months"] == 300
    assert data["payout_months"] == 240
    assert data["payout_end"] == "2071-12-01"
    assert set(choices) == {"0.00", "15000.00", "18500.00", "22333.34", "25000.00"}
    preview = choices["15000.00"]["preview"]
    assert preview["projected_monthly_income"] == "20833.33"
    assert preview["monthly_income_shortfall"] == "9166.67"
    assert preview["capital_progress_percent"] == 69
    money_path = preview["money_path"]
    assert money_path["total_contributions"] == "4500000.00"
    assert money_path["total_payouts"] == "4999999.20"
    assert money_path["remaining_capital"] == "0.80"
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
    assert choices["22333.34"]["preview"]["capital_shortfall"] == "0.00"
    assert choices["18500.00"]["bond"]["capital_shortfall"] == "0.00"
    base = data["bond"]["base"]
    stress = data["bond"]["stress"]
    assert base["covered_months"] == 240
    assert stress["covered_months"] == 238
    assert base["terminal_capital"] == stress["terminal_capital"] == "6060000.00"
    assert len(base["years"]) == len(stress["years"]) == 20
    assert all(len(year["months"]) == 12 for year in base["years"] + stress["years"])
    assert stress["years"][0]["months"][3]["shortfall"] == "15000.00"
    assert stress["years"][0]["months"][3]["reserve_used"] == "15000.00"
