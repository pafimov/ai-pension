import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("pension", "0001_initial")]

    operations = [
        migrations.RenameModel(old_name="Goal", new_name="GoalRevision"),
        migrations.CreateModel(
            name="Goal",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                (
                    "owner",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL
                    ),
                ),
            ],
        ),
        migrations.AlterField(
            model_name="goalrevision",
            name="owner",
            field=models.ForeignKey(
                null=True, on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL
            ),
        ),
        migrations.AddField(
            model_name="goalrevision",
            name="goal",
            field=models.ForeignKey(
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="revisions",
                to="pension.goal",
            ),
        ),
        migrations.AddField(
            model_name="goalrevision",
            name="idempotency_key",
            field=models.UUIDField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="goalrevision",
            name="estimate",
            field=models.JSONField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="goal",
            name="active_revision",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="+",
                to="pension.goalrevision",
            ),
        ),
        migrations.AddConstraint(
            model_name="goalrevision",
            constraint=models.UniqueConstraint(
                fields=("goal", "idempotency_key"), name="goal_request_key"
            ),
        ),
    ]
