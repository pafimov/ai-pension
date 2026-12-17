"""Synthetic fixed basket used by the calculation demo and acceptance tests."""

from dataclasses import replace
from datetime import date
from decimal import Decimal

from pension.domain.scenario import ScenarioInput, ScenarioLimits, TerminalPositionValue
from pension.domain.snapshot import Event, Payment, Position, Snapshot

START = date(2027, 1, 1)
COUPON = Event("DEMO-01", "coupon-02", date(2027, 2, 10), "coupon")
PRINCIPAL = Event("DEMO-01", "principal-02", date(2027, 2, 10), "principal")
POSITION = Position(
    "DEMO-01", Decimal("1070"), Decimal("25"), lot_size=5, lots=20, purchase_fee=Decimal("500")
)

PRINCIPAL_PAYMENT = Payment(PRINCIPAL, Decimal("100000"))
SNAPSHOT = Snapshot(
    version="fixture-v1",
    tax_version="explicit-fixture-amounts-v1",
    currency="RUB",
    valuation_date=START,
    positions=(POSITION,),
    expected_events=(COUPON, PRINCIPAL),
    payments=(
        Payment(COUPON, Decimal("20500"), Decimal("400"), Decimal("100")),
        PRINCIPAL_PAYMENT,
    ),
)

INPUTS = ScenarioInput(
    as_of=date(2026, 1, 1),
    monthly_income=Decimal("10000"),
    money_basis="future",
    payout_start=START,
    payout_months=2,
    initial_capital=Decimal("0"),
    monthly_contribution=Decimal("8000"),
    annual_inflation=Decimal("0.10"),
    monthly_accumulation_rate=Decimal("0"),
)

LIMITS = ScenarioLimits(
    version="demo-limits-v1",
    max_issue_share=Decimal("1"),
    minimum_terminal_capital=Decimal("0"),
    terminal_values=(TerminalPositionValue(POSITION.issue, Decimal("0")),),
    monthly_reinvestment_rate=Decimal("0"),
)

MISSING_PAYMENT_SNAPSHOT = replace(SNAPSHOT, payments=(PRINCIPAL_PAYMENT,))
MISSING_PRICE_SNAPSHOT = replace(SNAPSHOT, positions=(replace(POSITION, clean_price=None),))
