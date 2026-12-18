import json
from dataclasses import replace
from decimal import Decimal
from itertools import groupby
from pathlib import Path

from django.core.management.base import BaseCommand

from pension.domain.calendar import CalendarResult
from pension.domain.capital import ZERO, capital_plan
from pension.domain.scenario import calculate_scenario
from pension.long_horizon_example import INPUTS, LIMITS, PAYOUT_END, SKIPPED_COUPON, SNAPSHOT
from pension.onboarding import build_preview
from pension.schemas import OnboardingPreviewInput

CONTRIBUTIONS = tuple(Decimal(value) for value in ("0", "15000", "18500", "22333.34", "25000"))
ACCUMULATION_MONTHS = (INPUTS.payout_start.year - INPUTS.as_of.year) * 12
ACCUMULATION_MONTHS += INPUTS.payout_start.month - INPUTS.as_of.month


def _money(value: Decimal) -> str:
    return f"{value:.2f}"


def _progress(capital: Decimal, required: Decimal) -> int:
    return int(min(Decimal(100), capital * 100 / required))


def _milestones(contribution: Decimal, required: Decimal) -> list[dict]:
    points = []
    for months in range(0, ACCUMULATION_MONTHS + 1, 60):
        plan = capital_plan(
            required=required,
            initial=INPUTS.initial_capital,
            contribution=contribution,
            months=months,
            monthly_rate=INPUTS.monthly_accumulation_rate,
        )
        points.append(
            {
                "year": INPUTS.as_of.year + months // 12,
                "capital": _money(plan.available_capital),
                "progress_percent": _progress(plan.available_capital, required),
            }
        )
    return points


def _choice(contribution: Decimal) -> dict:
    preview_input = OnboardingPreviewInput.model_validate(
        {
            "confirmed": True,
            "contribution_mode": "direct",
            "monthly_income": _money(INPUTS.monthly_income),
            "initial_capital": _money(INPUTS.initial_capital),
            "monthly_contribution": _money(contribution),
            "payout_start": INPUTS.payout_start.isoformat(),
            "payout_months": INPUTS.payout_months,
        }
    )
    preview = build_preview(preview_input, INPUTS.as_of)
    bond = calculate_scenario(
        replace(INPUTS, monthly_contribution=contribution), SNAPSHOT, limits=LIMITS
    )
    required = Decimal(preview.required_capital)
    return {
        "key": _money(contribution),
        "contribution": _money(contribution),
        "preview": {
            "projected_capital": preview.projected_capital,
            "projected_monthly_income": preview.projected_monthly_income,
            "required_capital": preview.required_capital,
            "required_monthly_contribution": preview.required_monthly_contribution,
            "capital_shortfall": preview.capital_shortfall,
            "monthly_income_shortfall": preview.monthly_income_shortfall,
            "capital_progress_percent": preview.capital_progress_percent,
            "milestones": _milestones(contribution, required),
        },
        "bond": {
            "projected_capital": _money(bond.accumulation.available_capital),
            "required_capital": _money(bond.required_capital),
            "required_monthly_contribution": _money(
                bond.accumulation.required_monthly_contribution
            ),
            "capital_shortfall": _money(bond.accumulation.shortfall),
        },
    }


def _calendar_payload(calendar: CalendarResult, terminal_capital: Decimal) -> dict:
    years = []
    for year, rows in groupby(calendar.months, key=lambda row: row.cash_flow.month.year):
        months = []
        covered = 0
        for row in rows:
            net_coupon = row.cash_flow.net_coupon
            covered += int(row.shortfall == ZERO)
            months.append(
                {
                    "month": row.cash_flow.month.isoformat(),
                    "net_coupon": _money(net_coupon),
                    "reserve_used": _money(max(ZERO, row.payout - net_coupon)),
                    "ending_reserve": _money(row.ending_reserve),
                    "payout": _money(row.payout),
                    "shortfall": _money(row.shortfall),
                    "principal": _money(row.cash_flow.principal),
                }
            )
        years.append({"year": year, "covered_months": covered, "months": months})
    return {
        "covered_months": calendar.covered_months,
        "first_deficit_month": (
            calendar.first_deficit_month.isoformat() if calendar.first_deficit_month else None
        ),
        "max_monthly_shortfall": _money(calendar.max_shortfall),
        "terminal_capital": _money(terminal_capital),
        "years": years,
    }


def build_demo_data() -> dict:
    result = calculate_scenario(INPUTS, SNAPSHOT, limits=LIMITS, skip_coupon=SKIPPED_COUPON)
    stress = result.stress_calendar
    if stress is None:
        raise RuntimeError("The long-horizon illustration must have a stress calendar")
    # The skipped coupon changes the reserve, while the principal schedule stays fixed.
    stress_terminal = (
        result.terminal_capital
        - result.calendar.months[-1].ending_reserve
        + stress.months[-1].ending_reserve
    )
    return {
        "as_of": INPUTS.as_of.isoformat(),
        "payout_start": INPUTS.payout_start.isoformat(),
        "payout_end": PAYOUT_END.replace(day=1).isoformat(),
        "accumulation_months": ACCUMULATION_MONTHS,
        "payout_months": INPUTS.payout_months,
        "target": _money(result.target),
        "initial_capital": _money(INPUTS.initial_capital),
        "choices": [_choice(contribution) for contribution in CONTRIBUTIONS],
        "bond": {
            "basket_cost": _money(result.basket_cost),
            "opening_reserve": _money(result.opening_reserve),
            "base": _calendar_payload(result.calendar, result.terminal_capital),
            "stress": _calendar_payload(stress, stress_terminal),
        },
    }


class Command(BaseCommand):
    help = "Export verified, static long-horizon demonstration data for the local prototype."

    def add_arguments(self, parser):
        parser.add_argument("output", type=Path)

    def handle(self, *args, **options):
        output = options["output"]
        payload = json.dumps(build_demo_data(), ensure_ascii=False, indent=2)
        output.write_text(f"window.PENSION_DEMO = {payload};\n", encoding="utf-8")
