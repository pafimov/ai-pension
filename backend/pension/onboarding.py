from datetime import date
from decimal import ROUND_DOWN, Context, Decimal, localcontext

from pension.domain.capital import CENT, ZERO, capital_plan
from pension.schemas import CalculationInput, MoneyPath, MoneyPathPoint, OnboardingPreview

ESTIMATE_VERSION = "baseline-v1"


class PreviewStartOutOfRange(ValueError):
    pass


def _build_money_path(
    payload: CalculationInput,
    as_of: date,
    months: int,
    peak: Decimal,
    monthly_income: Decimal,
) -> MoneyPath:
    # Sample the start and end of both phases and four intervals within each.
    # Include the first completed payout month even on a long horizon.
    boundaries = {months * i // 4 for i in range(5)}
    boundaries.update(months + payload.payout_months * i // 4 for i in range(5))
    boundaries.add(months + 1)

    with localcontext(Context(prec=50)):
        points = []
        for elapsed in sorted(boundaries):
            year, month = divmod(as_of.year * 12 + as_of.month - 1 + elapsed, 12)
            contributed = payload.monthly_contribution * min(elapsed, months)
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
        total_contributions = payload.monthly_contribution * months
        total_payouts = monthly_income * payload.payout_months
        return MoneyPath(
            total_contributions=f"{total_contributions:.2f}",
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

    required = payload.monthly_income * payload.payout_months
    plan = capital_plan(
        required=required,
        initial=payload.initial_capital,
        contribution=payload.monthly_contribution,
        months=months,
        monthly_rate=ZERO,
    )
    monthly_income = (plan.available_capital / payload.payout_months).quantize(
        CENT, rounding=ROUND_DOWN
    )
    minimum = plan.required_monthly_contribution
    if minimum is None and plan.shortfall == ZERO:
        minimum = ZERO

    return OnboardingPreview(
        as_of=as_of,
        estimate_version=ESTIMATE_VERSION,
        months_to_payout=months,
        monthly_budget=f"{monthly_budget:.2f}" if monthly_budget is not None else None,
        projected_capital=f"{plan.available_capital:.2f}",
        projected_monthly_income=f"{monthly_income:.2f}",
        required_capital=f"{required:.2f}",
        required_monthly_contribution=f"{minimum:.2f}" if minimum is not None else None,
        capital_shortfall=f"{plan.shortfall:.2f}",
        monthly_income_shortfall=f"{max(ZERO, payload.monthly_income - monthly_income):.2f}",
        capital_progress_percent=int(min(Decimal(100), plan.available_capital * 100 / required)),
        money_path=_build_money_path(
            payload, as_of, months, plan.available_capital, monthly_income
        ),
    )
