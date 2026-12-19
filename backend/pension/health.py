from django.db import DatabaseError, connection
from django.db.migrations.exceptions import InconsistentMigrationHistory
from django.db.migrations.executor import MigrationExecutor
from django.http import JsonResponse
from django.views.decorators.http import require_GET


def schema_ready() -> bool:
    try:
        executor = MigrationExecutor(connection)
        executor.loader.check_consistent_history(connection)
        graph = executor.loader.graph
        if executor.migration_plan(graph.leaf_nodes()):
            return False
        # The previous image may not know about a newer migration.
        for app, name in executor.loader.applied_migrations:
            if app == "pension" and (app, name) not in graph.nodes:
                return False
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT g.owner_id, r.goal_id, r.estimate, r.idempotency_key "
                "FROM pension_goal g LEFT JOIN pension_goalrevision r "
                "ON g.active_revision_id = r.id WHERE 1=0"
            )
    except (DatabaseError, InconsistentMigrationHistory):
        return False
    return True


@require_GET
def live(request):
    return JsonResponse({"status": "ok"})


@require_GET
def ready(request):
    if not schema_ready():
        return JsonResponse({"status": "unavailable"}, status=503)
    return JsonResponse({"status": "ready"})
