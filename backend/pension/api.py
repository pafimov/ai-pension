from uuid import UUID

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from ninja import NinjaAPI, Query, Status
from ninja.decorators import decorate_view
from ninja.errors import ValidationError
from ninja.security import django_auth

from pension.models import Goal
from pension.onboarding import PreviewStartOutOfRange, build_preview
from pension.schemas import (
    Confirmation,
    Error,
    GoalInput,
    GoalOutput,
    GoalPage,
    OnboardingBudget,
    OnboardingBudgetInput,
    OnboardingPreview,
    OnboardingPreviewInput,
    RequestValidationError,
)

api = NinjaAPI(
    title="Personal Pension API", version="0.1.0", auth=django_auth, docs_url=None, openapi_url=None
)


@api.get("goals", response=GoalPage, operation_id="listGoals")
def list_goals(request, offset: int = Query(0, ge=0, le=100_000)):
    rows = list(Goal.objects.filter(owner=request.user)[offset : offset + 51])
    return {"items": rows[:50], "has_more": len(rows) > 50}


@api.post("goals", response={201: GoalOutput}, operation_id="createGoal")
def create_goal(request, payload: GoalInput):
    goal = Goal.objects.create(owner=request.user, **payload.model_dump())
    return Status(201, goal)


@api.post(
    "goals/{goal_id}/confirm",
    response={200: GoalOutput, 409: Error},
    operation_id="confirmGoal",
)
@transaction.atomic
def confirm_goal(request, goal_id: UUID, payload: Confirmation):
    goal = get_object_or_404(Goal.objects.select_for_update(), id=goal_id, owner=request.user)
    if goal.payout_start < timezone.now().date().replace(day=1):
        return Status(409, {"message": "Дата цели устарела. Создайте новый черновик."})
    if goal.confirmed_at is None:
        goal.confirmed_at = timezone.now()
        goal.save(update_fields=["confirmed_at"])
    return goal


@api.post(
    "onboarding/budget",
    auth=None,
    response={200: OnboardingBudget, 403: Error, 422: RequestValidationError},
    operation_id="onboardingBudget",
)
@decorate_view(csrf_protect)
def onboarding_budget(request, payload: OnboardingBudgetInput):
    return {"monthly_budget": f"{payload.monthly_budget:.2f}"}


@api.post(
    "onboarding/preview",
    auth=None,
    response={200: OnboardingPreview, 403: Error, 422: RequestValidationError},
    operation_id="onboardingPreview",
)
@decorate_view(csrf_protect)
def onboarding_preview(request, payload: OnboardingPreviewInput):
    as_of = timezone.now().date().replace(day=1)
    try:
        return build_preview(payload, as_of)
    except PreviewStartOutOfRange:
        raise ValidationError(
            [
                {
                    "loc": ["body", "payload", "payout_start"],
                    "msg": "Выберите текущий месяц или месяц в пределах ближайших 100 лет.",
                    "type": "value_error",
                }
            ]
        ) from None
