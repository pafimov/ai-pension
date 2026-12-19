from functools import wraps
from typing import Annotated
from urllib.parse import unquote
from uuid import UUID

from django.core.exceptions import RequestDataTooBig
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from ninja import Header, NinjaAPI, Status
from ninja.decorators import decorate_view
from ninja.errors import HttpError, ValidationError
from ninja.security import django_auth

from pension.api_docs import StaffSwagger, staff_only
from pension.goals import read_goal, save_goal
from pension.onboarding import PreviewStartOutOfRange, build_preview
from pension.schemas import (
    Error,
    GoalSaveConflict,
    GoalSaveInput,
    GoalState,
    OnboardingBudget,
    OnboardingBudgetInput,
    OnboardingPreview,
    OnboardingPreviewInput,
    RequestValidationError,
    SavedPlan,
)

api = NinjaAPI(
    title="Personal Pension API",
    version="0.1.0",
    description=(
        "Предварительный расчёт личной пенсии и сохранённый план владельца. "
        "Сессия и CSRF-cookie выдаются через `GET /api/auth/session`."
    ),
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

GOAL_REQUEST_ERRORS = {
    400: "Не удалось прочитать JSON запроса.",
    401: "Войдите снова, чтобы открыть пенсионный план.",
    403: "Сессия устарела. Обновите страницу и повторите действие.",
}

CSRF_PARAMETERS = {
    "parameters": [
        {
            "in": "header",
            "name": "X-CSRFToken",
            "required": True,
            "description": "Значение актуальной cookie `csrftoken`.",
            "schema": {"type": "string"},
        },
        {
            "in": "cookie",
            "name": "csrftoken",
            "required": True,
            "description": "Получите через `GET /api/auth/session`. При входе cookie обновляется.",
            "schema": {"type": "string"},
        },
    ]
}

ExpectedAccount = Annotated[
    str | None,
    Header(
        alias="X-Expected-Account",
        max_length=1800,
        description=(
            "Имя пользователя, закодированное как компонент URL. При несовпадении "
            "с действующей сессией сервер вернёт 401."
        ),
    ),
]

VALIDATION_RESPONSE = {"description": "Проверьте поля и ограничения из списка `detail`."}
CSRF_RESPONSE = {"description": "CSRF отклонён. Получите актуальную cookie и повторите запрос."}


def verify_expected_account(request, expected_account: str | None) -> None:
    if expected_account is not None and unquote(expected_account) != request.user.get_username():
        raise HttpError(401, GOAL_REQUEST_ERRORS[401])


def format_goal_errors(view):
    @wraps(view)
    def wrapped(request, **kwargs):
        try:
            response = view(request, **kwargs)
        except RequestDataTooBig:
            return api.create_response(request, {"message": GOAL_REQUEST_ERRORS[400]}, status=400)

        message = GOAL_REQUEST_ERRORS.get(response.status_code)
        if message is not None:
            response.content = Error(message=message).model_dump_json()
            response.headers["Content-Type"] = "application/json; charset=utf-8"
            response.headers.pop("Content-Length", None)
        return response

    return wrapped


@api.get(
    "goal",
    response={200: GoalState, 401: Error, 422: RequestValidationError},
    operation_id="getGoal",
    summary="Открыть свой пенсионный план",
    openapi_extra={
        "responses": {
            200: {"description": "Текущее состояние пенсионного плана владельца."},
            401: {"description": "Сессии нет или она принадлежит другой учётной записи."},
            422: VALIDATION_RESPONSE,
        }
    },
)
@decorate_view(format_goal_errors)
def get_current_goal(request, expected_account: ExpectedAccount = None):
    """Вызывайте при открытии кабинета. Сервер определяет владельца по cookie `sessionid`.

    `plan` содержит сохранённую оценку с датой, графиком и ближайшим шагом.
    Если оценки ещё нет, вернётся `plan: null`. В `legacy_inputs` могут быть прежние
    параметры, которые владелец может выбрать и пересчитать.
    """
    verify_expected_account(request, expected_account)
    return read_goal(request.user)


@api.put(
    "goal",
    response={
        200: SavedPlan,
        400: Error,
        401: Error,
        403: Error,
        409: GoalSaveConflict,
        422: RequestValidationError,
    },
    operation_id="saveGoal",
    summary="Сохранить или обновить свой пенсионный план",
    openapi_extra={
        **CSRF_PARAMETERS,
        "responses": {
            200: {"description": "Сохранённая версия и постоянный ID цели."},
            400: {"description": "Сервер не смог прочитать JSON запроса."},
            401: {"description": "Сессии нет или она принадлежит другой учётной записи."},
            403: CSRF_RESPONSE,
            409: {
                "description": (
                    "`stale_estimate` требует нового расчёта. "
                    "`idempotency_conflict` означает, что этим ключом сохранили другие параметры."
                )
            },
            422: VALIDATION_RESPONSE,
        },
    },
)
@decorate_view(format_goal_errors)
def put_current_goal(
    request,
    payload: GoalSaveInput,
    idempotency_key: Annotated[
        UUID,
        Header(
            alias="Idempotency-Key",
            description=(
                "UUID попытки сохранения. Для повтора с тем же телом используйте тот же ключ."
            ),
        ),
    ],
    expected_account: ExpectedAccount = None,
):
    """После расчёта и входа передайте параметры плана, `as_of`,
    `estimate_version` и `inflation_scenario` из ответа `POST /api/v1/onboarding/preview`.
    Передавайте денежные суммы десятичными строками в сегодняшних рублях.

    Сервер пересчитает оценку, сохранит её вместе с графиком и сделает эту версию
    активной. При первом сохранении появится цель. При следующих расчётах её ID
    сохраняется. Повтор с тем же ключом и телом возвращает сохранённую версию.
    """
    verify_expected_account(request, expected_account)
    try:
        result = save_goal(request.user, payload, idempotency_key)
    except PreviewStartOutOfRange:
        raise payout_start_validation_error() from None
    if isinstance(result, GoalSaveConflict):
        return Status(409, result)
    return result


def payout_start_validation_error() -> ValidationError:
    return ValidationError(
        [
            {
                "loc": ["body", "payload", "payout_start"],
                "msg": "Выберите текущий месяц или месяц в пределах ближайших 100 лет.",
                "type": "value_error",
            }
        ]
    )


@api.post(
    "onboarding/budget",
    auth=None,
    response={200: OnboardingBudget, 403: Error, 422: RequestValidationError},
    operation_id="onboardingBudget",
    summary="Проверить свободный бюджет на взнос",
    openapi_extra={
        **CSRF_PARAMETERS,
        "responses": {
            200: {"description": "Сумма, которая остаётся в месяц после расходов."},
            403: CSRF_RESPONSE,
            422: VALIDATION_RESPONSE,
        },
    },
)
@decorate_view(csrf_protect)
def onboarding_budget(request, payload: OnboardingBudgetInput):
    """Используйте для необязательной подсказки при выборе взноса. Передайте доход
    на руки и расходы за месяц десятичными строками в рублях. Вход не требуется.

    В ответе `monthly_budget` содержит остаток. Если расходы равны доходу или больше,
    вернётся `"0.00"`. Доход, расходы и результат используются только для этой подсказки.
    """
    return {"monthly_budget": f"{payload.monthly_budget:.2f}"}


@api.post(
    "onboarding/preview",
    auth=None,
    response={200: OnboardingPreview, 403: Error, 422: RequestValidationError},
    operation_id="onboardingPreview",
    summary="Рассчитать предварительную пенсию",
    openapi_extra={
        **CSRF_PARAMETERS,
        "responses": {
            200: {"description": "Предварительный расчёт и контрольные даты графика."},
            403: CSRF_RESPONSE,
            422: VALIDATION_RESPONSE,
        },
    },
)
@decorate_view(csrf_protect)
def onboarding_preview(request, payload: OnboardingPreviewInput):
    """После сверки анкеты передайте желаемую выплату, первый месяц и срок выплат,
    накопления, взнос и `confirmed: true`. Для прямого взноса укажите
    `contribution_mode: "direct"`. Для проверки бюджета укажите доход и расходы.
    Вход не требуется.

    Для оценки фиксированного взноса с инфляцией передайте
    `inflation_scenario: "cbr-2026-12-18"`. В ответе будут прогноз выплаты, требуемый
    взнос, дефицит, точки графика и годовая инфляция для выбранного сценария.
    Для сохранения используйте месяц `as_of`, версию `estimate_version` и сценарий
    `inflation_scenario` из ответа.
    Сам расчёт сохраняется отдельным запросом `PUT /api/v1/goal`.
    """
    as_of = timezone.now().date().replace(day=1)
    try:
        return build_preview(payload, as_of, monthly_budget=payload.monthly_budget)
    except PreviewStartOutOfRange:
        raise payout_start_validation_error() from None
