from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from threading import Barrier
from unittest.mock import patch
from urllib.parse import quote
from uuid import uuid4

import pytest
from django.contrib.auth.models import User
from django.db import (
    IntegrityError,
    OperationalError,
    connection,
    transaction,
)
from django.test import Client

from pension.models import Goal, GoalRevision

pytestmark = pytest.mark.django_db

GOAL_URL = "/api/v1/goal"
PREVIEW_URL = "/api/v1/onboarding/preview"
EVALUATION_TIME = datetime(2026, 12, 31, 23, 59, tzinfo=UTC)
LATER_MONTH = datetime(2027, 1, 1, 0, 1, tzinfo=UTC)


@pytest.fixture
def user():
    return User.objects.create_user(username="owner", password="test-password-strong")


@pytest.fixture
def client(user):
    client = Client(enforce_csrf_checks=True)
    client.get("/api/auth/session")
    response = post(
        client, "/api/auth/login", {"username": "owner", "password": "test-password-strong"}
    )
    assert response.status_code == 200
    return client


def payload(**changes):
    return {
        "monthly_income": "10000.00",
        "money_basis": "today",
        "payout_start": "2027-12-01",
        "payout_months": 12,
        "initial_capital": "0.00",
        "monthly_contribution": "8000.00",
        "as_of": "2026-12-01",
        "estimate_version": "fixed-nominal-v1",
    } | changes


def post(client, url, data, **headers):
    return client.post(
        url,
        data,
        content_type="application/json",
        HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value,
        **headers,
    )


def put(client, data, key=None, at=EVALUATION_TIME, **headers):
    with patch("pension.goals.current_time", return_value=at):
        return client.put(
            GOAL_URL,
            data,
            content_type="application/json",
            HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value,
            HTTP_IDEMPOTENCY_KEY=str(key or uuid4()),
            **headers,
        )


def get(client, at=EVALUATION_TIME, **headers):
    with patch("pension.goals.current_time", return_value=at):
        return client.get(GOAL_URL, **headers)


def test_auth_and_csrf_boundaries(user):
    anonymous = Client(enforce_csrf_checks=True)
    assert anonymous.get(GOAL_URL).status_code == 401
    assert (
        anonymous.post(
            "/api/auth/login",
            {"username": "owner", "password": "test-password-strong"},
            content_type="application/json",
        ).status_code
        == 403
    )
    assert anonymous.get("/api/auth/session").json() == {"user": None}
    assert put(anonymous, payload()).status_code == 401
    assert (
        post(anonymous, "/api/auth/login", {"username": "owner", "password": "wrong"}).status_code
        == 401
    )


@pytest.mark.parametrize(
    ("scenario", "payout", "required"),
    [(None, "8000.00", "10000.00"), ("cbr-2026-12-18", "7832.33", "10214.07")],
)
def test_empty_account_and_save_return_matching_preview_without_budget(
    client, user, scenario, payout, required
):
    empty = get(client)
    assert empty.json() == {"plan": None, "legacy_inputs": []}
    assert empty["Cache-Control"] == "no-store, private"
    assert not Goal.objects.exists()

    data = payload(inflation_scenario=scenario)
    guest_inputs = {
        k: v for k, v in data.items() if k not in ("money_basis", "as_of", "estimate_version")
    }
    with patch("pension.api.timezone.now", return_value=EVALUATION_TIME):
        preview = post(
            client,
            PREVIEW_URL,
            guest_inputs
            | {"confirmed": True, "take_home_income": "12000", "monthly_expenses": "4000"},
        )
    assert preview.status_code == 200, preview.content
    assert preview.json()["monthly_budget"] == "8000.00"

    key = uuid4()
    response = put(client, data, key)
    assert response.status_code == 200, response.content
    saved = response.json()
    assert saved["estimate"] == preview.json() | {"monthly_budget": None}
    assert saved["estimate"]["projected_monthly_income"] == payout
    assert saved["estimate"]["required_monthly_contribution"] == required
    assert saved["estimate"]["inflation_scenario"] == scenario
    assert saved["inputs"] == {
        name: value
        for name, value in data.items()
        if name not in ("inflation_scenario", "as_of", "estimate_version")
    }
    assert saved["status"] == "shortfall"
    assert saved["next_step"] == "check_required_contribution"
    assert saved["next_contribution_month"] == "2026-12-01"
    assert "owner" not in saved
    assert Goal.objects.get(id=saved["id"]).owner == user
    assert get(client).json() == {"plan": saved, "legacy_inputs": []}
    changed_scenario = "cbr-2026-12-18" if scenario is None else None
    conflict = put(client, data | {"inflation_scenario": changed_scenario}, key)
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "idempotency_conflict"


def test_recalculation_updates_one_goal_and_retry_does_not_restore_old_estimate(client):
    key = uuid4()
    first = put(client, payload(), key)
    assert first.status_code == 200
    retry = put(client, payload(monthly_income="10000"), key)
    assert retry.json() == first.json()
    conflict = put(client, payload(monthly_income="11000"), key)
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "idempotency_conflict"

    updated = put(client, payload(monthly_contribution="10000.00"))
    assert updated.status_code == 200
    assert updated.json()["id"] == first.json()["id"]
    assert updated.json()["status"] == "covered"
    assert updated.json()["next_step"] == "follow_plan"
    assert Goal.objects.count() == 1
    assert GoalRevision.objects.count() == 2

    assert put(client, payload(), key).json() == first.json()
    assert get(client).json()["plan"] == updated.json()


def test_old_estimate_stays_unchanged_and_unsaved_old_preview_requires_recalculation(client):
    key = uuid4()
    saved = put(client, payload(), key)
    assert saved.status_code == 200
    current = get(client, at=LATER_MONTH).json()["plan"]
    assert current == saved.json() | {
        "status": "update_needed",
        "next_step": "review_inputs",
        "next_contribution_month": None,
    }
    assert put(client, payload(), key, at=LATER_MONTH).json() == current

    outdated_date = put(client, payload(), at=LATER_MONTH)
    outdated_version = put(client, payload(estimate_version="retired-preview"))
    assert outdated_date.status_code == outdated_version.status_code == 409
    assert outdated_date.json()["code"] == outdated_version.json()["code"] == "stale_estimate"
    assert GoalRevision.objects.count() == 1


def test_stored_baseline_remains_readable_and_does_not_replace_current_calculation(client, user):
    old_inputs = payload(
        payout_start="2026-12-01",
        payout_months=1,
        initial_capital="10000.00",
        monthly_contribution="0.00",
        estimate_version="baseline-v1",
    )
    old_estimate = {
        "monthly_budget": None,
        "as_of": "2026-12-01",
        "estimate_version": "baseline-v1",
        "months_to_payout": 0,
        "projected_capital": "10000.00",
        "projected_monthly_income": "10000.00",
        "required_capital": "10000.00",
        "required_monthly_contribution": "0.00",
        "capital_shortfall": "0.00",
        "monthly_income_shortfall": "0.00",
        "capital_progress_percent": 100,
        "money_path": {
            "total_contributions": "0.00",
            "total_payouts": "10000.00",
            "remaining_capital": "0.00",
            "points": [
                {
                    "at": "2026-12-01",
                    "months_elapsed": 0,
                    "capital": "10000.00",
                    "contributed": "0.00",
                    "paid": "0.00",
                    "capital_height_bps": 10000,
                },
                {
                    "at": "2027-01-01",
                    "months_elapsed": 1,
                    "capital": "0.00",
                    "contributed": "0.00",
                    "paid": "10000.00",
                    "capital_height_bps": 0,
                },
            ],
        },
    }
    key = uuid4()
    goal = Goal.objects.create(owner=user)
    revision = goal.revisions.create(
        **{k: v for k, v in old_inputs.items() if k not in ("as_of", "estimate_version")},
        estimate=old_estimate,
        confirmed_at=EVALUATION_TIME,
        idempotency_key=key,
    )
    goal.active_revision = revision
    goal.save(update_fields=["active_revision"])

    response = get(client)
    assert response.status_code == 200
    old_plan = response.json()["plan"]
    assert old_plan["estimate"] == old_estimate | {
        "annual_inflation_percent": None,
        "inflation_scenario": None,
    }
    assert old_plan["status"] == "update_needed"
    assert old_plan["next_step"] == "review_inputs"
    assert old_plan["next_contribution_month"] is None
    stale = put(client, old_inputs)
    assert stale.status_code == 409
    assert stale.json()["code"] == "stale_estimate"

    updated = put(client, payload(inflation_scenario="cbr-2026-12-18"))
    assert updated.status_code == 200
    assert updated.json()["id"] == old_plan["id"]
    replay = put(client, old_inputs, key)
    assert replay.status_code == 200
    assert replay.json() == old_plan
    assert get(client).json()["plan"] == updated.json()
    revision.refresh_from_db()
    assert revision.estimate == old_estimate


def test_immediate_payout_shortfall_recommends_review_without_a_planned_contribution(client):
    response = put(client, payload(payout_start="2026-12-01", initial_capital="60000.00"))
    assert response.status_code == 200
    assert response.json()["estimate"]["projected_monthly_income"] == "5000.00"
    assert response.json()["status"] == "shortfall"
    assert response.json()["next_step"] == "review_inputs"
    assert response.json()["next_contribution_month"] is None


def test_session_mutations_require_csrf_and_reject_foreign_origin(client):
    response = client.put(GOAL_URL, payload(), content_type="application/json")
    assert response.status_code == 403
    assert response.json()["message"]
    assert client.post("/api/auth/logout", content_type="application/json").status_code == 403
    assert put(client, payload(), HTTP_ORIGIN="https://attacker.invalid").status_code == 403
    assert not Goal.objects.exists()


def test_plan_access_and_idempotency_scope_follow_owner(client, user):
    key = uuid4()
    first = put(client, payload(), key)
    assert first.status_code == 200

    other = User.objects.create_user(username="Участник")
    client.force_login(other)
    stale = {"HTTP_X_EXPECTED_ACCOUNT": user.username}
    assert get(client, **stale).status_code == 401
    assert put(client, payload(), key, **stale).status_code == 401
    assert Goal.objects.count() == 1
    active = {"HTTP_X_EXPECTED_ACCOUNT": quote(other.username)}
    assert get(client, **active).json() == {"plan": None, "legacy_inputs": []}

    second = put(client, payload(monthly_contribution="10000.00"), key, **active)
    assert second.status_code == 200
    assert first.json()["id"] != second.json()["id"]
    assert get(client, **active).json()["plan"] == second.json()

    client.force_login(user)
    assert get(client).json()["plan"] == first.json()


def test_legacy_rows_are_preserved_for_owner_without_an_invented_saved_result(client, user):
    goal = Goal.objects.create(owner=user)
    revision = GoalRevision.objects.create(
        goal=goal,
        monthly_income="12000",
        money_basis="future",
        payout_start="2025-01-01",
        payout_months=12,
        initial_capital="1500",
        monthly_contribution="1200",
        risk_notes="Архив",
    )
    Goal.objects.create(owner=User.objects.create_user(username="other"))
    result = get(client).json()
    assert result["plan"] is None
    assert result["legacy_inputs"][0]["id"] == str(revision.id)
    assert result["legacy_inputs"][0]["inputs"]["payout_start"] == "2025-01-01"
    assert result["legacy_inputs"][0]["inputs"]["money_basis"] == "future"
    assert result["legacy_inputs"][0]["inputs"]["risk_notes"] == "Архив"
    assert result["legacy_inputs"][0]["confirmed_at"] is None
    assert put(client, payload()).json()["id"] == str(goal.id)
    assert GoalRevision.objects.filter(id=revision.id, estimate__isnull=True).exists()


def test_database_enforces_one_goal_per_owner(user):
    Goal.objects.create(owner=user)
    with pytest.raises(IntegrityError), transaction.atomic():
        Goal.objects.create(owner=user)


def test_failure_creating_first_revision_rolls_back_goal(client):
    with (
        patch.object(GoalRevision, "save", side_effect=OperationalError("test failure")),
        pytest.raises(OperationalError),
    ):
        put(client, payload())
    assert not Goal.objects.exists()


def test_failure_activating_revision_leaves_previous_plan(client):
    saved = put(client, payload())
    assert saved.status_code == 200
    with (
        patch.object(Goal, "save", side_effect=OperationalError("test failure")),
        pytest.raises(OperationalError),
    ):
        put(client, payload(monthly_contribution="10000.00"))
    assert GoalRevision.objects.count() == 1
    assert get(client).json()["plan"] == saved.json()


@pytest.mark.parametrize("body", ['{"monthly_income":', " " * 65_537])
def test_unreadable_body_error(client, body):
    response = put(client, body)
    assert response.status_code == 400
    assert response.json() == {"message": "Не удалось прочитать JSON запроса."}
    assert response["Cache-Control"] == "no-store, private"


@pytest.mark.parametrize(
    "changes",
    [
        {"initial_capital": "-1"},
        {"monthly_income": "0"},
        {"monthly_contribution": "1.001"},
        {"monthly_contribution": "10.000"},
        {"monthly_contribution": "1e3"},
        {"initial_capital": 10},
        {"monthly_income": "NaN"},
        {"payout_months": True},
        {"payout_months": 0},
        {"payout_months": 1201},
        {"money_basis": "future"},
        {"owner_id": 1},
        {"monthly_budget": "8000.00"},
        {"payout_start": "2000-01-01"},
        {"payout_start": "2090-02-02"},
        {"as_of": "2026-12-02"},
        {"inflation_scenario": "unknown"},
    ],
)
def test_input_validation(client, changes):
    response = put(client, payload(**changes))
    assert response.status_code == 422, response.content
    assert not Goal.objects.exists()


def test_missing_or_invalid_idempotency_key_does_not_save(client):
    missing = client.put(
        GOAL_URL,
        payload(),
        content_type="application/json",
        HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value,
    )
    assert missing.status_code == 422
    assert put(client, payload(), key="not-a-uuid").status_code == 422
    assert not Goal.objects.exists()


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("shared_key", [False, True])
def test_postgresql_simultaneous_first_saves_create_one_goal(user, shared_key):
    if connection.vendor != "postgresql":
        pytest.skip("Concurrent first save requires PostgreSQL row locks")
    sessions = [Client(enforce_csrf_checks=True) for _ in range(2)]
    for session in sessions:
        session.force_login(user)
        session.get("/api/auth/session")
    keys = [uuid4(), uuid4()]
    if shared_key:
        keys[1] = keys[0]
    barrier = Barrier(2, timeout=10)
    data = payload(monthly_contribution="8000.00")

    def concurrent_save(index):
        try:
            session = sessions[index]
            request_data = (
                data if index == 0 or shared_key else data | {"monthly_contribution": "9000.00"}
            )
            barrier.wait()
            # Patch the common clock outside worker threads.
            return session.put(
                GOAL_URL,
                request_data,
                content_type="application/json",
                HTTP_X_CSRFTOKEN=session.cookies["csrftoken"].value,
                HTTP_IDEMPOTENCY_KEY=str(keys[index]),
            )
        finally:
            connection.close()

    with (
        patch("pension.goals.current_time", return_value=EVALUATION_TIME),
        ThreadPoolExecutor(max_workers=2) as pool,
    ):
        first, second = pool.map(concurrent_save, range(2))
    assert first.status_code == second.status_code == 200
    assert first.json()["id"] == second.json()["id"]
    assert Goal.objects.count() == 1
    assert GoalRevision.objects.count() == (1 if shared_key else 2)
    assert get(sessions[0]).json()["plan"] in (first.json(), second.json())


def test_logout_revokes_session(client):
    assert post(client, "/api/auth/logout", {}).status_code == 200
    assert client.get(GOAL_URL).status_code == 401


def test_login_lockout_after_five_failures(user):
    client = Client(enforce_csrf_checks=True)
    client.get("/api/auth/session")
    responses = [
        post(client, "/api/auth/login", {"username": "owner", "password": "wrong"})
        for _ in range(5)
    ]
    assert responses[-1].status_code == 429
    assert (
        post(
            client, "/api/auth/login", {"username": "owner", "password": "test-password-strong"}
        ).status_code
        == 429
    )


@pytest.mark.parametrize("body", ["[]", "null", '{"username":3,"password":4}', "{"])
def test_malformed_login_never_crashes(body):
    client = Client(enforce_csrf_checks=True)
    client.get("/api/auth/session")
    response = client.post(
        "/api/auth/login",
        body,
        content_type="application/json",
        HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value,
    )
    assert response.status_code == 400


def test_health_and_readiness():
    client = Client()
    assert client.get("/health/live").status_code == 200
    assert client.get("/health/ready").status_code == 200
    with patch("pension.health.connection.cursor", side_effect=OperationalError("private info")):
        response = client.get("/health/ready")
    assert response.status_code == 503
    assert "private info" not in response.content.decode()
