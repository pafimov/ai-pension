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


def test_guest_gets_preview_without_account_or_storage(guest):
    response = post(guest, PREVIEW_URL, preview_payload())
    assert response.status_code == 200
    assert response.json() == {
        "monthly_budget": "11500.30",
        "as_of": "2026-12-01",
        "months_to_payout": 12,
        "projected_capital": "96000.00",
        "projected_monthly_income": "8000.00",
        "required_capital": "120000.00",
        "required_monthly_contribution": "10000.00",
        "capital_shortfall": "24000.00",
        "monthly_income_shortfall": "2000.00",
        "capital_progress_percent": 80,
    }
    assert response["Cache-Control"] == "no-store, private"
    assert "sessionid" not in response.cookies
    assert guest.get("/api/v1/goals").status_code == 401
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
        "months_to_payout": 300,
        "projected_capital": "5000000.00",
        "projected_monthly_income": "20833.33",
        "required_capital": "7200000.00",
        "required_monthly_contribution": "22333.34",
        "capital_shortfall": "2200000.00",
        "monthly_income_shortfall": "9166.67",
        "capital_progress_percent": 69,
    }
    assert not Goal.objects.exists()
    assert not Session.objects.exists()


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
def test_payouts_start_this_month(guest, initial, expected_monthly, shortfall):
    response = post(
        guest, PREVIEW_URL, preview_payload(payout_start="2026-12-01", initial_capital=initial)
    )
    assert response.status_code == 200
    result = response.json()
    assert result["months_to_payout"] == 0
    assert result["projected_capital"] == initial
    assert result["required_monthly_contribution"] == expected_monthly
    assert result["capital_shortfall"] == shortfall


def test_maximum_supported_accumulation_horizon_and_money(guest):
    response = post(
        guest,
        PREVIEW_URL,
        preview_payload(
            monthly_income="99999999999999.99", payout_start="2126-12-01", payout_months=1200
        ),
    )
    assert response.status_code == 200
    result = response.json()
    assert result["months_to_payout"] == 1200
    assert result["required_capital"] == "119999999999999988.00"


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
