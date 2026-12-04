-- #789: paired screens learn of changes within seconds (ADR 0031).
--
-- A screen that waits on its payload (`GET /v1/device/dashboard?wait=`)
-- is woken when something its payload is built from changes. The API
-- process holds one LISTEN connection on the channel "netrics_screens";
-- these triggers send the changed row's workspace id there. NOTIFY is
-- delivered on commit, to every API replica, whichever process wrote the
-- row (API, worker, scheduler or a migration), and identical notifications
-- of one transaction are folded into one.
--
-- A notification is only a hint: the woken request rebuilds the payload in
-- the device's own workspace transaction (RLS and explicit predicates, as
-- every poll) and answers only when its version changed. The payload
-- names no row and carries no data, so a missed or spurious notification
-- costs at most a late or an extra rebuild.
--
-- Only tables written by people and by finished syncs carry a trigger:
-- never the bulk data tables (observations, records, pages), whose syncs
-- end with an update of connection_state, and never a table the payload
-- build itself writes (query snapshots, prepared generations), which would
-- wake its own waiters. Installation-level tables (metric definitions,
-- connectors, exchange rates) name no workspace; their changes arrive with
-- the next request after the payload memo expires, as with plain polls.
CREATE OR REPLACE FUNCTION notify_screens()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Rows without a workspace (installation jobs) concern no screen.
  IF TG_OP <> 'INSERT' AND OLD.workspace_id IS NOT NULL THEN
    PERFORM pg_notify('netrics_screens', OLD.workspace_id::text);
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.workspace_id IS NOT NULL
    AND (TG_OP = 'INSERT' OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id) THEN
    PERFORM pg_notify('netrics_screens', NEW.workspace_id::text);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
-- The workspace row itself: its time zone, currency, screen language and
-- deletion.
CREATE OR REPLACE FUNCTION notify_screens_workspace()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM pg_notify('netrics_screens', NEW.id::text);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
-- Dashboards and everything a Studio save writes.
CREATE TRIGGER "dashboards_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "dashboards"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "dashboard_slides_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "dashboard_slides"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "dashboard_widgets_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "dashboard_widgets"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "dashboard_slide_layouts_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "dashboard_slide_layouts"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "dashboard_widget_layouts_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "dashboard_widget_layouts"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "dashboard_tiles_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "dashboard_tiles"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
-- What surrounds a dashboard on screen: themes, images, goals, projects,
-- connection names and status, published data models.
CREATE TRIGGER "workspace_themes_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "workspace_themes"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "workspace_images_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "workspace_images"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "goals_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "goals"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "projects_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "projects"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "connections_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "connections"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "data_model_releases_notify_screens"
  AFTER INSERT ON "data_model_releases"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
-- The data definitions a widget reads through: models, preparations and
-- their versions, the workspace's data policy, custom API definitions.
CREATE TRIGGER "data_models_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "data_models"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "data_preparations_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "data_preparations"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "data_preparation_versions_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "data_preparation_versions"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "data_workspace_policies_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "data_workspace_policies"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "custom_api_definitions_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "custom_api_definitions"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "custom_api_definition_versions_notify_screens"
  AFTER INSERT OR UPDATE OR DELETE ON "custom_api_definition_versions"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
-- Data: a sync ends by recording its success or failure on the
-- connection's state; a dataset refresh by publishing a generation.
CREATE TRIGGER "connection_state_notify_screens"
  AFTER UPDATE ON "connection_state"
  FOR EACH ROW
  WHEN (
    OLD.last_success_at IS DISTINCT FROM NEW.last_success_at
    OR OLD.auth_state IS DISTINCT FROM NEW.auth_state
    OR OLD.auth_reason IS DISTINCT FROM NEW.auth_reason
    OR OLD.consecutive_failures IS DISTINCT FROM NEW.consecutive_failures
    OR OLD.poll_interval_seconds IS DISTINCT FROM NEW.poll_interval_seconds
    OR OLD.history_from IS DISTINCT FROM NEW.history_from
  )
  EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
-- How far the numbers reach (ADR 0025): a stream's covered day and next
-- expected time, not the time of each check.
CREATE TRIGGER "connection_freshness_notify_screens_insert_delete"
  AFTER INSERT OR DELETE ON "connection_freshness"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "connection_freshness_notify_screens_update"
  AFTER UPDATE ON "connection_freshness"
  FOR EACH ROW
  WHEN (
    OLD.data_through IS DISTINCT FROM NEW.data_through
    OR OLD.time_zone IS DISTINCT FROM NEW.time_zone
    OR OLD.expected_from IS DISTINCT FROM NEW.expected_from
    OR OLD.next_expected_at IS DISTINCT FROM NEW.next_expected_at
  )
  EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
-- A connection starts or stops backfilling (a source shows "backfilling",
-- freshness waits for the history): a backfill job queued, or one that
-- leaves the active states (done, failed, deleted). Not the worker's
-- claims, retries and continuations, which stay active.
CREATE TRIGGER "jobs_notify_screens_insert"
  AFTER INSERT ON "jobs"
  FOR EACH ROW
  WHEN (
    NEW.kind = 'connection.backfill'
    AND NEW.status IN ('pending', 'running', 'continuing')
  )
  EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "jobs_notify_screens_update"
  AFTER UPDATE OF "status" ON "jobs"
  FOR EACH ROW
  WHEN (
    NEW.kind = 'connection.backfill'
    AND (OLD.status IN ('pending', 'running', 'continuing'))
      IS DISTINCT FROM (NEW.status IN ('pending', 'running', 'continuing'))
  )
  EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "jobs_notify_screens_delete"
  AFTER DELETE ON "jobs"
  FOR EACH ROW
  WHEN (
    OLD.kind = 'connection.backfill'
    AND OLD.status IN ('pending', 'running', 'continuing')
  )
  EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "data_generations_notify_screens"
  AFTER INSERT ON "data_generations"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
-- Written after a sync recorded its success, so not covered by it: the
-- names of a connection's resources (tile labels; not the time of each
-- discovery), and a custom API's item image mappings (not each sighting).
CREATE TRIGGER "connection_resources_notify_screens_insert_delete"
  AFTER INSERT OR DELETE ON "connection_resources"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "connection_resources_notify_screens_update"
  AFTER UPDATE ON "connection_resources"
  FOR EACH ROW
  WHEN (
    OLD.name IS DISTINCT FROM NEW.name
    OR OLD.kind IS DISTINCT FROM NEW.kind
  )
  EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "custom_api_item_images_notify_screens_insert_delete"
  AFTER INSERT OR DELETE ON "custom_api_item_images"
  FOR EACH ROW EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "custom_api_item_images_notify_screens_update"
  AFTER UPDATE ON "custom_api_item_images"
  FOR EACH ROW
  WHEN (OLD.image_id IS DISTINCT FROM NEW.image_id)
  EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
-- A review hidden or shown again (ingestion arrives with its sync).
CREATE TRIGGER "app_reviews_notify_screens"
  AFTER UPDATE ON "app_reviews"
  FOR EACH ROW
  WHEN (OLD.hidden_at IS DISTINCT FROM NEW.hidden_at)
  EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
-- Devices: assignment, settings and revocation; not the heartbeat and
-- last-seen columns every poll updates.
CREATE TRIGGER "devices_notify_screens"
  AFTER UPDATE ON "devices"
  FOR EACH ROW
  WHEN (
    OLD.dashboard_id IS DISTINCT FROM NEW.dashboard_id
    OR OLD.revoked_at IS DISTINCT FROM NEW.revoked_at
    OR OLD.rotation IS DISTINCT FROM NEW.rotation
    OR OLD.display_mode IS DISTINCT FROM NEW.display_mode
    OR OLD.scope IS DISTINCT FROM NEW.scope
    OR OLD.name IS DISTINCT FROM NEW.name
  )
  EXECUTE FUNCTION notify_screens();
--> statement-breakpoint
CREATE TRIGGER "workspaces_notify_screens"
  AFTER UPDATE ON "workspaces"
  FOR EACH ROW EXECUTE FUNCTION notify_screens_workspace();
