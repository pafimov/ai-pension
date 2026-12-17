from dataclasses import replace
from decimal import Decimal

from django.core.management.base import BaseCommand, CommandError

from pension.domain.scenario import BasketLimitViolation, calculate_scenario
from pension.examples import (
    INPUTS,
    LIMITS,
    MISSING_PAYMENT_SNAPSHOT,
    MISSING_PRICE_SNAPSHOT,
    SNAPSHOT,
)


class Command(BaseCommand):
    help = "Показать расчёт накопления на фиксированном тестовом снимке"

    def add_arguments(self, parser):
        parser.add_argument(
            "--case",
            choices=(
                "base",
                "immediate",
                "missing-price",
                "missing-payment",
                "concentration-limit",
                "terminal-limit",
            ),
            default="base",
            help="Приёмочный пример",
        )

    def handle(self, *args, **options):
        case = options["case"]
        inputs = INPUTS
        limits = LIMITS
        snapshot = {
            "missing-price": MISSING_PRICE_SNAPSHOT,
            "missing-payment": MISSING_PAYMENT_SNAPSHOT,
        }.get(case, SNAPSHOT)
        if case == "immediate":
            inputs = replace(inputs, as_of=inputs.payout_start, initial_capital=Decimal("90000"))
        if case == "concentration-limit":
            limits = replace(limits, max_issue_share=Decimal("0.99"))
        if case == "terminal-limit":
            limits = replace(limits, minimum_terminal_capital=Decimal("110000.01"))

        try:
            result = calculate_scenario(inputs, snapshot, limits=limits)
        except BasketLimitViolation as error:
            if error.code == "minimum_terminal_capital":
                message = (
                    f"Капитал к концу выплат {error.actual:.2f} ₽ ниже минимума "
                    f"{error.limit:.2f} ₽."
                )
            else:
                message = (
                    f"Доля выпуска {error.issue} {error.actual:.2%} превышает "
                    f"лимит {error.limit:.2%}."
                )
            raise CommandError(message) from error
        except ValueError as error:
            raise CommandError(str(error)) from error

        plan = result.accumulation
        self.stdout.write(f"Тестовый снимок {result.snapshot.version}.")
        self.stdout.write(f"Требуемый капитал {result.required_capital:.2f} ₽.")
        self.stdout.write(f"Доступный капитал к началу выплат {plan.available_capital:.2f} ₽.")
        if plan.required_monthly_contribution is None:
            self.stdout.write(f"Нужно добавить сейчас {plan.shortfall:.2f} ₽.")
        else:
            self.stdout.write(f"Доступный взнос в месяц {inputs.monthly_contribution:.2f} ₽.")
            minimum = plan.required_monthly_contribution
            self.stdout.write(f"Требуемый взнос в месяц {minimum:.2f} ₽.")
            self.stdout.write(f"Нехватка к началу выплат {plan.shortfall:.2f} ₽.")
