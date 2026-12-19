from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Context, Decimal, DecimalException, localcontext
from typing import Literal

from pension.domain.calendar import CalendarResult, build_calendar
from pension.domain.capital import (
    CENT,
    ONE,
    ZERO,
    CapitalResult,
    capital_plan,
    required_reserve,
    validate_cent_amount,
)
from pension.domain.snapshot import Basket, Event, Snapshot, evaluate_basket

SCENARIO_VERSION = "fixed-basket-v2"


@dataclass(frozen=True)
class ScenarioInput:
    as_of: date
    monthly_income: Decimal
    money_basis: Literal["today", "future"]
    payout_start: date
    payout_months: int
    initial_capital: Decimal
    monthly_contribution: Decimal
    annual_inflation: Decimal
    monthly_accumulation_rate: Decimal


@dataclass(frozen=True)
class TerminalPositionValue:
    issue: str
    amount: Decimal


@dataclass(frozen=True)
class ScenarioLimits:
    version: str
    max_issue_share: Decimal
    minimum_terminal_capital: Decimal
    terminal_values: tuple[TerminalPositionValue, ...]
    monthly_reinvestment_rate: Decimal


class BasketLimitViolation(ValueError):
    def __init__(
        self,
        code: Literal["issue_concentration", "minimum_terminal_capital"],
        *,
        actual: Decimal,
        limit: Decimal,
        issue: str | None = None,
    ) -> None:
        self.code = code
        self.actual = actual
        self.limit = limit
        self.issue = issue
        detail = f"{issue}: issue share exceeds limit" if issue else "Terminal capital below limit"
        super().__init__(detail)


@dataclass(frozen=True)
class ScenarioResult:
    version: str
    inputs: ScenarioInput
    snapshot: Snapshot
    limits: ScenarioLimits
    target: Decimal
    basket_cost: Decimal
    opening_reserve: Decimal
    required_capital: Decimal
    terminal_capital: Decimal
    accumulation: CapitalResult
    calendar: CalendarResult
    skipped_coupon: Event | None
    stress_calendar: CalendarResult | None


def _validate_limits(basket: Basket, limits: ScenarioLimits) -> None:
    if not limits.version.strip():
        raise ValueError("A limits version is required")
    if not limits.max_issue_share.is_finite() or not ZERO < limits.max_issue_share <= ONE:
        raise ValueError("Maximum issue share must be greater than zero and at most one")
    validate_cent_amount("Minimum terminal capital", limits.minimum_terminal_capital)
    if not limits.monthly_reinvestment_rate.is_finite() or limits.monthly_reinvestment_rate <= -ONE:
        raise ValueError("Monthly reinvestment rate must be finite and greater than -1")

    terminal_issues = {value.issue for value in limits.terminal_values}
    if len(terminal_issues) != len(limits.terminal_values) or terminal_issues != {
        issue for issue, _ in basket.position_costs
    }:
        raise ValueError("Exactly one terminal value per purchased issue is required")
    for value in limits.terminal_values:
        validate_cent_amount(f"{value.issue}: terminal value", value.amount)

    with localcontext() as context:
        # Rounding the bound upward could admit a position just above the limit.
        digits = len(basket.cost.as_tuple().digits) + len(limits.max_issue_share.as_tuple().digits)
        context.prec = max(context.prec, digits)
        max_position_cost = basket.cost * limits.max_issue_share
    for issue, amount in basket.position_costs:
        if amount > max_position_cost:
            raise BasketLimitViolation(
                "issue_concentration",
                actual=amount / basket.cost,
                limit=limits.max_issue_share,
                issue=issue,
            )


def _terminal_capital(calendar: CalendarResult, limits: ScenarioLimits) -> Decimal:
    """Value residual positions, retained principal and reserve at the final month end."""
    try:
        factor = ONE + limits.monthly_reinvestment_rate
        principal = ZERO
        for month in calendar.months:
            principal = principal * factor + month.cash_flow.principal
        residual = sum((value.amount for value in limits.terminal_values), ZERO)
        reserve = calendar.months[-1].ending_reserve
        return (principal + residual + reserve).quantize(CENT, rounding=ROUND_HALF_UP)
    except DecimalException as error:
        raise ValueError("Terminal capital exceeds the supported Decimal range") from error


def calculate_scenario(
    inputs: ScenarioInput,
    snapshot: Snapshot,
    *,
    limits: ScenarioLimits,
    skip_coupon: Event | None = None,
) -> ScenarioResult:
    """Evaluate an explicitly specified basket on a common start-date price basis."""
    if snapshot.valuation_date != inputs.payout_start:
        raise ValueError("Basket prices must be on the payout start date")
    if inputs.as_of.day != 1:
        raise ValueError("The evaluation date must be the first day of a month")
    months = (inputs.payout_start.year - inputs.as_of.year) * 12
    months += inputs.payout_start.month - inputs.as_of.month
    if not 0 <= months <= 1200:
        raise ValueError("Accumulation horizon must be within 0–1200 months")
    validate_cent_amount("Monthly income", inputs.monthly_income)
    validate_cent_amount("Initial capital", inputs.initial_capital)
    validate_cent_amount("Monthly contribution", inputs.monthly_contribution)
    if inputs.monthly_income == ZERO or inputs.money_basis not in ("today", "future"):
        raise ValueError("A positive monthly income and a supported money basis are required")
    if not inputs.annual_inflation.is_finite() or inputs.annual_inflation <= -ONE:
        raise ValueError("Annual inflation must be finite and greater than -1")

    basket = evaluate_basket(snapshot, payout_months=inputs.payout_months)
    with localcontext(Context(prec=50)):
        _validate_limits(basket, limits)
        try:
            target = inputs.monthly_income
            if inputs.money_basis == "today":
                target *= (ONE + inputs.annual_inflation) ** (Decimal(months) / 12)
            target = target.quantize(CENT, rounding=ROUND_HALF_UP)
        except DecimalException as error:
            raise ValueError("Payout target exceeds the supported Decimal range") from error
        reserve = required_reserve(target, tuple(flow.net_coupon for flow in basket.months))
        required = basket.cost + reserve
        calendar = build_calendar(target=target, opening_reserve=reserve, months=basket.months)
        terminal_capital = _terminal_capital(calendar, limits)
        if terminal_capital < limits.minimum_terminal_capital:
            raise BasketLimitViolation(
                "minimum_terminal_capital",
                actual=terminal_capital,
                limit=limits.minimum_terminal_capital,
            )
        accumulation = capital_plan(
            required=required,
            initial=inputs.initial_capital,
            contribution=inputs.monthly_contribution,
            months=months,
            monthly_rate=inputs.monthly_accumulation_rate,
        )
    stress_calendar = None
    if skip_coupon is not None:
        stress = evaluate_basket(
            snapshot, payout_months=inputs.payout_months, skip_coupon=skip_coupon
        )
        stress_calendar = build_calendar(
            target=target, opening_reserve=reserve, months=stress.months
        )
    return ScenarioResult(
        version=SCENARIO_VERSION,
        inputs=inputs,
        snapshot=snapshot,
        limits=limits,
        target=target,
        basket_cost=basket.cost,
        opening_reserve=reserve,
        required_capital=required,
        terminal_capital=terminal_capital,
        accumulation=accumulation,
        calendar=calendar,
        skipped_coupon=skip_coupon,
        stress_calendar=stress_calendar,
    )
