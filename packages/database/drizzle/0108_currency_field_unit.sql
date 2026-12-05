-- #1024: an amount field with a `currencyField` always has a `unit`.
-- Before, one without a unit was money by its currency field alone, and
-- arithmetic on it lost its currency (a calculated column got no
-- `.currency` companion). Owner decision: fill the unit in for what was
-- stored in an older format, refuse it in what is authored now.
--
-- No stored document is rewritten here; every reader fills the unit in:
-- - dataset definitions (`data_schema_versions`, connector manifests) read
--   through `sourceDatasetSchema` (`withMoneyUnits`); a connector's
--   registration compares the stored definition as read;
-- - custom API definition versions and imports (schema version 2 → 3
--   upgrade); their documents are hashed and size-limited.
-- The stored shapes stay as evidence of which fields were filled in.
--
-- Pinned derived schemas (preparation version output schemas, model
-- release bindings) depend on what the engine computes from those fields:
-- `reconcileCurrencyUnits` (packages/database) reconciles them from the
-- stored graphs after the migrations, where the upgrade demonstrably
-- changed a field. This migration asks for it, once.
INSERT INTO "schema_info" ("key", "value")
VALUES ('reconcile_currency_units', 'pending')
ON CONFLICT ("key") DO NOTHING;
