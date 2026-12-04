from dataclasses import dataclass
from datetime import date
from decimal import Context, Decimal, Inexact, localcontext

from pension.domain.capital import ZERO, validate_cent_amount

_EXACT_CONTEXT = Context(prec=50)
_EXACT_CONTEXT.traps[Inexact] = True


@dataclass(frozen=True)
class MonthCashFlow:
    month: date
    gross_coupon: Decimal
    coupon_tax: Decimal
    coupon_cost: Decimal
    principal: Decimal

    def __post_init__(self) -> None:
        if type(self.month) is not date or self.month.day != 1:
            raise ValueError("Month must be the first day of a month")
        validate_cent_amount("Gross coupon", self.gross_coupon)
        validate_cent_amount("Coupon tax", self.coupon_tax)
        validate_cent_amount("Coupon cost", self.coupon_cost)
        validate_cent_amount("Principal", self.principal)
        if self.net_coupon < ZERO:
            raise ValueError("Coupon tax and cost must fit within the gross coupon")

    @property
    def net_coupon(self) -> Decimal:
        with localcontext(_EXACT_CONTEXT):
            return self.gross_coupon - self.coupon_tax - self.coupon_cost


@dataclass(frozen=True)
class CalendarMonth:
    cash_flow: MonthCashFlow
    payout: Decimal
    ending_reserve: Decimal
    shortfall: Decimal


@dataclass(frozen=True)
class CalendarResult:
    months: tuple[CalendarMonth, ...]
    covered_months: int
    first_deficit_month: date | None
    max_shortfall: Decimal


def build_calendar(
    *, target: Decimal, opening_reserve: Decimal, months: tuple[MonthCashFlow, ...]
) -> CalendarResult:
    """Apply each month's net coupons and reserve to the target, keeping principal separate."""
    validate_cent_amount("Target", target)
    validate_cent_amount("Opening reserve", opening_reserve)
    if target == ZERO or not months:
        raise ValueError("A positive target and a nonempty horizon are required")

    reserve = opening_reserve
    rows = []
    covered_months = 0
    first_deficit_month = None
    max_shortfall = ZERO
    first_month = months[0].month
    first_index = first_month.year * 12 + first_month.month
    with localcontext(_EXACT_CONTEXT):
        for index, cash_flow in enumerate(months, start=first_index):
            month = cash_flow.month
            if month.year * 12 + month.month != index:
                raise ValueError("Calendar months must be consecutive and in ascending order")
            available = cash_flow.net_coupon + reserve
            payout = min(target, available)
            reserve = available - payout
            shortfall = target - payout
            rows.append(CalendarMonth(cash_flow, payout, reserve, shortfall))
            if shortfall == ZERO:
                covered_months += 1
            else:
                if first_deficit_month is None:
                    first_deficit_month = month
                max_shortfall = max(max_shortfall, shortfall)

    return CalendarResult(tuple(rows), covered_months, first_deficit_month, max_shortfall)
