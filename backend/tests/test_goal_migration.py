from datetime import UTC, date, datetime

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.recorder import MigrationRecorder

BEFORE = [("pension", "0001_initial")]
AFTER = [("pension", "0004_require_revision_goal")]
INPUT_FIELDS = (
    "id",
    "monthly_income",
    "money_basis",
    "payout_start",
    "payout_months",
    "initial_capital",
    "monthly_contribution",
    "risk_notes",
    "confirmed_at",
    "created_at",
)


def migrate(targets):
    executor = MigrationExecutor(connection)
    executor.migrate(targets)
    return executor.loader.project_state(targets).apps


@pytest.mark.django_db
def test_readiness_rejects_applied_migration_with_missing_dependency(client):
    MigrationRecorder(connection).record_unapplied("pension", "0003_group_retirement_goals")
    response = client.get("/health/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "unavailable"}
    with pytest.raises(CommandError, match="Database schema is not ready"):
        call_command("check_release")


@pytest.mark.django_db(transaction=True)
def test_migration_groups_all_legacy_inputs_and_restores_owner_on_rollback(client):
    latest = MigrationExecutor(connection).loader.graph.leaf_nodes()
    try:
        legacy_apps = migrate(BEFORE)
        assert client.get("/health/live").status_code == 200
        assert client.get("/health/ready").status_code == 503
        with pytest.raises(CommandError, match="schema"):
            call_command("check_release")
        user_model = legacy_apps.get_model("auth", "User")
        legacy_goal = legacy_apps.get_model("pension", "Goal")
        first = user_model.objects.create(username="first")
        second = user_model.objects.create(username="second")
        user_model.objects.create(username="without-goals")
        old_inputs = {
            "monthly_income": "30000.00",
            "money_basis": "today",
            "payout_start": date(2052, 1, 1),
            "payout_months": 240,
            "initial_capital": "500000.00",
            "monthly_contribution": "15000.00",
            "risk_notes": "Прежние параметры",
        }
        confirmed_at = datetime(2026, 12, 19, 12, tzinfo=UTC)
        legacy_goal.objects.create(owner=first, confirmed_at=confirmed_at, **old_inputs)
        legacy_goal.objects.create(
            owner=first, **(old_inputs | {"money_basis": "future", "monthly_income": "35000.00"})
        )
        legacy_goal.objects.create(owner=second, **old_inputs)
        original = list(legacy_goal.objects.order_by("id").values(*INPUT_FIELDS, "owner_id"))

        current_apps = migrate(AFTER)
        goal_model = current_apps.get_model("pension", "Goal")
        revision_model = current_apps.get_model("pension", "GoalRevision")
        first_goal = goal_model.objects.get(owner_id=first.pk)
        assert not goal_model.objects.exclude(active_revision=None).exists()
        assert goal_model.objects.count() == 2
        assert first_goal.revisions.count() == 2
        assert goal_model.objects.get(owner_id=second.pk).revisions.count() == 1

        migrated = list(
            revision_model.objects.order_by("id").values(*INPUT_FIELDS, "goal__owner_id")
        )
        for revision in migrated:
            revision["owner_id"] = revision.pop("goal__owner_id")
        assert migrated == original
        assert not revision_model.objects.exclude(estimate=None).exists()

        new_revision = first_goal.revisions.create(
            confirmed_at=confirmed_at, **(old_inputs | {"monthly_income": "32000.00"})
        )
        first_goal.active_revision = new_revision
        first_goal.save(update_fields=["active_revision"])

        legacy_apps = migrate(BEFORE)
        legacy_goal = legacy_apps.get_model("pension", "Goal")
        restored = list(
            legacy_goal.objects.exclude(id=new_revision.id)
            .order_by("id")
            .values(*INPUT_FIELDS, "owner_id")
        )
        assert restored == original
        restored_new = legacy_goal.objects.get(id=new_revision.id)
        assert restored_new.owner_id == first.pk
        assert restored_new.confirmed_at == confirmed_at

        repeated = migrate(AFTER)
        repeated_goal = repeated.get_model("pension", "Goal").objects.get(owner_id=first.pk)
        assert repeated_goal.revisions.count() == 3
        assert repeated_goal.active_revision is None
    finally:
        migrate(latest)
    assert client.get("/health/ready").status_code == 200
    call_command("check_release")
