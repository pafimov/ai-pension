from datetime import date
from functools import wraps
from typing import Annotated
from urllib.parse import unquote
from uuid import NAMESPACE_URL, UUID, uuid5

from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from ninja import Header, NinjaAPI, Query, Status
from ninja.decorators import decorate_view
from ninja.errors import HttpError, ValidationError
from ninja.security import django_auth

from pension.api_docs import StaffSwagger, staff_only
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
    title="Personal Pension API",
    version="0.1.0",
    auth=django_auth,
    docs=StaffSwagger(
        settings={
            "validatorUrl": None,
            "supportedSubmitMethods": [],
            "syntaxHighlight": False,
        }
    ),
    docs_url="/docs",
    openapi_url="/openapi.json",
    docs_decorator=staff_only,
)

CONFIRMATION_REQUEST_ERRORS = {
    400: "Не удалось прочитать JSON запроса.",
    401: "Войдите, чтобы подтвердить цель.",
    403: "Сессия устарела. Обновите страницу и повторите действие.",
    404: "Цель не найдена.",
    422: "Проверьте UUID цели и передайте только confirmed: true.",
}

ExpectedAccount = Annotated[str | None, Header(alias="X-Expected-Account", max_length=1800)]


def verify_expected_account(request, expected_account: str | None) -> None:
    if expected_account is not None and unquote(expected_account) != request.user.get_username():
        raise HttpError(401, "Сессия изменилась. Войдите снова.")


def checked_payout_start(start: date) -> date:
    if start < timezone.now().date().replace(day=1):
        raise ValidationError(
            [
                {
                    "loc": ["body", "payload", "payout_start"],
                    "msg": "Выберите текущий или будущий месяц.",
                    "type": "value_error",
                }
            ]
        )
    return start


def format_confirmation_errors(view):
    @wraps(view)
    def wrapped(request, **kwargs):
        try:
            response = view(request, **kwargs)
        except RequestDataTooBig:
            return api.create_response(
                request, {"message": CONFIRMATION_REQUEST_ERRORS[400]}, status=400
            )

        message = CONFIRMATION_REQUEST_ERRORS.get(response.status_code)
        if message is not None:
            response.content = Error(message=message).model_dump_json()
            response.headers.pop("Content-Length", None)
        return response

    return wrapped


@api.get("goals", response=GoalPage, operation_id="listGoals")
def list_goals(
    request, offset: int = Query(0, ge=0, le=100_000), expected_account: ExpectedAccount = None
):
    verify_expected_account(request, expected_account)
    rows = list(Goal.objects.filter(owner=request.user)[offset : offset + 51])
    return {"items": rows[:50], "has_more": len(rows) > 50}


@api.post(
    "goals",
    response={201: GoalOutput, 409: Error, 422: RequestValidationError},
    operation_id="createGoal",
)
def create_goal(
    request,
    payload: GoalInput,
    idempotency_key: Annotated[UUID | None, Header(alias="Idempotency-Key")] = None,
    expected_account: ExpectedAccount = None,
):
    verify_expected_account(request, expected_account)
    fields = payload.model_dump()
    if idempotency_key is None:
        checked_payout_start(payload.payout_start)
        return Status(201, Goal.objects.create(owner=request.user, **fields))

    goal_id = uuid5(NAMESPACE_URL, f"ai-pension/goals/{request.user.pk}/{idempotency_key}")
    goal, created = Goal.objects.get_or_create(
        id=goal_id,
        owner=request.user,
        defaults=fields | {"payout_start": lambda: checked_payout_start(payload.payout_start)},
    )
    if not created and any(getattr(goal, name) != value for name, value in fields.items()):
        return Status(409, {"message": "Для изменённых параметров нужен новый запрос сохранения."})
    return Status(201, goal)


@api.post(
    "goals/{goal_id}/confirm",
    response={
        200: GoalOutput,
        400: Error,
        401: Error,
        403: Error,
        404: Error,
        409: Error,
        422: Error,
    },
    operation_id="confirmGoal",
    openapi_extra={
        "parameters": [
            {"in": "header", "name": "X-CSRFToken", "required": True, "schema": {"type": "string"}},
            {"in": "cookie", "name": "csrftoken", "required": True, "schema": {"type": "string"}},
        ]
    },
)
@decorate_view(format_confirmation_errors)
@transaction.atomic
def confirm_goal(
    request, goal_id: UUID, payload: Confirmation, expected_account: ExpectedAccount = None
):
    verify_expected_account(request, expected_account)
    goal = get_object_or_404(Goal.objects.select_for_update(), id=goal_id, owner=request.user)
    if goal.confirmed_at is None:
        if goal.payout_start < timezone.now().date().replace(day=1):
            return Status(409, {"message": "Дата цели устарела. Создайте новый черновик."})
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
