from dataclasses import replace
from datetime import date
from decimal import Decimal as D
from decimal import localcontext

import pytest

from pension.domain.scenario import calculate_scenario
from pension.domain.snapshot import evaluate_basket
from pension.examples import (
    COUPON,
    INPUTS,
    LIMITS,
    MISSING_PAYMENT_SNAPSHOT,
    MISSING_PRICE_SNAPSHOT,
    POSITION,
    PRINCIPAL,
    SNAPSHOT,
    START,
)


def test_fixed_snapshot_matches_ac_fr_2_1_and_fr_2_2_and_replays():
    result = calculate_scenario(INPUTS, SNAPSHOT, limits=LIMITS)
    assert result.snapshot == SNAPSHOT
    assert result.inputs == INPUTS
    assert result.basket_cost == D("110000.00")
    assert result.opening_reserve == D("10000.00")
    assert result.required_capital == D("120000.00")
    assert result.terminal_capital == D("110000.00")
    assert result.accumulation.available_capital == D("96000.00")
    assert result.accumulation.required_monthly_contribution == D("10000.00")
    assert result.accumulation.shortfall == D("24000.00")
    assert result.calendar.covered_months == 2
    assert result.calendar.first_deficit_month is None
    assert result.calendar.months[0].cash_flow.net_coupon == D("0")
    assert result.calendar.months[1].cash_flow.net_coupon == D("20000.00")
    assert result.calendar.months[1].cash_flow.principal == D("100000.00")
    with localcontext() as context:
        context.prec = 10
        assert calculate_scenario(INPUTS, SNAPSHOT, limits=LIMITS) == result


def test_ac_fr_2_3_convert_current_rubles_to_start_date_once():
    inputs = replace(INPUTS, money_basis="today", monthly_income=D("30000"))
    result = calculate_scenario(inputs, SNAPSHOT, limits=LIMITS)
    assert result.target == D("33000.00")
    assert tuple(row.payout for row in result.calendar.months) == (D("33000"), D("33000"))
    future = calculate_scenario(replace(inputs, money_basis="future"), SNAPSHOT, limits=LIMITS)
    assert future.target == D("30000")


def test_unrepresentable_inflation_adjusted_target_reports_a_validation_error():
    inputs = replace(INPUTS, as_of=date(1927, 1, 1), money_basis="today", annual_inflation=D("10"))
    with pytest.raises(ValueError, match="Payout target exceeds"):
        calculate_scenario(inputs, SNAPSHOT, limits=LIMITS)


def test_ac_fr_2_6_immediate_start():
    inputs = replace(INPUTS, as_of=START, initial_capital=D("90000"))
    result = calculate_scenario(inputs, SNAPSHOT, limits=LIMITS)
    assert result.accumulation.required_monthly_contribution is None
    assert result.accumulation.shortfall == D("30000.00")


def test_income_must_be_representable_in_kopecks():
    with pytest.raises(ValueError, match="Monthly income"):
        calculate_scenario(replace(INPUTS, monthly_income=D("10000.001")), SNAPSHOT, limits=LIMITS)


def test_skipped_coupon_preserves_reserve_base_and_principal():
    baseline = calculate_scenario(INPUTS, SNAPSHOT, limits=LIMITS)
    comparison = calculate_scenario(INPUTS, SNAPSHOT, limits=LIMITS, skip_coupon=COUPON)
    assert comparison.calendar == baseline.calendar
    assert comparison.opening_reserve == baseline.opening_reserve
    assert comparison.skipped_coupon == COUPON
    stress = comparison.stress_calendar
    assert stress is not None
    assert stress.months[0] == baseline.calendar.months[0]
    assert stress.covered_months == 1
    assert stress.first_deficit_month == date(2027, 2, 1)
    assert stress.max_shortfall == D("10000.00")
    assert stress.months[1].cash_flow.principal == D("100000.00")


def test_ac_nfr_3_1_missing_price_identifies_issue_and_field():
    with pytest.raises(ValueError, match="DEMO-01: missing clean_price"):
        calculate_scenario(INPUTS, MISSING_PRICE_SNAPSHOT, limits=LIMITS)


@pytest.mark.parametrize("skipped_coupon", [None, COUPON])
def test_ac_nfr_3_2_missing_control_event_fails_even_in_stress(skipped_coupon):
    with pytest.raises(ValueError, match="DEMO-01: missing payment coupon-02"):
        calculate_scenario(
            INPUTS, MISSING_PAYMENT_SNAPSHOT, limits=LIMITS, skip_coupon=skipped_coupon
        )


def test_snapshot_rejects_duplicate_payments_and_fractional_lot_counts():
    duplicate = replace(SNAPSHOT, payments=(*SNAPSHOT.payments, SNAPSHOT.payments[0]))
    with pytest.raises(ValueError, match="duplicate payment coupon-02"):
        evaluate_basket(duplicate, payout_months=2)
    invalid = replace(SNAPSHOT, positions=(replace(POSITION, lots=1.5),))
    with pytest.raises(ValueError, match="DEMO-01: lots must be a positive integer"):
        evaluate_basket(invalid, payout_months=2)


def test_only_a_coupon_in_the_control_calendar_can_be_skipped():
    with pytest.raises(ValueError, match="must be a coupon"):
        calculate_scenario(INPUTS, SNAPSHOT, limits=LIMITS, skip_coupon=PRINCIPAL)


def test_all_prices_must_use_the_same_date_as_the_target():
    stale = replace(SNAPSHOT, valuation_date=date(2026, 12, 1))
    with pytest.raises(ValueError, match="prices must be on the payout start date"):
        calculate_scenario(INPUTS, stale, limits=LIMITS)
