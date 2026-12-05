-- #1024: an amount field with a `currencyField` always has a `unit`.
-- Before, one without a unit was money by its currency field alone, and
-- arithmetic on it lost its currency (a calculated column got no
-- `.currency` companion). Owner decision: fill the unit in for what was
-- stored in an older format, refuse it in what is authored now.
--
-- Where a reader fills it in, nothing is rewritten here:
-- - connector manifests and dataset definitions read through
--   `sourceDatasetSchema` (dataset contract v1 readers, `withMoneyUnits`);
-- - custom API definition versions and imports (schema version 2 → 3
--   upgrade); their documents are hashed (`document_sha256`) and
--   size-limited, so they stay as stored.
--
-- Rewritten here: `data_schema_versions.definition.fields`. A connector's
-- registration compares its definition with the stored one of the same
-- version as stored JSON, and bundled connectors now declare
-- `unit: "currency"`, so the stored definition must say so too.
--
-- Pinned derived schemas (preparation version output schemas, model
-- release bindings) depend on what the engine computes from these fields:
-- `reconcileCurrencyUnits` (packages/database) recomputes them after the
-- migrations, from the stored graphs. This migration only asks for it
-- (`schema_info` key `reconcile_currency_units`).
--
-- A field with a unit keeps it, every other value stays as it is, and so
-- does the order of fields. Idempotent: a second run finds no field
-- without a unit.
--
-- data_schema_versions is read by every widget query: a lock not granted
-- within 5 s fails the migration (to be re-run) instead of queueing those
-- queries behind it. Its notify trigger wakes screens of changed schemas.
-- The rewrite reads and writes every workspace. The migration role is the
-- superuser/BYPASSRLS owner (see 0006); with row_security off, any other
-- role fails here instead of silently seeing no rows.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL row_security = off;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "netrics_0108_field_units"(fields jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN jsonb_typeof(fields) = 'array' THEN coalesce(
      (
        SELECT jsonb_agg(
          CASE
            WHEN jsonb_typeof(field) = 'object'
              AND jsonb_typeof(field -> 'currencyField') = 'string'
              AND coalesce(jsonb_typeof(field -> 'unit'), 'null') = 'null'
            THEN field || '{"unit": "currency"}'::jsonb
            ELSE field
          END
          ORDER BY position
        )
        FROM jsonb_array_elements(fields) WITH ORDINALITY AS f(field, position)
      ),
      '[]'::jsonb
    )
    ELSE fields
  END
$$;--> statement-breakpoint
UPDATE "data_schema_versions"
SET "definition" = jsonb_set(
  "definition",
  '{fields}',
  "netrics_0108_field_units"("definition" -> 'fields')
)
WHERE jsonb_typeof("definition" -> 'fields') = 'array'
  AND "netrics_0108_field_units"("definition" -> 'fields')
    IS DISTINCT FROM "definition" -> 'fields';--> statement-breakpoint
DROP FUNCTION "netrics_0108_field_units"(jsonb);--> statement-breakpoint
INSERT INTO "schema_info" ("key", "value")
VALUES ('reconcile_currency_units', 'pending')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
SET LOCAL row_security = on;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
