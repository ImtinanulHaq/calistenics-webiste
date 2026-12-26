"""Invalidate public snapshots in the same transaction as each content write."""

from django.db import migrations

TABLES = ("core_entry", "core_entry_extras", "core_media", "core_programpdf")


def install(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute("""
        CREATE TABLE core_public_revision (
            singleton boolean PRIMARY KEY CHECK (singleton),
            token uuid NOT NULL DEFAULT gen_random_uuid()
        );
        INSERT INTO core_public_revision (singleton) VALUES (true);
        CREATE FUNCTION core_refresh_public() RETURNS trigger
        LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
        BEGIN
            UPDATE core_public_revision SET token = gen_random_uuid();
            RETURN NULL;
        END;
        $$;
    """)
    for table in TABLES:
        schema_editor.execute(
            f"CREATE TRIGGER refresh_public AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE "
            f"ON {table} FOR EACH STATEMENT EXECUTE FUNCTION core_refresh_public()"
        )


def uninstall(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    for table in TABLES:
        schema_editor.execute(f"DROP TRIGGER refresh_public ON {table}")
    schema_editor.execute("DROP FUNCTION core_refresh_public()")
    schema_editor.execute("DROP TABLE core_public_revision")


class Migration(migrations.Migration):
    dependencies = [("core", "0004_importbatch")]
    operations = [migrations.RunPython(install, uninstall)]
