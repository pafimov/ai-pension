import re
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from ninja import Schema
from pydantic import BeforeValidator, ConfigDict, Field, field_validator, model_validator

MONEY_PATTERN = r"^[0-9]+(?:\.[0-9]{1,2})?$"
MoneyText = Annotated[str, Field(pattern=MONEY_PATTERN)]


def money_is_string(value):
    if not isinstance(value, str) or re.fullmatch(MONEY_PATTERN, value) is None:
        raise ValueError("Передавайте сумму десятичной строкой с точностью до копейки")
    return value


Money = Annotated[
    Decimal,
    Field(ge=0, max_digits=16, decimal_places=2),
    BeforeValidator(money_is_string, json_schema_input_type=MoneyText),
]
PositiveMoney = Annotated[
    Decimal,
    Field(gt=0, max_digits=16, decimal_places=2),
    BeforeValidator(money_is_string, json_schema_input_type=MoneyText),
]
PayoutMonths = Annotated[int, Field(strict=True, ge=1, le=1200)]
InflationScenario = Literal["cbr-2026-12-18"]


class GoalInput(Schema):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    monthly_income: PositiveMoney
    money_basis: Literal["today", "future"]
    payout_start: date
    payout_months: PayoutMonths
    initial_capital: Money
    monthly_contribution: Money
    risk_notes: Annotated[str, Field(min_length=1, max_length=1000)]

    @field_validator("payout_start")
    @classmethod
    def valid_start(cls, value: date) -> date:
        if value.day != 1:
            raise ValueError("Укажите первый день месяца")
        return value


class GoalOutput(Schema):
    id: UUID
    monthly_income: str
    money_basis: str
    payout_start: date
    payout_months: int
    initial_capital: str
    monthly_contribution: str
    risk_notes: str
    confirmed_at: datetime | None
    created_at: datetime

    @staticmethod
    def resolve_monthly_income(obj):
        return f"{obj.monthly_income:.2f}"

    @staticmethod
    def resolve_initial_capital(obj):
        return f"{obj.initial_capital:.2f}"

    @staticmethod
    def resolve_monthly_contribution(obj):
        return f"{obj.monthly_contribution:.2f}"


class GoalPage(Schema):
    items: list[GoalOutput]
    has_more: bool


class Confirmation(Schema):
    model_config = ConfigDict(extra="forbid")
    confirmed: Literal[True]

    @field_validator("confirmed", mode="before")
    @classmethod
    def explicit_boolean(cls, value):
        if type(value) is not bool or value is not True:
            raise ValueError("Нужно явное подтверждение true")
        return value


class OnboardingBudgetInput(Schema):
    model_config = ConfigDict(extra="forbid")
    take_home_income: Money
    monthly_expenses: Money

    @property
    def monthly_budget(self) -> Decimal:
        return max(Decimal("0"), self.take_home_income - self.monthly_expenses)


class OnboardingPreviewInput(Confirmation):
    monthly_income: PositiveMoney
    payout_start: date
    payout_months: PayoutMonths
    initial_capital: Money
    monthly_contribution: Money
    contribution_mode: Literal["direct"] | None = None
    take_home_income: Money | None = None
    monthly_expenses: Money | None = None
    inflation_scenario: InflationScenario | None = None

    @property
    def monthly_budget(self) -> Decimal | None:
        if self.take_home_income is None or self.monthly_expenses is None:
            return None
        return max(Decimal("0"), self.take_home_income - self.monthly_expenses)

    @field_validator("payout_start", mode="before")
    @classmethod
    def valid_start(cls, value):
        if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-01", value):
            raise ValueError("Укажите первый день месяца в формате ГГГГ-ММ-01")
        return value

    @model_validator(mode="after")
    def fit_monthly_budget(self):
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
    as_of: date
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


class Error(Schema):
    message: str


class ValidationIssue(Schema):
    loc: list[str | int]
    msg: str
    type: str


class RequestValidationError(Schema):
    detail: list[ValidationIssue]
