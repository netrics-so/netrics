-- #1024: an amount field with a `currencyField` requires a `unit`. Before,
-- one without a unit was money by its currency field alone, and arithmetic
-- on it lost its currency (a calculated column got no `.currency`
-- companion). Validation now refuses such a field, so every stored copy of
-- a field schema gets `unit: "currency"` where it has a currency field and
-- no unit (amounts in minor units always declared `currency_minor`):
--
-- - data_schema_versions.definition.fields: dataset schemas of connections,
--   manual tables and templates;
-- - connectors.manifest.datasets[].fields: the bundled catalogue (rewritten
--   at boot anyway);
-- - custom_api_definition_versions.document.streams[].fields and
--   connections.config.draft.definition.streams[].fields: custom API
--   definitions and builder drafts (document_sha256 keeps its value: it
--   only names identical versions in the history);
-- - data_preparation_versions.output_schemas.*.fields and
--   data_model_releases.schema_bindings.*: fields pinned by a preparation
--   version or a model release.
--
-- A field with a unit keeps it, every other value stays as it is, and so
-- does the order of fields. Cached prepared generations and query snapshots
-- are not rewritten: DATA_EXECUTION_VERSION 7 recomputes them. Idempotent:
-- a second run finds no field without a unit. The helper functions are
-- dropped at the end.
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
-- An array of objects with `fields` (datasets of a manifest, streams of a
-- custom API definition).
CREATE OR REPLACE FUNCTION "netrics_0108_list_units"(items jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN jsonb_typeof(items) = 'array' THEN coalesce(
      (
        SELECT jsonb_agg(
          CASE
            WHEN jsonb_typeof(item) = 'object'
              AND jsonb_typeof(item -> 'fields') = 'array'
            THEN jsonb_set(
              item,
              '{fields}',
              "netrics_0108_field_units"(item -> 'fields')
            )
            ELSE item
          END
          ORDER BY position
        )
        FROM jsonb_array_elements(items) WITH ORDINALITY AS i(item, position)
      ),
      '[]'::jsonb
    )
    ELSE items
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
UPDATE "connectors"
SET "manifest" = jsonb_set(
  "manifest",
  '{datasets}',
  "netrics_0108_list_units"("manifest" -> 'datasets')
)
WHERE jsonb_typeof("manifest" -> 'datasets') = 'array'
  AND "netrics_0108_list_units"("manifest" -> 'datasets')
    IS DISTINCT FROM "manifest" -> 'datasets';--> statement-breakpoint
UPDATE "custom_api_definition_versions"
SET "document" = jsonb_set(
  "document",
  '{streams}',
  "netrics_0108_list_units"("document" -> 'streams')
)
WHERE jsonb_typeof("document" -> 'streams') = 'array'
  AND "netrics_0108_list_units"("document" -> 'streams')
    IS DISTINCT FROM "document" -> 'streams';--> statement-breakpoint
UPDATE "connections"
SET "config" = jsonb_set(
  "config",
  '{draft,definition,streams}',
  "netrics_0108_list_units"("config" #> '{draft,definition,streams}')
)
WHERE "status" = 'draft'
  AND jsonb_typeof("config" #> '{draft,definition,streams}') = 'array'
  AND "netrics_0108_list_units"("config" #> '{draft,definition,streams}')
    IS DISTINCT FROM "config" #> '{draft,definition,streams}';--> statement-breakpoint
UPDATE "data_preparation_versions" v
SET "output_schemas" = (
  SELECT jsonb_object_agg(
    output.key,
    CASE
      WHEN jsonb_typeof(output.value) = 'object'
        AND jsonb_typeof(output.value -> 'fields') = 'array'
      THEN jsonb_set(
        output.value,
        '{fields}',
        "netrics_0108_field_units"(output.value -> 'fields')
      )
      ELSE output.value
    END
  )
  FROM jsonb_each(v."output_schemas") AS output
)
WHERE jsonb_typeof(v."output_schemas") = 'object'
  AND EXISTS (
    SELECT 1
    FROM jsonb_each(v."output_schemas") AS output
    WHERE jsonb_typeof(output.value) = 'object'
      AND jsonb_typeof(output.value -> 'fields') = 'array'
      AND "netrics_0108_field_units"(output.value -> 'fields')
        IS DISTINCT FROM output.value -> 'fields'
  );--> statement-breakpoint
UPDATE "data_model_releases" r
SET "schema_bindings" = (
  SELECT jsonb_object_agg(
    binding.key,
    "netrics_0108_field_units"(binding.value)
  )
  FROM jsonb_each(r."schema_bindings") AS binding
)
WHERE jsonb_typeof(r."schema_bindings") = 'object'
  AND EXISTS (
    SELECT 1
    FROM jsonb_each(r."schema_bindings") AS binding
    WHERE "netrics_0108_field_units"(binding.value)
      IS DISTINCT FROM binding.value
  );--> statement-breakpoint
DROP FUNCTION "netrics_0108_list_units"(jsonb);--> statement-breakpoint
DROP FUNCTION "netrics_0108_field_units"(jsonb);--> statement-breakpoint
SET LOCAL row_security = on;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
