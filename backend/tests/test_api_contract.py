import json
import runpy
from copy import deepcopy
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import pytest
import yaml
from django.contrib.auth.models import User
from django.db import OperationalError
from django.test import Client
from django.urls import get_resolver
from jsonschema import Draft202012Validator

pytestmark = pytest.mark.django_db
ROOT = Path(__file__).resolve().parents[2]
SERVICE = yaml.safe_load((ROOT / "docs/product/plan/openapi-service.yaml").read_text())
NINJA = json.loads((ROOT / "contracts/openapi.json").read_text())
SESSION = "/api/auth/session"
LOGIN = "/api/auth/login"
LOGOUT = "/api/auth/logout"


def validator(document, schema):
    return Draft202012Validator(
        {"components": document["components"], **schema},
        format_checker=Draft202012Validator.FORMAT_CHECKER,
    )


def test_django_views_match_methods_and_every_documented_response():
    assert set(SERVICE["paths"]) == {
        f"/{route.pattern}"
        for route in get_resolver().url_patterns
        if str(route.pattern).startswith(("api/auth/", "health/"))
    }
    client = Client(enforce_csrf_checks=True)
    User.objects.create_user(username="regular", password="for-test-only")
    covered = set()

    def check(method, path, status, data=None, *, csrf=True):
        operation = SERVICE["paths"][path][method]
        headers = {}
        if method == "post" and csrf:
            headers["X-CSRFToken"] = client.cookies["csrftoken"].value
        if data is not None:
            schema = operation["requestBody"]["content"]["application/json"]["schema"]
            assert validator(SERVICE, schema).is_valid(data) == (status != 400)
        response = getattr(client, method)(
            path, data, content_type="application/json", headers=headers
        )
        assert response.status_code == status
        contract = operation["responses"][str(status)]
        if "$ref" in contract:
            contract = SERVICE["components"]["responses"][contract["$ref"].split("/")[-1]]
        assert set(contract["content"]) == {"application/json"}
        schema = contract["content"]["application/json"]["schema"]
        validator(SERVICE, schema).validate(response.json())
        if path.startswith("/api/auth/"):
            assert response["Cache-Control"] == "no-store, private"
        covered.add((path, method, status))
        return response

    guest = check("get", SESSION, 200)
    assert "csrftoken" in guest.cookies
    assert guest.json()["user"] is None
    credentials = {"username": "regular", "password": "for-test-only"}
    check("post", LOGIN, 403, credentials, csrf=False)
    check("post", LOGIN, 400, credentials | {"username": ""})
    check("post", LOGIN, 400, credentials | {"password": "a" * 1025})
    signed_in = check("post", LOGIN, 200, credentials)
    assert {"sessionid", "csrftoken"} <= signed_in.cookies.keys()
    assert check("get", SESSION, 200).json() == signed_in.json()
    check("post", LOGOUT, 403, csrf=False)
    check("post", LOGOUT, 200)
    assert check("get", SESSION, 200).json()["user"] is None
    for status in (401, 401, 401, 401, 429):
        check("post", LOGIN, status, credentials | {"password": "incorrect"})

    check("get", "/health/live", 200)
    check("get", "/health/ready", 200)
    with patch("pension.health.connection.cursor", side_effect=OperationalError):
        check("get", "/health/ready", 503)

    assert covered == {
        (path, method, int(status))
        for path, methods in SERVICE["paths"].items()
        for method, operation in methods.items()
        for status in operation["responses"]
    }
    for path, methods in SERVICE["paths"].items():
        response = client.options(path)
        assert response.status_code == 405
        assert response["Allow"].lower() in methods


@pytest.mark.parametrize(
    ("changes", "valid"),
    [
        ({}, True),
        ({"monthly_income": "000.01"}, True),
        ({"monthly_income": "0"}, False),
        ({"monthly_income": "00.00"}, False),
        ({"monthly_income": "100000000000000.00"}, False),
        ({"initial_capital": "0.001"}, False),
        ({"monthly_contribution": 100}, False),
        ({"payout_start": "2052-01-02"}, False),
        ({"payout_start": "2052-13-01"}, False),
    ],
)
def test_ninja_examples_match_http_money_and_month_validation(client, changes, valid):
    client.force_login(User.objects.create_user(username="regular"))
    for path, method in [("/api/v1/onboarding/preview", "post"), ("/api/v1/goal", "put")]:
        operation = NINJA["paths"][path][method]
        schema = operation["requestBody"]["content"]["application/json"]["schema"]
        example = NINJA["components"]["schemas"][schema["$ref"].split("/")[-1]]["example"]
        payload = example | changes
        assert validator(NINJA, schema).is_valid(payload) == valid
        now = datetime(2027, 1, 1, tzinfo=UTC)
        with (
            patch("pension.api.timezone") as clock,
            patch("pension.goals.current_time", return_value=now),
        ):
            clock.now.return_value = now
            response = getattr(client, method)(
                path,
                payload,
                content_type="application/json",
                headers={"Idempotency-Key": str(uuid4())},
            )
        assert response.status_code == (200 if valid else 422)
        expected = operation["responses"][str(response.status_code)]
        validator(NINJA, expected["content"]["application/json"]["schema"]).validate(
            response.json()
        )


def test_compatibility_check_reports_breaks_in_both_documents():
    compare = runpy.run_path(str(ROOT / "scripts/check_api_compat.py"))["compare"]
    service = deepcopy(SERVICE)
    del service["paths"][SESSION]
    del service["paths"][LOGIN]["post"]["responses"]["401"]
    service["components"]["schemas"]["LoginInput"]["required"].append("otp")
    errors, _ = compare(SERVICE, service)
    assert "removed operation GET /api/auth/session" in errors
    assert "POST /api/auth/login: removed response 401" in errors
    assert "POST /api/auth/login request: new required field otp" in errors

    api = deepcopy(NINJA)
    api["paths"]["/api/v1/goal"]["get"]["summary"] = "Read goal"
    api["components"]["schemas"]["GoalSaveInput"]["properties"]["new"] = {"type": "string"}
    assert compare(NINJA, api) == ([], [])
    months = api["components"]["schemas"]["GoalSaveInput"]["properties"]["payout_months"]
    for bound in ("exclusiveMinimum", "exclusiveMaximum", "multipleOf"):
        months[bound] = 3
        assert compare(NINJA, api) == (
            [],
            [f"PUT /api/v1/goal request.payout_months: changed {bound}"],
        )
        del months[bound]
    income = api["components"]["schemas"]["GoalSaveInput"]["properties"]["monthly_income"]
    income["pattern"] = "^[1-9]$"
    assert compare(NINJA, api) == ([], ["PUT /api/v1/goal request.monthly_income: changed pattern"])
    del api["components"]["schemas"]["SavedPlan"]["properties"]["estimate"]
    api["paths"]["/api/v1/goal"]["get"]["parameters"][0]["required"] = True
    errors, _ = compare(NINJA, api)
    assert "GET /api/v1/goal 200.plan: removed field estimate" in errors
    assert any("new required parameter" in error for error in errors)
