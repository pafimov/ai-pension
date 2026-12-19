import re
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal, Self
from uuid import UUID

from ninja import Schema
from pydantic import BeforeValidator, ConfigDict, Field, field_validator, model_validator

MONEY_PATTERN = r"^0*[0-9]{1,14}(?:\.[0-9]{1,2})?$"
POSITIVE_MONEY_PATTERN = r"^0*(?:[1-9][0-9]{0,13}(?:\.[0-9]{1,2})?|0\.(?:[1-9][0-9]?|0[1-9]))$"
MONTH_PATTERN = r"^[0-9]{4}-(?:0[1-9]|1[0-2])-01$"
MoneyText = Annotated[str, Field(pattern=r"^[0-9]+(?:\.[0-9]{1,2})?$")]
MoneyInputText = Annotated[str, Field(pattern=MONEY_PATTERN)]
PositiveMoneyText = Annotated[str, Field(pattern=POSITIVE_MONEY_PATTERN)]


def money_is_string(value: object) -> str:
    if not isinstance(value, str) or re.fullmatch(MONEY_PATTERN, value) is None:
        raise ValueError("Передавайте сумму десятичной строкой с точностью до копейки")
    return value


Money = Annotated[
    Decimal,
    Field(ge=0, max_digits=16, decimal_places=2),
    BeforeValidator(money_is_string, json_schema_input_type=MoneyInputText),
]
PositiveMoney = Annotated[
    Decimal,
    Field(gt=0, max_digits=16, decimal_places=2),
    BeforeValidator(money_is_string, json_schema_input_type=PositiveMoneyText),
]
PayoutMonths = Annotated[int, Field(strict=True, ge=1, le=1200)]
InflationScenario = Literal["cbr-2026-12-18"]
EstimateVersion = Literal["baseline-v1", "fixed-nominal-v1"]


def parse_first_day(value: object) -> str:
    if not isinstance(value, str) or not re.fullmatch(MONTH_PATTERN, value):
        raise ValueError("Укажите первый день месяца в формате ГГГГ-ММ-01")
    return value


MonthStart = Annotated[
    date, BeforeValidator(parse_first_day), Field(json_schema_extra={"pattern": MONTH_PATTERN})
]


class CalculationInput(Schema):
    model_config = ConfigDict(extra="forbid")
    monthly_income: PositiveMoney
    payout_start: MonthStart
    payout_months: PayoutMonths
    initial_capital: Money
    monthly_contribution: Money
    inflation_scenario: InflationScenario | None = None


class _PlanAmounts(Schema):
    monthly_income: MoneyText
    payout_start: date
    payout_months: PayoutMonths
    initial_capital: MoneyText
    monthly_contribution: MoneyText


class PlanInput(_PlanAmounts):
    money_basis: Literal["today"]


class GoalSaveInput(CalculationInput):
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "monthly_income": "30000.00",
                "payout_start": "2052-01-01",
                "payout_months": 240,
                "initial_capital": "500000.00",
                "monthly_contribution": "15000.00",
                "money_basis": "today",
                "as_of": "2027-01-01",
                "estimate_version": "fixed-nominal-v1",
                "inflation_scenario": "cbr-2026-12-18",
            }
        }
    )
    money_basis: Literal["today"]
    as_of: Annotated[MonthStart, Field(description="Месяц с экрана расчёта")]
    estimate_version: Annotated[str, Field(min_length=1, max_length=40)]


class LegacyPlanInput(_PlanAmounts):
    money_basis: Literal["today", "future"]
    risk_notes: str


class OnboardingBudgetInput(Schema):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {"take_home_income": "100000.00", "monthly_expenses": "85000.00"},
        },
    )
    take_home_income: Money
    monthly_expenses: Money

    @property
    def monthly_budget(self) -> Decimal:
        return max(Decimal("0"), self.take_home_income - self.monthly_expenses)


class OnboardingPreviewInput(CalculationInput):
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "monthly_income": "30000.00",
                "payout_start": "2052-01-01",
                "payout_months": 240,
                "initial_capital": "500000.00",
                "monthly_contribution": "15000.00",
                "confirmed": True,
                "contribution_mode": "direct",
                "inflation_scenario": "cbr-2026-12-18",
            }
        }
    )
    confirmed: Literal[True]
    contribution_mode: Literal["direct"] | None = None
    take_home_income: Money | None = None
    monthly_expenses: Money | None = None

    @property
    def monthly_budget(self) -> Decimal | None:
        if self.take_home_income is None or self.monthly_expenses is None:
            return None
        return max(Decimal("0"), self.take_home_income - self.monthly_expenses)

    @field_validator("confirmed", mode="before")
    @classmethod
    def explicit_boolean(cls, value: object) -> Literal[True]:
        if type(value) is not bool or value is not True:
            raise ValueError("Нужно явное подтверждение true")
        return value

    @model_validator(mode="after")
    def fit_monthly_budget(self) -> Self:
        if self.contribution_mode == "direct":
            if self.model_fields_set & {"take_home_income", "monthly_expenses"}:
                raise ValueError("Для прямого взноса не нужны поля дохода и расходов")
            return self
        budget = self.monthly_budget
        if budget is None:
            raise ValueError("Укажите доход и расходы или выберите прямой взнос")
        if self.monthly_contribution > budget:
            raise ValueError("Взнос превышает сумму, которая остаётся после расходов")
        return self


class OnboardingBudget(Schema):
    monthly_budget: str


class MoneyPathPoint(Schema):
    months_elapsed: Annotated[int, Field(ge=0, le=2400)]
    at: date
    capital: str
    paid: str
    contributed: str
    capital_height_bps: Annotated[int, Field(ge=0, le=10000)]


class MoneyPath(Schema):
    total_contributions: str
    total_payouts: str
    remaining_capital: str
    points: Annotated[list[MoneyPathPoint], Field(min_length=2, max_length=10)]


class OnboardingPreview(Schema):
    monthly_budget: str | None
    as_of: Annotated[date, Field(description="Первый день месяца оценки")]
    estimate_version: EstimateVersion
    months_to_payout: int
    projected_capital: str
    projected_monthly_income: str
    required_capital: str
    required_monthly_contribution: str | None
    capital_shortfall: str
    monthly_income_shortfall: str
    capital_progress_percent: int
    money_path: MoneyPath
    annual_inflation_percent: str | None = None
    inflation_scenario: InflationScenario | None = None


class SavedPlan(Schema):
    id: UUID
    inputs: PlanInput
    estimate: OnboardingPreview
    saved_at: datetime
    status: Literal["covered", "shortfall", "update_needed"]
    next_step: Literal["check_required_contribution", "follow_plan", "review_inputs"]
    next_contribution_month: date | None


class LegacyGoalInput(Schema):
    id: UUID
    created_at: datetime
    confirmed_at: datetime | None
    inputs: LegacyPlanInput


class GoalState(Schema):
    plan: SavedPlan | None
    legacy_inputs: list[LegacyGoalInput]


class Error(Schema):
    message: str


class GoalSaveConflict(Error):
    code: Literal["stale_estimate", "idempotency_conflict"]


class ValidationIssue(Schema):
    loc: list[str | int]
    msg: str
    type: str


class RequestValidationError(Schema):
    detail: list[ValidationIssue]
