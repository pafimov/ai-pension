from datetime import date
from decimal import ROUND_DOWN, Decimal

from pension.domain.capital import CENT, ZERO, capital_plan
from pension.schemas import OnboardingPreview, OnboardingPreviewInput


class PreviewStartOutOfRange(ValueError):
    pass


def build_preview(payload: OnboardingPreviewInput, as_of: date) -> OnboardingPreview:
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
        months_to_payout=months,
        monthly_budget=f"{payload.monthly_budget:.2f}"
        if payload.monthly_budget is not None
        else None,
        projected_capital=f"{plan.available_capital:.2f}",
        projected_monthly_income=f"{monthly_income:.2f}",
        required_capital=f"{required:.2f}",
        required_monthly_contribution=f"{minimum:.2f}" if minimum is not None else None,
        capital_shortfall=f"{plan.shortfall:.2f}",
        monthly_income_shortfall=f"{max(ZERO, payload.monthly_income - monthly_income):.2f}",
        capital_progress_percent=int(min(Decimal(100), plan.available_capital * 100 / required)),
    )
