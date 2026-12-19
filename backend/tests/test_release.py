import os
import subprocess
from contextlib import contextmanager
from datetime import UTC, datetime
from decimal import InvalidOperation
from unittest.mock import patch
from uuid import uuid4

import pytest
from django.contrib.auth.models import User
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.recorder import MigrationRecorder
from psycopg import sql

from pension.goals import read_goal, save_goal
from pension.models import Goal, GoalRevision
from pension.schemas import GoalSaveInput

pytestmark = pytest.mark.django_db


@pytest.fixture
def saved_plans():
    when = datetime(2027, 1, 15, tzinfo=UTC)
    with patch("pension.goals.current_time", return_value=when):
        owner = User.objects.create_user(username="regular")
        first = GoalSaveInput.model_validate(GoalSaveInput.model_json_schema()["example"])
        second = first.model_copy(update={"monthly_income": first.monthly_income * 2})
        versions = []
        for payload in (first, second):
            key = uuid4()
            versions.append((payload, key, save_goal(owner, payload, key)))
        yield owner, versions


def test_release_rejects_unknown_migration_and_missing_plan(client):
    call_command("check_release")
    with pytest.raises(CommandError, match="Expected a saved plan"):
        call_command("check_release", require_plan=True)
    MigrationRecorder(connection).record_applied("pension", "9999_future")
    assert client.get("/health/ready").status_code == 503
    with pytest.raises(CommandError, match="schema"):
        call_command("check_release")


def test_release_reads_saved_plan_and_rejects_foreign_or_missing_revision(saved_plans):
    owner, _ = saved_plans
    call_command("check_release", require_plan=True)
    call_command("check_release", plan_owner=owner.username)
    with pytest.raises(CommandError, match="Expected a saved plan"):
        call_command("check_release", plan_owner="new-test-account")
    goal = Goal.objects.get(owner=owner)
    stranger = User.objects.create_user(username="other")
    Goal.objects.create(owner=stranger, active_revision_id=goal.active_revision_id)
    with pytest.raises(CommandError, match="Invalid active revision"):
        call_command("check_release")
    Goal.objects.filter(owner=owner).update(active_revision=None)
    Goal.objects.filter(owner=stranger).update(active_revision=None)
    with pytest.raises(CommandError, match="Missing active revision"):
        call_command("check_release")


def test_release_rejects_unreadable_estimate_and_missing_retry_key(saved_plans):
    owner, _ = saved_plans
    goal = Goal.objects.get(owner=owner)
    active = goal.revisions.filter(id=goal.active_revision_id)
    active.update(estimate={"private": "do not log"})
    with pytest.raises(CommandError, match="^Cannot read saved plan$"):
        call_command("check_release")
    active.update(idempotency_key=None)
    with pytest.raises(CommandError, match="Incomplete saved revision"):
        call_command("check_release")


def test_release_validates_history_and_accepts_legacy_inputs(saved_plans):
    owner, versions = saved_plans
    _, first_key, _ = versions[0]
    previous = GoalRevision.objects.filter(goal__owner=owner, idempotency_key=first_key)
    previous.update(estimate={})
    assert read_goal(owner).plan == versions[-1][2]
    with pytest.raises(CommandError, match="^Cannot read saved plan$"):
        call_command("check_release", require_plan=True)
    previous.update(estimate=None)
    with pytest.raises(CommandError, match="Incomplete saved revision"):
        call_command("check_release")
    previous.update(idempotency_key=None)
    call_command("check_release", require_plan=True)


@pytest.mark.parametrize(
    ("version", "path", "value"),
    [
        (-1, ("projected_capital",), "invalid"),
        (-1, ("capital_shortfall",), "invalid"),
        (0, ("required_monthly_contribution",), "NaN"),
        (0, ("money_path", "total_payouts"), "Infinity"),
        (-1, ("money_path", "points", -1, "paid"), "0.001"),
    ],
)
def test_release_rejects_invalid_amounts_in_all_versions(saved_plans, version, path, value):
    owner, versions = saved_plans
    revision = GoalRevision.objects.get(goal__owner=owner, idempotency_key=versions[version][1])
    fields = revision.estimate
    for key in path[:-1]:
        fields = fields[key]
    fields[path[-1]] = value
    revision.save(update_fields=["estimate"])
    with pytest.raises(CommandError, match="^Cannot read saved plan$"):
        call_command("check_release", require_plan=True)


def test_release_redacts_decimal_errors_on_read(saved_plans):
    with (
        patch("pension.management.commands.check_release.read_goal", side_effect=InvalidOperation),
        pytest.raises(CommandError, match="^Cannot read saved plan$"),
    ):
        call_command("check_release")


def postgres_tool(program, *options, data=None):
    settings = connection.settings_dict
    assert settings["NAME"].startswith("test_")
    assert program in {"pg_dump", "pg_restore"}
    container = os.environ.get("POSTGRES_CONTAINER")
    env = os.environ | {"PGPASSWORD": settings["PASSWORD"]}
    if container:
        assert not container.startswith("-")
        command = ["docker", "exec", "-i", "-e", "PGPASSWORD", container, program]
    else:
        command = [program, "-h", settings["HOST"], "-p", settings["PORT"]]
    command.extend(["-U", settings["USER"], "-d", settings["NAME"], *options])
    # Only the two PostgreSQL tools above run, without a shell or passwords in arguments.
    return subprocess.run(  # noqa: S603
        command, input=data, stdout=subprocess.PIPE, check=True, env=env
    ).stdout


@contextmanager
def empty_restore_database():
    original = connection.settings_dict["NAME"]
    name = f"test_restore_{uuid4().hex}"
    identifier = sql.Identifier(name)
    with connection.cursor() as cursor:
        cursor.execute(sql.SQL("CREATE DATABASE {} TEMPLATE template0").format(identifier))
    connection.close()
    connection.settings_dict["NAME"] = name
    try:
        yield
    finally:
        connection.close()
        connection.settings_dict["NAME"] = original
        with connection.cursor() as cursor:
            cursor.execute(sql.SQL("DROP DATABASE {}").format(identifier))


@pytest.mark.django_db(transaction=True)
@pytest.mark.skipif(connection.vendor != "postgresql", reason="Requires PostgreSQL client tools")
def test_restore_dump_after_unsafe_downgrade_preserves_exact_versions_and_retries(saved_plans):
    assert connection.settings_dict["NAME"].startswith("test_")
    owner, versions = saved_plans
    goal = Goal.objects.get(owner=owner)
    original = list(goal.revisions.order_by("id").values())
    archive = postgres_tool("pg_dump", "--format=custom")
    latest = MigrationExecutor(connection).loader.graph.leaf_nodes()
    try:
        MigrationExecutor(connection).migrate([("pension", "0001_initial")])
        MigrationExecutor(connection).migrate(latest)
        with pytest.raises(CommandError, match="Expected a saved plan"):
            call_command("check_release", require_plan=True)

        with empty_restore_database():
            postgres_tool("pg_restore", "--exit-on-error", "--no-owner", data=archive)
            call_command("check_release", require_plan=True)
            restored_owner = User.objects.get(username=owner.username)
            restored = Goal.objects.get(owner=restored_owner)
            assert (restored.id, restored.active_revision_id) == (goal.id, goal.active_revision_id)
            assert list(restored.revisions.order_by("id").values()) == original
            for payload, key, saved in versions:
                assert save_goal(restored_owner, payload, key) == saved
                assert read_goal(restored_owner).plan == versions[-1][2]
            assert GoalRevision.objects.filter(goal__owner=restored_owner).count() == 2
    finally:
        MigrationExecutor(connection).migrate(latest)
