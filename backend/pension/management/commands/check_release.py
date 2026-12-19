from decimal import DecimalException

from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError
from pydantic import TypeAdapter, ValidationError

from pension.goals import read_goal
from pension.health import schema_ready
from pension.models import Goal
from pension.schemas import MoneyText, OnboardingPreview

AMOUNTS = TypeAdapter(list[MoneyText | None])


def validate_saved_amounts(estimate: OnboardingPreview) -> None:
    path = estimate.money_path
    amounts = [
        estimate.monthly_budget,
        estimate.projected_capital,
        estimate.projected_monthly_income,
        estimate.required_capital,
        estimate.required_monthly_contribution,
        estimate.capital_shortfall,
        estimate.monthly_income_shortfall,
        estimate.annual_inflation_percent,
        path.total_contributions,
        path.total_payouts,
        path.remaining_capital,
    ]
    for point in path.points:
        amounts.extend((point.capital, point.paid, point.contributed))
    AMOUNTS.validate_python(amounts)


class Command(BaseCommand):
    help = "Check the migrated schema and read saved plans without logging personal data"

    def add_arguments(self, parser):
        parser.add_argument("--plan-owner", help="Require a plan for this test account")
        parser.add_argument("--require-plan", action="store_true", help="Reject an empty restore")

    def handle(self, *args, **options):
        if not schema_ready():
            raise CommandError("Database schema is not ready")
        found = False
        try:
            for goal in Goal.objects.select_related("owner").iterator():
                saved = goal.revisions.exclude(estimate__isnull=True, idempotency_key=None)
                for estimate, key in saved.values_list("estimate", "idempotency_key").iterator():
                    if estimate is None or key is None:
                        raise CommandError("Incomplete saved revision")
                    if goal.active_revision_id is None:
                        raise CommandError("Missing active revision")
                    validate_saved_amounts(OnboardingPreview.model_validate(estimate))
                if goal.active_revision_id is None:
                    continue
                plan = read_goal(goal.owner).plan
                if plan is None or plan.id != goal.id:
                    raise CommandError("Invalid active revision")
                if not options["plan_owner"] or goal.owner.username == options["plan_owner"]:
                    found = True
        except (DatabaseError, DecimalException, ValidationError):
            raise CommandError("Cannot read saved plan") from None
        if (options["require_plan"] or options["plan_owner"]) and not found:
            raise CommandError("Expected a saved plan")
        self.stdout.write("Database schema and saved plans checked")
