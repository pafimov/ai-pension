"""Reproducible long-horizon illustration on fictional securities."""

from datetime import date
from decimal import Decimal

from pension.domain.capital import ZERO
from pension.domain.scenario import ScenarioInput, ScenarioLimits, TerminalPositionValue
from pension.domain.snapshot import Event, Payment, Position, Snapshot

AS_OF = date(2027, 1, 1)
PAYOUT_START = date(2052, 1, 1)
PAYOUT_YEARS = 20
PAYOUT_MONTHS = PAYOUT_YEARS * 12
PAYOUT_END = date(PAYOUT_START.year + PAYOUT_YEARS - 1, 12, 20)
ISSUES = ("EDU-LONG-01", "EDU-LONG-02")

POSITIONS = tuple(
    Position(
        issue,
        clean_price=Decimal("998.33"),
        accrued_per_bond=ZERO,
        lot_size=1,
        lots=3000,
        purchase_fee=Decimal("10"),
    )
    for issue in ISSUES
)
COUPONS = tuple(
    Event(issue, f"coupon-{year}-{quarter}", date(year, quarter * 3, 20), "coupon")
    for year in range(PAYOUT_START.year, PAYOUT_START.year + PAYOUT_YEARS)
    for quarter in range(1, 5)
    for issue in ISSUES
)
PRINCIPALS = tuple(Event(issue, "principal", PAYOUT_END, "principal") for issue in ISSUES)
SKIPPED_COUPON = COUPONS[0]

SNAPSHOT = Snapshot(
    version="long-horizon-v1",
    tax_version="explicit-net-coupons-v1",
    currency="RUB",
    valuation_date=PAYOUT_START,
    positions=POSITIONS,
    expected_events=COUPONS + PRINCIPALS,
    payments=tuple(Payment(event, Decimal("45000")) for event in COUPONS)
    + tuple(Payment(event, Decimal("3000000")) for event in PRINCIPALS),
)

INPUTS = ScenarioInput(
    as_of=AS_OF,
    monthly_income=Decimal("30000"),
    money_basis="today",
    payout_start=PAYOUT_START,
    payout_months=PAYOUT_MONTHS,
    initial_capital=Decimal("500000"),
    monthly_contribution=Decimal("15000"),
    annual_inflation=ZERO,
    monthly_accumulation_rate=ZERO,
)

LIMITS = ScenarioLimits(
    version="long-horizon-demo-v1",
    max_issue_share=Decimal("0.5"),
    minimum_terminal_capital=ZERO,
    terminal_values=tuple(TerminalPositionValue(issue, ZERO) for issue in ISSUES),
    monthly_reinvestment_rate=ZERO,
)
