import re
from pathlib import Path

from django.apps import apps
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db.backends.postgresql.base import DatabaseWrapper
from django.db.migrations.recorder import MigrationRecorder
from django.db.migrations.state import ProjectState

DOCUMENT = Path(__file__).resolve().parents[4] / "docs" / "architecture.md"


def database_models():
    # Migration state uses DEFAULT_AUTO_FIELD for implicit many-to-many tables.
    state = ProjectState.from_apps(apps)
    models = state.apps.get_models(include_auto_created=True) + [MigrationRecorder.Migration]
    return sorted(
        (model for model in models if model._meta.managed and not model._meta.proxy),
        key=lambda model: model._meta.db_table,
    )


def foreign_key(field):
    return field.is_relation and field.db_constraint


def keys(field):
    if field.primary_key:
        yield "PK"
    if foreign_key(field):
        yield "FK"
    if field.unique and not field.primary_key:
        yield "UK"


def column_type(field, db):
    return field.db_type(db).replace("timestamp with time zone", "timestamptz").replace(", ", ",")


def column_guide(models, db):
    editor = db.schema_editor(atomic=False)
    yield f"Таблицы PostgreSQL ({len(models)})"
    for model in models:
        meta = model._meta
        yield ""
        yield meta.db_table
        for field in meta.local_concrete_fields:
            parts = [field.column, column_type(field, db), *keys(field)]
            if foreign_key(field):
                parts.append(f"→ {field.related_model._meta.db_table}.{field.target_field.column}")
            if field.null:
                parts.append("NULL")
            if check := field.db_check(db):
                parts.append(f"CHECK ({check})")
            yield "  " + " ".join(parts)
        for fields in meta.unique_together:
            columns = ", ".join(meta.get_field(name).column for name in fields)
            yield f"  UNIQUE ({columns})"
        for constraint in meta.constraints:
            statement = constraint.create_sql(model, editor)
            if statement is None:
                raise CommandError(f"PostgreSQL не поддерживает ограничение {constraint.name}")
            prefix = f"ALTER TABLE {editor.quote_name(meta.db_table)} ADD "
            yield "  " + str(statement).removeprefix(prefix)


def er_diagram(models, db, *, show_fields):
    yield "erDiagram"
    for model in models:
        table = model._meta.db_table
        yield f"  {table}"
        for field in model._meta.local_concrete_fields:
            if foreign_key(field):
                parent = field.related_model._meta.db_table
                left = "o|" if field.null else "||"
                right = "o|" if field.unique else "o{"
                yield f'  {parent} {left}--{right} {table} : "{field.column}"'
    if show_fields:
        user = get_user_model()
        for model in [user, *models]:
            yield f"  {model._meta.db_table} {{"
            for field in model._meta.local_concrete_fields:
                if model is user and not (field.primary_key or field.name == user.USERNAME_FIELD):
                    continue
                kind, _, size = column_type(field, db).partition("(")
                parts = [kind, field.column, ", ".join(keys(field))]
                note = [size.rstrip(")"), "NULL допустим" if field.null else ""]
                if any(note):
                    parts.append('"' + " · ".join(filter(None, note)) + '"')
                yield "    " + " ".join(filter(None, parts))
            yield "  }"


def service_diagram(models):
    yield "flowchart TB"
    yield '  subgraph Axes["django-axes"]'
    for model in models:
        if model._meta.app_label == "axes":
            yield f"    {model._meta.db_table}"
    yield "  end"
    for model in models:
        table = model._meta.db_table
        if model._meta.app_label != "axes":
            yield f"  {table}"
        for field in model._meta.local_concrete_fields:
            if foreign_key(field):
                yield f"  {table} -->|FK {field.column}| {field.related_model._meta.db_table}"
    user = get_user_model()._meta.db_table
    for label, relation in [
        ("sessions.Session", "ID в содержимом сессии"),
        ("axes.AccessAttempt", "Имя при попытке входа"),
        ("axes.AccessFailureLog", "Имя при отказе"),
        ("axes.AccessLog", "Имя при входе"),
    ]:
        yield f"  {apps.get_model(label)._meta.db_table} -.->|{relation}| {user}"


def render(document):
    db = DatabaseWrapper({})
    models = database_models()
    auth, service, plans = [], [], []
    for model in models:
        if model._meta.app_label in {"auth", "contenttypes"}:
            auth.append(model)
        elif model._meta.app_label in {"axes", "sessions", "migrations"}:
            service.append(model)
        else:
            plans.append(model)

    for marker, lines in [
        ("mermaid db-plans", er_diagram(plans, db, show_fields=True)),
        ("mermaid db-auth", er_diagram(auth, db, show_fields=False)),
        ("mermaid db-service", service_diagram(service)),
        ("text db-columns", column_guide(models, db)),
    ]:
        fence = f"```{marker}\n"
        pattern = rf"^{fence}[^`]*^```$"
        block = fence + "\n".join(lines) + "\n```"
        document, count = re.subn(pattern, lambda _, text=block: text, document, flags=re.MULTILINE)
        if count != 1:
            raise CommandError(f"В docs/architecture.md нужен один блок {marker}")
    return document


class Command(BaseCommand):
    help = "Обновляет схемы PostgreSQL в docs/architecture.md по моделям Django"

    def add_arguments(self, parser):
        parser.add_argument("--check", action="store_true", help="Проверить без записи")

    def handle(self, *args, **options):
        current = DOCUMENT.read_text(encoding="utf-8")
        expected = render(current)
        if current == expected:
            return
        if options["check"]:
            raise CommandError("Схема в docs/architecture.md устарела. Выполните make db-docs")
        DOCUMENT.write_text(expected, encoding="utf-8")
