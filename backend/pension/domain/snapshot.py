from dataclasses import dataclass
from datetime import date
from decimal import Context, Decimal, Inexact, localcontext
from typing import Literal

from pension.domain.calendar import MonthCashFlow
from pension.domain.capital import ZERO, validate_cent_amount

_EXACT_CONTEXT = Context(prec=50)
_EXACT_CONTEXT.traps[Inexact] = True


@dataclass(frozen=True)
class Position:
    issue: str
    clean_price: Decimal | None
    accrued_per_bond: Decimal
    lot_size: int
    lots: int
    purchase_fee: Decimal

    def _cost(self) -> Decimal:
        price = self.clean_price
        if price is None:
            raise ValueError(f"{self.issue}: missing clean_price")
        validate_cent_amount(f"{self.issue}: clean_price", price)
        if price == ZERO:
            raise ValueError(f"{self.issue}: clean_price must be positive")
        validate_cent_amount(f"{self.issue}: accrued_per_bond", self.accrued_per_bond)
        validate_cent_amount(f"{self.issue}: purchase_fee", self.purchase_fee)
        for field in ("lot_size", "lots"):
            value = getattr(self, field)
            if type(value) is not int or value < 1:
                raise ValueError(f"{self.issue}: {field} must be a positive integer")
        return (price + self.accrued_per_bond) * self.lot_size * self.lots + self.purchase_fee


@dataclass(frozen=True)
class Event:
    issue: str
    code: str
    payment_date: date
    kind: Literal["coupon", "principal"]


@dataclass(frozen=True)
class Payment:
    event: Event
    amount: Decimal
    tax: Decimal = ZERO
    cost: Decimal = ZERO


@dataclass(frozen=True)
class Snapshot:
    version: str
    tax_version: str
    currency: Literal["RUB"]
    valuation_date: date
    positions: tuple[Position, ...]
    expected_events: tuple[Event, ...]
    payments: tuple[Payment, ...]


@dataclass(frozen=True)
class Basket:
    cost: Decimal
    months: tuple[MonthCashFlow, ...]
    position_costs: tuple[tuple[str, Decimal], ...]


def _months(start: date, count: int) -> tuple[date, ...]:
    if type(count) is not int or not 1 <= count <= 1200 or start.day != 1:
        raise ValueError("A first-of-month date and a horizon of 1–1200 months are required")
    offset = (start.year - 1) * 12 + start.month - 1
    if offset + count > 9999 * 12:
        raise ValueError("Payout horizon exceeds the supported date range")
    month_indices = range(offset, offset + count)
    return tuple(date(index // 12 + 1, index % 12 + 1, 1) for index in month_indices)


def evaluate_basket(
    snapshot: Snapshot, *, payout_months: int, skip_coupon: Event | None = None
) -> Basket:
    """Validate the fixed basket independently of a coupon-skip stress."""
    if not snapshot.version.strip() or not snapshot.tax_version.strip():
        raise ValueError("Snapshot and tax versions are required")
    if snapshot.currency != "RUB":
        raise ValueError("Snapshot currency must be RUB")
    months = _months(snapshot.valuation_date, payout_months)
    issues = {position.issue for position in snapshot.positions}
    if not issues or "" in issues or len(issues) != len(snapshot.positions):
        raise ValueError("Snapshot positions must have distinct, nonempty issue codes")

    expected: dict[tuple[str, str], Event] = {}
    calendar = {month: MonthCashFlow(month, ZERO, ZERO, ZERO, ZERO) for month in months}
    for event in snapshot.expected_events:
        key = (event.issue, event.code)
        if event.issue not in issues or not event.code or key in expected:
            raise ValueError(f"{event.issue}: invalid or duplicate control event {event.code}")
        if event.payment_date.replace(day=1) not in calendar or event.kind not in (
            "coupon",
            "principal",
        ):
            raise ValueError(f"{event.issue}: invalid control event {event.code}")
        expected[key] = event

    if skip_coupon is not None and (
        skip_coupon.kind != "coupon"
        or expected.get((skip_coupon.issue, skip_coupon.code)) != skip_coupon
    ):
        raise ValueError("The skipped event must be a coupon in the control calendar")

    with localcontext(_EXACT_CONTEXT):
        position_costs = tuple(
            (position.issue, position._cost()) for position in snapshot.positions
        )
        cost = sum((amount for _, amount in position_costs), ZERO)
        received: set[tuple[str, str]] = set()
        for payment in snapshot.payments:
            event = payment.event
            key = (event.issue, event.code)
            if key in received or expected.get(key) != event:
                raise ValueError(f"{event.issue}: unexpected or duplicate payment {event.code}")
            received.add(key)
            validate_cent_amount(f"{event.issue}: {event.code} amount", payment.amount)
            validate_cent_amount(f"{event.issue}: {event.code} tax", payment.tax)
            validate_cent_amount(f"{event.issue}: {event.code} cost", payment.cost)
            if payment.tax + payment.cost > payment.amount:
                raise ValueError(f"{event.issue}: {event.code} expenses exceed payment")
            if event.kind == "principal" and (payment.tax or payment.cost):
                raise ValueError(f"{event.issue}: {event.code} principal must be a separate amount")
            if event == skip_coupon:
                continue
            month = event.payment_date.replace(day=1)
            flow = calendar[month]
            if event.kind == "coupon":
                calendar[month] = MonthCashFlow(
                    month,
                    flow.gross_coupon + payment.amount,
                    flow.coupon_tax + payment.tax,
                    flow.coupon_cost + payment.cost,
                    flow.principal,
                )
            else:
                calendar[month] = MonthCashFlow(
                    month,
                    flow.gross_coupon,
                    flow.coupon_tax,
                    flow.coupon_cost,
                    flow.principal + payment.amount,
                )

        for key in expected:
            if key not in received:
                issue, code = key
                raise ValueError(f"{issue}: missing payment {code}")
        return Basket(cost, tuple(calendar.values()), position_costs)
