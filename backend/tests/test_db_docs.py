import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import connection, models

from pension.management.commands import sync_db_docs
from pension.models import Goal, GoalRevision


def test_sync_db_docs_refreshes_only_marked_blocks(tmp_path, monkeypatch):
    document = tmp_path / "architecture.md"
    original = sync_db_docs.DOCUMENT.read_text(encoding="utf-8")
    manual = "\n\nПояснение к схеме.\n\n```mermaid\nflowchart LR\n  A --> B\n```\n"
    document.write_text(original + manual, encoding="utf-8")
    monkeypatch.setattr(sync_db_docs, "DOCUMENT", document)
    call_command("sync_db_docs", check=True)

    monkeypatch.setattr(GoalRevision._meta.get_field("monthly_income"), "max_digits", 17)
    monkeypatch.setattr(Goal._meta.get_field("active_revision"), "null", False)
    partial = models.UniqueConstraint(
        fields=["goal"], condition=models.Q(confirmed_at__isnull=False), name="active_only"
    )
    meta = GoalRevision._meta
    monkeypatch.setattr(meta, "constraints", [*meta.constraints, partial])
    with pytest.raises(CommandError, match="make db-docs"):
        call_command("sync_db_docs", check=True)
    assert document.read_text(encoding="utf-8") == original + manual

    call_command("sync_db_docs")
    updated = document.read_text(encoding="utf-8")
    assert 'numeric monthly_income "17,2"' in updated
    assert "monthly_income numeric(17,2)" in updated
    assert 'pension_goalrevision ||--o{ pension_goal : "active_revision_id"' in updated
    assert "active_revision_id uuid FK → pension_goalrevision.id\n" in updated
    assert 'CREATE UNIQUE INDEX "active_only"' in updated
    assert 'WHERE "confirmed_at" IS NOT NULL' in updated
    assert "\nauth_user_groups\n  id bigint PK\n" in updated
    assert updated.endswith(manual)
    call_command("sync_db_docs", check=True)


@pytest.mark.parametrize("damage", ["missing", "duplicate", "unclosed"])
def test_invalid_block_leaves_document_untouched(tmp_path, monkeypatch, damage):
    original = sync_db_docs.DOCUMENT.read_text(encoding="utf-8")
    marker = "```mermaid db-auth\n"
    damaged = {
        "missing": original.replace(marker, "```mermaid\n"),
        "duplicate": original + marker + "```\n",
        "unclosed": original.replace(marker, marker + "```text\n"),
    }
    document = tmp_path / "architecture.md"
    document.write_text(damaged[damage], encoding="utf-8")
    monkeypatch.setattr(sync_db_docs, "DOCUMENT", document)
    with pytest.raises(CommandError, match="db-auth"):
        call_command("sync_db_docs")
    assert document.read_text(encoding="utf-8") == damaged[damage]


@pytest.mark.django_db
def test_documented_schema_matches_migrated_database():
    schemas = {model._meta.db_table: model._meta for model in sync_db_docs.database_models()}
    introspection = connection.introspection
    with connection.cursor() as cursor:
        assert set(introspection.table_names(cursor)) == set(schemas)
        for table, meta in schemas.items():
            fields = meta.local_concrete_fields
            columns = introspection.get_table_description(cursor, table)
            assert {c.name: c.null_ok for c in columns} == {f.column: f.null for f in fields}, table

            keys = introspection.get_constraints(cursor, table)
            assert introspection.get_primary_key_column(cursor, table) == meta.pk.column, table
            assert {
                tuple(k["columns"]): k["foreign_key"] for k in keys.values() if k["foreign_key"]
            } == {
                (f.column,): (f.related_model._meta.db_table, f.target_field.column)
                for f in fields
                if f.is_relation and f.db_constraint
            }, table
            unique = [
                *meta.unique_together,
                *(c.fields for c in meta.constraints if isinstance(c, models.UniqueConstraint)),
            ]
            assert {
                tuple(k["columns"]) for k in keys.values() if k["unique"] and not k["primary_key"]
            } == {(f.column,) for f in fields if f.unique and not f.primary_key} | {
                tuple(meta.get_field(name).column for name in names) for names in unique
            }, table
            assert {c.name for c in meta.constraints} <= keys.keys(), table


@pytest.mark.skipif(connection.vendor != "postgresql", reason="Requires PostgreSQL catalog")
@pytest.mark.django_db
def test_documented_column_types_match_postgres():
    with connection.cursor() as cursor:
        cursor.execute("""
            SELECT c.relname, a.attname, format_type(a.atttypid, a.atttypmod)
            FROM pg_catalog.pg_attribute a
            JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
            JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relkind = 'r'
              AND a.attnum > 0 AND NOT a.attisdropped
        """)
        observed = {
            (table, name): kind.replace("character varying", "varchar").replace(
                "timestamp with time zone", "timestamptz"
            )
            for table, name, kind in cursor.fetchall()
        }
    assert observed == {
        (model._meta.db_table, f.column): sync_db_docs.column_type(f, connection)
        for model in sync_db_docs.database_models()
        for f in model._meta.local_concrete_fields
    }
