-- Rows widget (#948, ADR 0032 §7): type 'rows', bound to a published model
-- (model_id set) or to a table its binding's source names (model_id null),
-- never both. Existing widgets keep satisfying both checks: no row has the
-- new type. Each check is dropped and added in one statement.
-- dashboard_widgets is read by every dashboard and screen request: a lock
-- not granted within 5 s fails the migration (to be re-run) instead of
-- queueing those requests behind a long-running transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "dashboard_widgets" DROP CONSTRAINT "dashboard_widgets_type_valid", ADD CONSTRAINT "dashboard_widgets_type_valid" CHECK ("dashboard_widgets"."type" in ('metric', 'line', 'bar', 'image', 'text', 'clock', 'table', 'status', 'compare', 'countdown', 'gauge', 'review', 'measure', 'items', 'state', 'rows'));--> statement-breakpoint
ALTER TABLE "dashboard_widgets" DROP CONSTRAINT "dashboard_widgets_model_valid", ADD CONSTRAINT "dashboard_widgets_model_valid" CHECK (case when "dashboard_widgets"."type" = 'measure' then "dashboard_widgets"."model_binding" is not null and ("dashboard_widgets"."model_id" is not null) <> ("dashboard_widgets"."model_binding" -> 'table' is not null) when "dashboard_widgets"."type" = 'rows' then "dashboard_widgets"."model_binding" is not null and ("dashboard_widgets"."model_id" is not null) <> ("dashboard_widgets"."model_binding" -> 'source' -> 'table' is not null) when "dashboard_widgets"."type" in ('items', 'state') then "dashboard_widgets"."model_id" is not null and "dashboard_widgets"."model_binding" is not null when "dashboard_widgets"."type" = 'compare' then ("dashboard_widgets"."model_id" is null) = ("dashboard_widgets"."model_binding" is null) else "dashboard_widgets"."model_id" is null and "dashboard_widgets"."model_binding" is null end);
