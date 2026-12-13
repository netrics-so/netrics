-- #1188: drafts of custom API definitions. A draft is a definition row in
-- status 'draft' with the builder's unfinished input in `draft` and no
-- version (current_version 0), so no connection can pin it. Every existing
-- row is a definition with versions: it becomes 'ready' by the default,
-- with no draft, and passes the new check (its current version is > 0).
ALTER TABLE "custom_api_definitions" ADD COLUMN "status" text DEFAULT 'ready' NOT NULL;--> statement-breakpoint
ALTER TABLE "custom_api_definitions" ADD COLUMN "draft" jsonb;--> statement-breakpoint
ALTER TABLE "custom_api_definitions" ADD CONSTRAINT "custom_api_definitions_status_shape" CHECK (case "custom_api_definitions"."status" when 'ready' then "custom_api_definitions"."current_version" > 0 and "custom_api_definitions"."draft" is null when 'draft' then "custom_api_definitions"."current_version" = 0 and coalesce(jsonb_typeof("custom_api_definitions"."draft") = 'object', false) and "custom_api_definitions"."archived_at" is null else false end);--> statement-breakpoint
ALTER TABLE "custom_api_definitions" DROP CONSTRAINT "custom_api_definitions_current_version_positive";--> statement-breakpoint
-- Drafts are deleted, never archived; definitions with versions are never
-- deleted by the app. netrics_app gets DELETE, and a restrictive policy
-- limits it to drafts on top of the tenant policy.
GRANT DELETE ON custom_api_definitions TO netrics_app;--> statement-breakpoint
CREATE POLICY custom_api_definitions_delete_drafts ON custom_api_definitions
  AS RESTRICTIVE FOR DELETE
  USING (status = 'draft');
