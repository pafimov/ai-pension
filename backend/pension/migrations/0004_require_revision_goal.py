import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("pension", "0003_group_retirement_goals")]

    operations = [
        migrations.AlterField(
            model_name="goalrevision",
            name="goal",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE,
                related_name="revisions",
                to="pension.goal",
            ),
        ),
        migrations.RemoveField(model_name="goalrevision", name="owner"),
    ]
