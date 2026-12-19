from datetime import date
from decimal import Decimal
from uuid import UUID

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils.timezone import now as current_time

from pension.models import Goal, GoalRevision
from pension.onboarding import ESTIMATE_VERSION, build_preview
from pension.schemas import (
    GoalSaveConflict,
    GoalSaveInput,
    GoalState,
    LegacyGoalInput,
    LegacyPlanInput,
    OnboardingPreview,
    PlanInput,
    SavedPlan,
)


def _revision_inputs(revision: GoalRevision) -> dict:
    return {
        "monthly_income": f"{revision.monthly_income:.2f}",
        "payout_start": revision.payout_start.isoformat(),
        "payout_months": revision.payout_months,
        "initial_capital": f"{revision.initial_capital:.2f}",
        "monthly_contribution": f"{revision.monthly_contribution:.2f}",
        "money_basis": revision.money_basis,
    }


def _saved_plan(
    revision: GoalRevision, estimate: OnboardingPreview, current_month: date
) -> SavedPlan:
    status = "covered"
    next_step = "follow_plan"
    next_contribution_month = None
    if estimate.as_of != current_month or estimate.estimate_version != ESTIMATE_VERSION:
        status = "update_needed"
        next_step = "review_inputs"
    else:
        if estimate.months_to_payout > 0 and revision.monthly_contribution > 0:
            next_contribution_month = estimate.as_of
        if Decimal(estimate.capital_shortfall) > 0:
            status = "shortfall"
            next_step = (
                "check_required_contribution"
                if estimate.required_monthly_contribution is not None
                else "review_inputs"
            )

    return SavedPlan(
        id=revision.goal_id,
        inputs=PlanInput(**_revision_inputs(revision)),
        estimate=estimate,
        saved_at=revision.confirmed_at,
        status=status,
        next_step=next_step,
        next_contribution_month=next_contribution_month,
    )


def read_goal(owner) -> GoalState:
    goal = Goal.objects.filter(owner=owner).first()
    if goal is None:
        return GoalState(plan=None, legacy_inputs=[])

    active_revision = goal.revisions.filter(id=goal.active_revision_id).first()
    if active_revision is not None:
        estimate = OnboardingPreview.model_validate(active_revision.estimate)
        return GoalState(
            plan=_saved_plan(active_revision, estimate, current_time().date().replace(day=1)),
            legacy_inputs=[],
        )

    return GoalState(
        plan=None,
        legacy_inputs=[
            LegacyGoalInput(
                id=revision.id,
                created_at=revision.created_at,
                confirmed_at=revision.confirmed_at,
                inputs=LegacyPlanInput(
                    **_revision_inputs(revision), risk_notes=revision.risk_notes
                ),
            )
            for revision in goal.revisions.filter(estimate__isnull=True)
        ],
    )


@transaction.atomic
def save_goal(owner, payload: GoalSaveInput, key: UUID) -> SavedPlan | GoalSaveConflict:
    # Lock the owner before the first save can create a goal, as well as on every update.
    get_user_model().objects.select_for_update().only("pk").get(pk=owner.pk)
    now = current_time()
    as_of = now.date().replace(day=1)
    fields = payload.model_dump(exclude={"as_of", "estimate_version", "inflation_scenario"})

    previous = GoalRevision.objects.filter(goal__owner=owner, idempotency_key=key).first()
    if previous is not None:
        estimate = OnboardingPreview.model_validate(previous.estimate)
        if (
            estimate.as_of != payload.as_of
            or estimate.estimate_version != payload.estimate_version
            or estimate.inflation_scenario != payload.inflation_scenario
            or any(getattr(previous, name) != value for name, value in fields.items())
        ):
            return GoalSaveConflict(
                code="idempotency_conflict",
                message="Для изменённых параметров нужен новый запрос сохранения.",
            )
        return _saved_plan(previous, estimate, as_of)

    if payload.as_of != as_of or payload.estimate_version != ESTIMATE_VERSION:
        return GoalSaveConflict(
            code="stale_estimate",
            message="Расчёт устарел. Пересчитайте план перед сохранением.",
        )

    estimate = build_preview(payload, as_of)
    goal, _ = Goal.objects.get_or_create(owner=owner)
    revision = goal.revisions.create(
        **fields,
        confirmed_at=now,
        idempotency_key=key,
        estimate=estimate.model_dump(mode="json"),
    )
    goal.active_revision = revision
    goal.save(update_fields=["active_revision"])
    return _saved_plan(revision, estimate, as_of)
