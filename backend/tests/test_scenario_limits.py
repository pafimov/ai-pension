from dataclasses import replace
from datetime import date
from decimal import Decimal as D

import pytest

from pension.domain.scenario import (
    BasketLimitViolation,
    ScenarioInput,
    ScenarioLimits,
    TerminalPositionValue,
    calculate_scenario,
)
from pension.domain.snapshot import Event, Payment, Position, Snapshot

START = date(2027, 3, 1)
AMORTIZATION = Event("A", "amortization", date(2027, 3, 10), "principal")
MATURITY = Event("A", "maturity", date(2027, 4, 10), "principal")
COUPON = Event("B", "coupon", date(2027, 4, 20), "coupon")
SNAPSHOT = Snapshot(
    version="limits-example-v1",
    tax_version="explicit-amounts-v1",
    currency="RUB",
    valuation_date=START,
    positions=(
        Position("A", D("55"), D("0"), lot_size=5, lots=2, purchase_fee=D("50")),
        Position("B", D("39"), D("0"), lot_size=5, lots=2, purchase_fee=D("10")),
    ),
    expected_events=(AMORTIZATION, MATURITY, COUPON),
    payments=(
        Payment(AMORTIZATION, D("200")),
        Payment(MATURITY, D("300")),
        Payment(COUPON, D("150")),
    ),
)
INPUTS = ScenarioInput(
    as_of=date(2027, 1, 1),
    monthly_income=D("100"),
    money_basis="future",
    payout_start=START,
    payout_months=2,
    initial_capital=D("0"),
    monthly_contribution=D("0"),
    annual_inflation=D("0"),
    monthly_accumulation_rate=D("0"),
)
LIMITS = ScenarioLimits(
    version="limits-example-v1",
    max_issue_share=D("0.60"),
    minimum_terminal_capital=D("804.00"),
    terminal_values=(TerminalPositionValue("A", D("0")), TerminalPositionValue("B", D("250"))),
    monthly_reinvestment_rate=D("0.02"),
)


def test_terminal_capital_counts_residual_value_reserve_and_reinvested_principal():
    result = calculate_scenario(INPUTS, SNAPSHOT, limits=LIMITS)

    assert result.limits == LIMITS
    assert result.terminal_capital == D("804.00")
    assert result.basket_cost == D("1000.00")
    assert result.opening_reserve == D("100.00")
    assert result.calendar.months[0].ending_reserve == D("0.00")
    assert result.calendar.months[1].ending_reserve == D("50.00")
    assert result.accumulation.required_monthly_contribution == D("550.00")


def test_ac_fr_2_7_rejects_terminal_limit_before_proposing_contribution(monkeypatch):
    def unexpected_plan(**_kwargs):
        pytest.fail("A basket below the terminal limit cannot get a contribution proposal")

    monkeypatch.setattr("pension.domain.scenario.capital_plan", unexpected_plan)
    limits = replace(LIMITS, minimum_terminal_capital=D("804.01"))

    with pytest.raises(BasketLimitViolation) as result:
        calculate_scenario(INPUTS, SNAPSHOT, limits=limits)

    assert result.value.code == "minimum_terminal_capital"
    assert result.value.issue is None
    assert result.value.actual == D("804.00")
    assert result.value.limit == D("804.01")


def test_rejects_issue_limit_using_purchase_expenses():
    limits = replace(LIMITS, max_issue_share=D("0.59"))

    with pytest.raises(BasketLimitViolation) as result:
        calculate_scenario(INPUTS, SNAPSHOT, limits=limits)

    assert result.value.code == "issue_concentration"
    assert result.value.issue == "A"
    assert result.value.actual == D("0.60")
    assert result.value.limit == D("0.59")


def test_does_not_round_a_limit_up_to_the_actual_issue_share():
    limits = replace(LIMITS, max_issue_share=D("0.5" + "9" * 50))

    with pytest.raises(BasketLimitViolation) as result:
        calculate_scenario(INPUTS, SNAPSHOT, limits=limits)

    assert result.value.actual == D("0.60")
    assert result.value.limit == limits.max_issue_share


@pytest.mark.parametrize(
    "values",
    [
        (TerminalPositionValue("A", D("0")),),
        (*LIMITS.terminal_values, TerminalPositionValue("A", D("0"))),
        (LIMITS.terminal_values[0], TerminalPositionValue("C", D("250"))),
    ],
)
def test_requires_exactly_one_terminal_value_for_each_purchased_issue(values):
    with pytest.raises(ValueError, match="Exactly one terminal value per purchased issue"):
        calculate_scenario(INPUTS, SNAPSHOT, limits=replace(LIMITS, terminal_values=values))


@pytest.mark.parametrize(
    ("limits", "reason"),
    [
        (replace(LIMITS, version=""), "limits version"),
        (replace(LIMITS, max_issue_share=D("1.01")), "Maximum issue share"),
        (replace(LIMITS, minimum_terminal_capital=D("-0.01")), "Minimum terminal capital"),
        (replace(LIMITS, monthly_reinvestment_rate=D("-1")), "Monthly reinvestment rate"),
    ],
)
def test_rejects_invalid_limit_inputs(limits, reason):
    with pytest.raises(ValueError, match=reason):
        calculate_scenario(INPUTS, SNAPSHOT, limits=limits)
