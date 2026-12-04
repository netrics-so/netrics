-- Table-bound measure widgets (#947, ADR 0032): a measure widget binds a
-- published model (model_id set) or a table directly (its binding names
-- the table, model_id is null), never both. Existing measure widgets all
-- name a model with a model binding, so they keep satisfying the check.
-- Dropped and added in one statement.
ALTER TABLE "dashboard_widgets" DROP CONSTRAINT "dashboard_widgets_model_valid", ADD CONSTRAINT "dashboard_widgets_model_valid" CHECK (case when "dashboard_widgets"."type" = 'measure' then "dashboard_widgets"."model_binding" is not null and ("dashboard_widgets"."model_id" is not null) <> ("dashboard_widgets"."model_binding" -> 'table' is not null) when "dashboard_widgets"."type" in ('items', 'state') then "dashboard_widgets"."model_id" is not null and "dashboard_widgets"."model_binding" is not null when "dashboard_widgets"."type" = 'compare' then ("dashboard_widgets"."model_id" is null) = ("dashboard_widgets"."model_binding" is null) else "dashboard_widgets"."model_id" is null and "dashboard_widgets"."model_binding" is null end);
