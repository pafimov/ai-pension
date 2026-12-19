from datetime import UTC, datetime
from unittest.mock import patch

import pytest
from django.contrib.auth.models import User
from django.contrib.sessions.models import Session
from django.test import Client

from pension.models import Goal

pytestmark = pytest.mark.django_db

BUDGET_URL = "/api/v1/onboarding/budget"
PREVIEW_URL = "/api/v1/onboarding/preview"
EVALUATION_TIME = datetime(2026, 12, 31, 23, 59, tzinfo=UTC)


@pytest.fixture
def guest():
    client = Client(enforce_csrf_checks=True)
    assert client.get("/api/auth/session").json() == {"user": None}
    return client


def preview_payload(**changes):
    return {
        "confirmed": True,
        "monthly_income": "10000.00",
        "payout_start": "2027-12-01",
        "payout_months": 12,
        "initial_capital": "0.00",
        "monthly_contribution": "8000.00",
        "take_home_income": "55000.50",
        "monthly_expenses": "43500.20",
    } | changes


def post(guest, url, data, **headers):
    with patch("pension.api.timezone.now", return_value=EVALUATION_TIME):
        return guest.post(
            url,
            data,
            content_type="application/json",
            HTTP_X_CSRFTOKEN=guest.cookies["csrftoken"].value,
            **headers,
        )


def money_path_point(elapsed, at, capital, paid, contributed, height):
    return {
        "months_elapsed": elapsed,
        "at": at,
        "capital": capital,
        "paid": paid,
        "contributed": contributed,
        "capital_height_bps": height,
    }


def test_guest_gets_preview_without_account_or_storage(guest):
    response = post(guest, PREVIEW_URL, preview_payload())
    assert response.status_code == 200
    assert response.json() == {
        "monthly_budget": "11500.30",
        "as_of": "2026-12-01",
        "estimate_version": "fixed-nominal-v1",
        "months_to_payout": 12,
        "projected_capital": "96000.00",
        "projected_monthly_income": "8000.00",
        "required_capital": "120000.00",
        "required_monthly_contribution": "10000.00",
        "capital_shortfall": "24000.00",
        "monthly_income_shortfall": "2000.00",
        "capital_progress_percent": 80,
        "annual_inflation_percent": None,
        "inflation_scenario": None,
        "money_path": {
            "total_contributions": "96000.00",
            "total_payouts": "96000.00",
            "remaining_capital": "0.00",
            "points": [
                money_path_point(0, "2026-12-01", "0.00", "0.00", "0.00", 0),
                money_path_point(3, "2027-03-01", "24000.00", "0.00", "24000.00", 2500),
                money_path_point(6, "2027-06-01", "48000.00", "0.00", "48000.00", 5000),
                money_path_point(9, "2027-09-01", "72000.00", "0.00", "72000.00", 7500),
                money_path_point(12, "2027-12-01", "96000.00", "0.00", "96000.00", 10000),
                money_path_point(13, "2028-01-01", "88000.00", "8000.00", "96000.00", 9166),
                money_path_point(15, "2028-03-01", "72000.00", "24000.00", "96000.00", 7500),
                money_path_point(18, "2028-06-01", "48000.00", "48000.00", "96000.00", 5000),
                money_path_point(21, "2028-09-01", "24000.00", "72000.00", "96000.00", 2500),
                money_path_point(24, "2028-12-01", "0.00", "96000.00", "96000.00", 0),
            ],
        },
    }
    assert response["Cache-Control"] == "no-store, private"
    assert "sessionid" not in response.cookies
    assert guest.get("/api/v1/goal").status_code == 401
    assert not User.objects.exists()
    assert not Goal.objects.exists()
    assert not Session.objects.exists()


def test_monthly_income_rounds_down_and_required_contribution_rounds_up(guest):
    response = post(
        guest,
        PREVIEW_URL,
        preview_payload(
            monthly_income="10.01",
            payout_start="2027-03-01",
            payout_months=2,
            initial_capital="10.01",
            monthly_contribution="1.00",
        ),
    )
    assert response.status_code == 200
    result = response.json()
    assert result["projected_capital"] == "13.01"
    assert result["projected_monthly_income"] == "6.50"
    assert result["required_monthly_contribution"] == "3.34"
    assert result["capital_shortfall"] == "7.01"
    assert result["money_path"] == {
        "total_contributions": "3.00",
        "total_payouts": "13.00",
        "remaining_capital": "0.01",
        "points": [
            money_path_point(0, "2026-12-01", "10.01", "0.00", "0.00", 7694),
            money_path_point(1, "2027-01-01", "11.01", "0.00", "1.00", 8462),
            money_path_point(2, "2027-02-01", "12.01", "0.00", "2.00", 9231),
            money_path_point(3, "2027-03-01", "13.01", "0.00", "3.00", 10000),
            money_path_point(4, "2027-04-01", "6.51", "6.50", "3.00", 5003),
            money_path_point(5, "2027-05-01", "0.01", "13.00", "3.00", 7),
        ],
    }


def test_direct_contribution_supports_a_long_horizon_without_budget_disclosure(guest):
    data = preview_payload(
        contribution_mode="direct",
        monthly_income="30000.00",
        payout_start="2051-12-01",
        payout_months=240,
        initial_capital="500000.00",
        monthly_contribution="15000.00",
    )
    del data["take_home_income"]
    del data["monthly_expenses"]
    result = post(guest, PREVIEW_URL, data)
    assert result.status_code == 200
    assert result.json() == {
        "monthly_budget": None,
        "as_of": "2026-12-01",
        "estimate_version": "fixed-nominal-v1",
        "months_to_payout": 300,
        "projected_capital": "5000000.00",
        "projected_monthly_income": "20833.33",
        "required_capital": "7200000.00",
        "required_monthly_contribution": "22333.34",
        "capital_shortfall": "2200000.00",
        "monthly_income_shortfall": "9166.67",
        "capital_progress_percent": 69,
        "annual_inflation_percent": None,
        "inflation_scenario": None,
        "money_path": {
            "total_contributions": "4500000.00",
            "total_payouts": "4999999.20",
            "remaining_capital": "0.80",
            "points": [
                money_path_point(0, "2026-12-01", "500000.00", "0.00", "0.00", 1000),
                money_path_point(75, "2033-03-01", "1625000.00", "0.00", "1125000.00", 3250),
                money_path_point(150, "2039-06-01", "2750000.00", "0.00", "2250000.00", 5500),
                money_path_point(225, "2045-09-01", "3875000.00", "0.00", "3375000.00", 7750),
                money_path_point(300, "2051-12-01", "5000000.00", "0.00", "4500000.00", 10000),
                money_path_point(301, "2052-01-01", "4979166.67", "20833.33", "4500000.00", 9958),
                money_path_point(360, "2056-12-01", "3750000.20", "1249999.80", "4500000.00", 7500),
                money_path_point(420, "2061-12-01", "2500000.40", "2499999.60", "4500000.00", 5000),
                money_path_point(480, "2066-12-01", "1250000.60", "3749999.40", "4500000.00", 2500),
                money_path_point(540, "2071-12-01", "0.80", "4999999.20", "4500000.00", 0),
            ],
        },
    }
    assert not Goal.objects.exists()
    assert not Session.objects.exists()


def test_fixed_contributions_and_payouts_are_valued_at_todays_prices(guest):
    response = post(
        guest,
        PREVIEW_URL,
        {
            "confirmed": True,
            "monthly_income": "120000.00",
            "payout_start": "2051-12-01",
            "payout_months": 240,
            "initial_capital": "1200000.00",
            "monthly_contribution": "80000.00",
            "contribution_mode": "direct",
            "inflation_scenario": "cbr-2026-12-18",
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["estimate_version"] == "fixed-nominal-v1"
    assert result["inflation_scenario"] == "cbr-2026-12-18"
    assert result["annual_inflation_percent"] == "4.00"
    assert result["projected_capital"] == "16470198.34"
    assert result["projected_monthly_income"] == "68625.82"
    assert result["required_capital"] == "28800000.00"
    assert result["required_monthly_contribution"] == "144595.38"
    assert result["capital_shortfall"] == "12329801.66"
    assert result["monthly_income_shortfall"] == "51374.18"
    assert result["capital_progress_percent"] == 57

    path = result["money_path"]
    assert path["total_contributions"] == "15270198.34"
    assert path["total_payouts"] == "16470196.80"
    assert path["remaining_capital"] == "1.54"
    assert path["points"][1] == money_path_point(
        75, "2033-03-01", "6512499.98", "0.00", "5312499.98", 3954
    )
    assert path["points"][4] == money_path_point(
        300, "2051-12-01", "16470198.34", "0.00", "15270198.34", 10000
    )
    assert path["points"][5] == money_path_point(
        301, "2052-01-01", "16401572.52", "68625.82", "15270198.34", 9958
    )
    assert path["points"][-1] == money_path_point(
        540, "2071-12-01", "1.54", "16470196.80", "15270198.34", 0
    )


def test_existing_savings_keep_their_purchasing_power_without_new_contributions(guest):
    response = post(
        guest,
        PREVIEW_URL,
        preview_payload(
            payout_start="2051-12-01",
            initial_capital="120000.00",
            monthly_contribution="0.00",
            inflation_scenario="cbr-2026-12-18",
        ),
    )
    assert response.status_code == 200
    result = response.json()
    assert result["projected_capital"] == "120000.00"
    assert result["projected_monthly_income"] == "10000.00"
    assert result["required_monthly_contribution"] == "0.00"
    assert result["monthly_budget"] == "11500.30"
    assert result["money_path"]["total_contributions"] == "0.00"
    assert result["money_path"]["total_payouts"] == "120000.00"


def test_direct_mode_rejects_mixed_or_incomplete_budget_input(guest):
    assert post(guest, PREVIEW_URL, preview_payload(contribution_mode="direct")).status_code == 422
    data = preview_payload()
    del data["monthly_expenses"]
    assert post(guest, PREVIEW_URL, data).status_code == 422
    del data["take_home_income"]
    assert post(guest, PREVIEW_URL, data).status_code == 422


@pytest.mark.parametrize(
    ("initial", "expected_monthly", "shortfall"),
    [("90000.00", None, "30000.00"), ("120000.00", "0.00", "0.00")],
)
@pytest.mark.parametrize("inflation_scenario", [None, "cbr-2026-12-18"])
def test_payouts_start_this_month(guest, initial, expected_monthly, shortfall, inflation_scenario):
    response = post(
        guest,
        PREVIEW_URL,
        preview_payload(
            payout_start="2026-12-01",
            initial_capital=initial,
            inflation_scenario=inflation_scenario,
        ),
    )
    assert response.status_code == 200
    result = response.json()
    assert result["months_to_payout"] == 0
    assert result["projected_capital"] == initial
    assert result["required_monthly_contribution"] == expected_monthly
    assert result["capital_shortfall"] == shortfall
    path = result["money_path"]
    assert path["total_contributions"] == "0.00"
    assert path["total_payouts"] == initial
    assert path["remaining_capital"] == "0.00"
    assert [point["months_elapsed"] for point in path["points"]] == [0, 1, 3, 6, 9, 12]
    assert path["points"][0] == money_path_point(0, "2026-12-01", initial, "0.00", "0.00", 10000)
    assert path["points"][-1] == money_path_point(12, "2027-12-01", "0.00", initial, "0.00", 0)


def test_zero_capital_for_immediate_one_month_payout(guest):
    response = post(
        guest,
        PREVIEW_URL,
        preview_payload(payout_start="2026-12-01", payout_months=1, initial_capital="0.00"),
    )
    assert response.status_code == 200
    result = response.json()
    assert result["projected_capital"] == result["projected_monthly_income"] == "0.00"
    assert result["money_path"] == {
        "total_contributions": "0.00",
        "total_payouts": "0.00",
        "remaining_capital": "0.00",
        "points": [
            money_path_point(0, "2026-12-01", "0.00", "0.00", "0.00", 0),
            money_path_point(1, "2027-01-01", "0.00", "0.00", "0.00", 0),
        ],
    }


def test_maximum_supported_accumulation_horizon_and_money(guest):
    data = preview_payload(
        monthly_income="99999999999999.99",
        payout_start="2126-12-01",
        payout_months=1200,
        initial_capital="99999999999999.99",
        monthly_contribution="99999999999999.99",
        contribution_mode="direct",
    )
    del data["take_home_income"]
    del data["monthly_expenses"]
    response = post(guest, PREVIEW_URL, data)
    assert response.status_code == 200
    result = response.json()
    assert result["months_to_payout"] == 1200
    assert result["required_capital"] == "119999999999999988.00"
    assert result["projected_capital"] == "120099999999999987.99"
    assert result["projected_monthly_income"] == "100083333333333.32"
    path = result["money_path"]
    assert path["total_contributions"] == "119999999999999988.00"
    assert path["total_payouts"] == "120099999999999984.00"
    assert path["remaining_capital"] == "3.99"
    assert [point["months_elapsed"] for point in path["points"]] == [
        0,
        300,
        600,
        900,
        1200,
        1201,
        1500,
        1800,
        2100,
        2400,
    ]
    assert path["points"][4] == money_path_point(
        1200, "2126-12-01", "120099999999999987.99", "0.00", "119999999999999988.00", 10000
    )
    assert path["points"][-1] == money_path_point(
        2400, "2226-12-01", "3.99", "120099999999999984.00", "119999999999999988.00", 0
    )


@pytest.mark.parametrize(
    "changes",
    [
        {"confirmed": False},
        {"confirmed": 1},
        {"confirmed": "true"},
        {"initial_capital": "-1"},
        {"monthly_income": "0"},
        {"monthly_contribution": "1.001"},
        {"monthly_contribution": 8000},
        {"inflation_scenario": "unreviewed"},
        {"monthly_expenses": "-0.01"},
        {"take_home_income": "4000", "monthly_expenses": "5000"},
        {"monthly_contribution": "11500.31"},
        {"payout_months": True},
        {"payout_months": 0},
        {"payout_months": 1201},
        {"payout_start": "2026-11-01"},
        {"payout_start": "2127-01-01"},
        {"payout_start": "2027-12-02"},
        {"payout_start": "2027-12-01T00:00:00"},
        {"owner": "owner"},
    ],
)
def test_preview_rejects_bad_input(guest, changes):
    assert post(guest, PREVIEW_URL, preview_payload(**changes)).status_code == 422


def test_preview_requires_confirmation_field(guest):
    data = preview_payload()
    del data["confirmed"]
    assert post(guest, PREVIEW_URL, data).status_code == 422


def test_preview_date_errors_identify_the_same_field(guest):
    past = post(guest, PREVIEW_URL, preview_payload(payout_start="2026-11-01")).json()
    invalid_day = post(guest, PREVIEW_URL, preview_payload(payout_start="2027-01-02")).json()
    assert past["detail"][0]["loc"] == invalid_day["detail"][0]["loc"]
    assert past["detail"][0]["loc"][-1] == "payout_start"


@pytest.mark.parametrize(("expenses", "expected"), [("43500.20", "11500.30"), ("60000.00", "0.00")])
def test_guest_budget_shows_the_available_amount(guest, expenses, expected):
    response = post(
        guest, BUDGET_URL, {"take_home_income": "55000.50", "monthly_expenses": expenses}
    )
    assert response.status_code == 200
    assert response.json() == {"monthly_budget": expected}
    assert response["Cache-Control"] == "no-store, private"
    assert not Session.objects.exists()


def test_budget_rejects_bad_input(guest):
    assert (
        post(guest, BUDGET_URL, {"take_home_income": 50000, "monthly_expenses": "1000"}).status_code
        == 422
    )
    assert post(guest, BUDGET_URL, preview_payload()).status_code == 422


@pytest.mark.parametrize("url", [BUDGET_URL, PREVIEW_URL])
def test_anonymous_post_requires_csrf_before_validation(guest, url):
    assert guest.post(url, {}, content_type="application/json").status_code == 403
    assert post(guest, url, {}, HTTP_ORIGIN="https://attacker.invalid").status_code == 403
