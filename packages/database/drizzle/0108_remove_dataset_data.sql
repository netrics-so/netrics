-- #1023: a person may remove the stored data of a dataset turned off on a
-- connection (#964) instead of waiting for retention. Its generations and
-- records, the refreshes and pages they were built from and the connector
-- stages of its reports are deleted; derived results (prepared generations
-- and query snapshots) may hold its rows and go as well, as when
-- retention shortens. The dataset itself stays (preparations, models and
-- widgets read it by id) but no longer counts as published: turned on
-- again, it catches up like a new dataset, pending until its first rows,
-- instead of reading as history that retention removed.
--
-- The application cannot update data_datasets, data_generations or
-- data_records, so this runs as SECURITY DEFINER, in the caller's workspace
-- only, and only for a dataset that is turned off on its connection.
-- Returns false when the connection is not in the workspace or the dataset
-- is not turned off; true otherwise, also when nothing was stored.
CREATE FUNCTION remove_connection_dataset_data(p_workspace uuid, p_connection uuid, p_key text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_dataset uuid;
BEGIN
  IF p_workspace IS DISTINCT FROM nullif(current_setting('app.workspace_id', true), '')::uuid
    THEN RAISE EXCEPTION 'dataset removal outside the current workspace'; END IF;
  IF NOT EXISTS (SELECT 1 FROM connections
      WHERE id = p_connection AND workspace_id = p_workspace
        AND p_key = ANY(disabled_datasets))
    THEN RETURN false; END IF;
  -- Staged reports can exist before ingestion registers their dataset.
  DELETE FROM data_connector_stage_pages p USING data_connector_stages s
    WHERE p.stage_id = s.id AND p.workspace_id = p_workspace
      AND s.workspace_id = p_workspace AND s.connection_id = p_connection
      AND s.dataset_key = p_key;
  DELETE FROM data_connector_stages
    WHERE workspace_id = p_workspace AND connection_id = p_connection
      AND dataset_key = p_key;
  SELECT id INTO v_dataset FROM data_datasets
    WHERE workspace_id = p_workspace AND connection_id = p_connection
      AND kind = 'source' AND key = p_key;
  IF v_dataset IS NULL THEN RETURN true; END IF;
  DELETE FROM data_records r USING data_generations g
    WHERE r.workspace_id = p_workspace AND r.generation_id = g.id
      AND g.workspace_id = p_workspace AND g.dataset_id = v_dataset;
  DELETE FROM data_generations
    WHERE workspace_id = p_workspace AND dataset_id = v_dataset;
  -- Pages cascade with their refresh.
  DELETE FROM data_refreshes
    WHERE workspace_id = p_workspace AND dataset_id = v_dataset;
  UPDATE data_datasets SET has_published_data = false
    WHERE workspace_id = p_workspace AND id = v_dataset AND has_published_data;
  DELETE FROM data_model_query_snapshots WHERE workspace_id = p_workspace;
  DELETE FROM data_prepared_generations WHERE workspace_id = p_workspace;
  RETURN true;
END; $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION remove_connection_dataset_data(uuid, uuid, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION remove_connection_dataset_data(uuid, uuid, text) TO netrics_app;
