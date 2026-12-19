from django.db import migrations


def group_by_owner(apps, schema_editor):
    database = schema_editor.connection.alias
    goals = apps.get_model("pension", "Goal").objects.using(database)
    revisions = apps.get_model("pension", "GoalRevision").objects.using(database)
    owners = revisions.order_by().values_list("owner_id", flat=True).distinct()
    for owner_id in owners.iterator():
        goal, _ = goals.get_or_create(owner_id=owner_id)
        revisions.filter(owner_id=owner_id).update(goal_id=goal.id)


def restore_owners(apps, schema_editor):
    database = schema_editor.connection.alias
    goals = apps.get_model("pension", "Goal").objects.using(database)
    revisions = apps.get_model("pension", "GoalRevision").objects.using(database)
    for goal in goals.iterator():
        revisions.filter(goal_id=goal.id).update(owner_id=goal.owner_id)


class Migration(migrations.Migration):
    dependencies = [("pension", "0002_goal_revisions")]

    operations = [migrations.RunPython(group_by_owner, restore_owners)]
