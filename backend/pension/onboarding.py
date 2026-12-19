from datetime import date
from decimal import ROUND_CEILING, ROUND_DOWN, Context, Decimal, localcontext
from typing import Final

from pension.domain.capital import CENT, ONE, ZERO
from pension.schemas import (
    CalculationInput,
    InflationScenario,
    MoneyPath,
    MoneyPathPoint,
    OnboardingPreview,
)

ESTIMATE_VERSION: Final = "fixed-nominal-v1"
ANNUAL_INFLATION_PERCENT: dict[InflationScenario, Decimal] = {"cbr-2026-12-18": Decimal("4.00")}


class PreviewStartOutOfRange(ValueError):
    pass


def _contribution_weights(months: int, annual_inflation_percent: Decimal) -> list[Decimal]:
    # Each fixed contribution arrives at the end of its month and is valued at today's prices.
    monthly_discount = (ONE + annual_inflation_percent / 100) ** (-ONE / 12)
    discount = ONE
    weights = [ZERO]
    for _ in range(months):
        discount *= monthly_discount
        weights.append(weights[-1] + discount)
    return weights


def _build_money_path(
    payload: CalculationInput,
    as_of: date,
    months: int,
    peak: Decimal,
    monthly_income: Decimal,
    contributions: list[Decimal],
) -> MoneyPath:
    # Sample the start and end of both phases and four intervals within each.
    # Include the first completed payout month even on a long horizon.
    boundaries = {months * i // 4 for i in range(5)}
    boundaries.update(months + payload.payout_months * i // 4 for i in range(5))
    boundaries.add(months + 1)

    points = []
    for elapsed in sorted(boundaries):
        year, month = divmod(as_of.year * 12 + as_of.month - 1 + elapsed, 12)
        contributed = contributions[min(elapsed, months)]
        paid = monthly_income * max(0, elapsed - months)
        capital = payload.initial_capital + contributed - paid
        points.append(
            MoneyPathPoint(
                months_elapsed=elapsed,
                at=date(year, month + 1, 1),
                capital=f"{capital:.2f}",
                paid=f"{paid:.2f}",
                contributed=f"{contributed:.2f}",
                capital_height_bps=int(capital * 10000 / peak) if peak else 0,
            )
        )
    total_payouts = monthly_income * payload.payout_months
    return MoneyPath(
        total_contributions=f"{contributions[-1]:.2f}",
        total_payouts=f"{total_payouts:.2f}",
        remaining_capital=f"{peak - total_payouts:.2f}",
        points=points,
    )


def build_preview(
    payload: CalculationInput, as_of: date, *, monthly_budget: Decimal | None = None
) -> OnboardingPreview:
    months = (payload.payout_start.year - as_of.year) * 12
    months += payload.payout_start.month - as_of.month
    if not 0 <= months <= 1200:
        raise PreviewStartOutOfRange

    inflation_scenario = payload.inflation_scenario
    annual_inflation = (
        ANNUAL_INFLATION_PERCENT[inflation_scenario] if inflation_scenario is not None else None
    )
    with localcontext(Context(prec=50)):
        weights = _contribution_weights(months, annual_inflation or ZERO)
        contributions = [
            (payload.monthly_contribution * weight).quantize(CENT, rounding=ROUND_DOWN)
            for weight in weights
        ]
        available = payload.initial_capital + contributions[-1]
        required = payload.monthly_income * payload.payout_months
        shortfall = max(ZERO, required - available)
        monthly_income = (available / payload.payout_months).quantize(CENT, rounding=ROUND_DOWN)

        needed_from_contributions = max(ZERO, required - payload.initial_capital)
        minimum = None
        if months:
            minimum = (needed_from_contributions / weights[-1]).quantize(
                CENT, rounding=ROUND_CEILING
            )
        elif needed_from_contributions == ZERO:
            minimum = ZERO

        return OnboardingPreview(
            as_of=as_of,
            estimate_version=ESTIMATE_VERSION,
            months_to_payout=months,
            monthly_budget=f"{monthly_budget:.2f}" if monthly_budget is not None else None,
            projected_capital=f"{available:.2f}",
            projected_monthly_income=f"{monthly_income:.2f}",
            required_capital=f"{required:.2f}",
            required_monthly_contribution=f"{minimum:.2f}" if minimum is not None else None,
            capital_shortfall=f"{shortfall:.2f}",
            monthly_income_shortfall=f"{max(ZERO, payload.monthly_income - monthly_income):.2f}",
            capital_progress_percent=int(min(Decimal(100), available * 100 / required)),
            money_path=_build_money_path(
                payload, as_of, months, available, monthly_income, contributions
            ),
            annual_inflation_percent=f"{annual_inflation:.2f}"
            if annual_inflation is not None
            else None,
            inflation_scenario=inflation_scenario,
        )
