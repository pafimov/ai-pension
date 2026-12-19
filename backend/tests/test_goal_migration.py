from datetime import UTC, date, datetime

import pytest
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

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


@pytest.mark.django_db(transaction=True)
def test_migration_groups_all_legacy_inputs_and_restores_owner_on_rollback():
    latest = MigrationExecutor(connection).loader.graph.leaf_nodes()
    try:
        legacy_apps = migrate(BEFORE)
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
