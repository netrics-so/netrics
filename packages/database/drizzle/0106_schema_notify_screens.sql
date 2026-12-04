-- #959: paired screens learn of a dataset's changed schema (ADR 0031,
-- ADR 0032 §8). A field's format on a manual table, a connector's new
-- dataset version or a renamed table changes what widgets bound to the table
-- show; 0100 woke screens only for a new generation of its rows.
--
-- data_schema_versions is written when a schema is registered (a sync of a
-- new connector version, a manual table's save) and never by the payload
-- build. data_datasets is updated when every import publishes
-- (has_published_data); only a change of what a widget shows wakes screens:
-- its name, and its first published data.
-- Both are read by every widget query: a lock not granted within 5 s fails
-- the migration (to be re-run) instead of queueing those queries behind a
-- long-running transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TRIGGER "data_schema_versions_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "data_schema_versions"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();--> statement-breakpoint
CREATE TRIGGER "data_datasets_notify_screens_insert_delete"
  AFTER INSERT OR DELETE ON "data_datasets"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();--> statement-breakpoint
CREATE TRIGGER "data_datasets_notify_screens_update"
  AFTER UPDATE ON "data_datasets"
  FOR EACH ROW
  WHEN (
    OLD.name IS DISTINCT FROM NEW.name
    OR OLD.has_published_data IS DISTINCT FROM NEW.has_published_data
    OR OLD.workspace_id IS DISTINCT FROM NEW.workspace_id
  )
  EXECUTE FUNCTION notify_screens();--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
