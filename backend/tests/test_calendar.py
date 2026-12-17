from datetime import date
from decimal import Decimal as D
from decimal import localcontext

import pytest

from pension.domain.calendar import MonthCashFlow, build_calendar

DECEMBER = date(2026, 12, 1)
JANUARY = date(2027, 1, 1)
FEBRUARY = date(2027, 2, 1)


def test_ac_fr_3_1_coupon_and_reserve_can_leave_a_shortfall():
    result = build_calendar(
        target=D("30000"),
        opening_reserve=D("5000"),
        months=(MonthCashFlow(DECEMBER, D("20000"), D("0"), D("0"), D("0")),),
    )

    row = result.months[0]
    assert row.payout == D("25000")
    assert row.ending_reserve == D("0")
    assert row.shortfall == D("5000")
    assert result.covered_months == 0
    assert result.first_deficit_month == DECEMBER
    assert result.max_shortfall == D("5000")


def test_ac_fr_3_2_redemption_is_a_separate_capital_movement():
    month = MonthCashFlow(DECEMBER, D("2000"), D("0"), D("0"), D("100000"))
    result = build_calendar(target=D("10000"), opening_reserve=D("0"), months=(month,))

    row = result.months[0]
    assert row.cash_flow.principal == D("100000")
    assert row.payout == D("2000")
    assert row.shortfall == D("8000")


def test_ac_fr_3_3_excess_coupon_carries_over_the_year_boundary():
    result = build_calendar(
        target=D("10000"),
        opening_reserve=D("0"),
        months=(
            MonthCashFlow(DECEMBER, D("12000"), D("0"), D("0"), D("0")),
            MonthCashFlow(JANUARY, D("7000"), D("0"), D("0"), D("0")),
        ),
    )

    assert tuple(row.ending_reserve for row in result.months) == (D("2000"), D("0"))
    assert result.covered_months == 1
    assert result.first_deficit_month == JANUARY
    assert result.max_shortfall == D("1000")


def test_ac_fr_3_4_tax_and_coupon_cost_reduce_payout_once():
    month = MonthCashFlow(DECEMBER, D("2000"), D("200"), D("100"), D("0"))
    result = build_calendar(target=D("2000"), opening_reserve=D("0"), months=(month,))

    row = result.months[0]
    assert row.cash_flow.net_coupon == D("1700")
    assert row.payout == D("1700")
    assert row.shortfall == D("300")


def test_calendar_tracks_first_and_largest_shortfalls_separately():
    result = build_calendar(
        target=D("10000"),
        opening_reserve=D("0"),
        months=(
            MonthCashFlow(DECEMBER, D("9000"), D("0"), D("0"), D("0")),
            MonthCashFlow(JANUARY, D("0"), D("0"), D("0"), D("0")),
            MonthCashFlow(FEBRUARY, D("11000"), D("0"), D("0"), D("0")),
        ),
    )

    assert result.covered_months == 1
    assert result.first_deficit_month == DECEMBER
    assert result.max_shortfall == D("10000")
    assert result.months[-1].ending_reserve == D("1000")


def test_exact_kopecks_are_independent_of_the_callers_decimal_context():
    month = MonthCashFlow(DECEMBER, D("15000.070"), D("100.11"), D("0.15"), D("0"))
    with localcontext() as context:
        context.prec = 3
        result = build_calendar(target=D("14900.00"), opening_reserve=D("1.000"), months=(month,))
        assert month.net_coupon == D("14899.81")

    assert result.months[0].ending_reserve == D("0.81")
    assert result.first_deficit_month is None
    assert result.max_shortfall == D("0")


@pytest.mark.parametrize("second_month", [DECEMBER, FEBRUARY])
def test_reject_duplicate_and_missing_months(second_month):
    with pytest.raises(ValueError, match="consecutive"):
        build_calendar(
            target=D("10"),
            opening_reserve=D("0"),
            months=(
                MonthCashFlow(DECEMBER, D("0"), D("0"), D("0"), D("0")),
                MonthCashFlow(second_month, D("0"), D("0"), D("0"), D("0")),
            ),
        )


@pytest.mark.parametrize("amount", ["-0.01", "0.001", "NaN", "Infinity"])
def test_reject_invalid_money(amount):
    with pytest.raises(ValueError, match="Opening reserve"):
        build_calendar(
            target=D("10"),
            opening_reserve=D(amount),
            months=(MonthCashFlow(DECEMBER, D("0"), D("0"), D("0"), D("0")),),
        )


def test_rejects_empty_calendar():
    with pytest.raises(ValueError, match="nonempty horizon"):
        build_calendar(target=D("10"), opening_reserve=D("0"), months=())


def test_rejects_zero_target():
    with pytest.raises(ValueError, match="positive target"):
        build_calendar(
            target=D("0"),
            opening_reserve=D("0"),
            months=(MonthCashFlow(DECEMBER, D("0"), D("0"), D("0"), D("0")),),
        )


def test_rejects_a_month_starting_after_the_first_day():
    with pytest.raises(ValueError, match="first day"):
        MonthCashFlow(date(2026, 12, 2), D("0"), D("0"), D("0"), D("0"))


def test_reject_coupon_charges_exceeding_the_gross_coupon():
    with pytest.raises(ValueError, match="fit within the gross coupon"):
        MonthCashFlow(DECEMBER, D("0.02"), D("0.01"), D("0.02"), D("0"))
