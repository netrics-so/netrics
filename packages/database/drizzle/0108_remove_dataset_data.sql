-- #1023: a person may remove the stored data of a dataset turned off on a
-- connection (#964) instead of waiting for retention. Its generations and
-- records, the refreshes and pages they were built from and the connector
-- stages of its reports are deleted, and so are the derived results that
-- read them: prepared generations and query snapshots (last valid results
-- and page sessions) whose stored dependencies name the dataset or a
-- prepared generation removed with it. Results of other datasets stay. The
-- dataset itself stays (preparations, models and widgets read it by id) but
-- no longer counts as published: turned on again, it catches up like a new
-- dataset, pending until its first rows, instead of reading as history
-- that retention removed.
--
-- The application cannot update data_datasets, data_generations or
-- data_records, so this runs as SECURITY DEFINER, in the caller's workspace
-- only, and only for a dataset that is turned off on its connection.
-- Returns false when the connection is not in the workspace or the dataset
-- is not turned off; true otherwise, also when nothing was stored.
--
-- Callers hold the workspace ingestion lock (440), which a sync takes
-- before it stores a page, a receipt or a stage of a dataset and rechecks
-- that the dataset is on: no run that started before stores it again.
CREATE FUNCTION remove_connection_dataset_data(p_workspace uuid, p_connection uuid, p_key text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_dataset uuid;
  removed text[];
  more text[];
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
  -- Waits for any cache admission that holds one of them
  -- (data_cache_admissible): its entry is committed, and found below.
  DELETE FROM data_generations
    WHERE workspace_id = p_workspace AND dataset_id = v_dataset;
  -- Pages cascade with their refresh.
  DELETE FROM data_refreshes
    WHERE workspace_id = p_workspace AND dataset_id = v_dataset;
  UPDATE data_datasets SET has_published_data = false
    WHERE workspace_id = p_workspace AND id = v_dataset AND has_published_data;
  -- Derived results that read it: prepared generations that name the
  -- dataset, then those that read one of them, until none is left. A
  -- reference may spell the dataset's id in upper case (keys keep the
  -- spelling a graph or definition used, which pinned reads look up by):
  -- keys and ids compare in lower case.
  WITH gone AS (
    DELETE FROM data_prepared_generations p
      WHERE p.workspace_id = p_workspace
        AND jsonb_typeof(p.generations) = 'object'
        AND EXISTS (SELECT 1 FROM jsonb_object_keys(p.generations) k
          WHERE lower(k) = v_dataset::text)
      RETURNING p.id::text)
  SELECT coalesce(array_agg(id), '{}') INTO more FROM gone;
  removed := more;
  WHILE cardinality(more) > 0 LOOP
    WITH gone AS (
      DELETE FROM data_prepared_generations p
        WHERE p.workspace_id = p_workspace
          AND jsonb_typeof(p.generations) = 'object'
          AND EXISTS (SELECT 1 FROM jsonb_each_text(p.generations) e
            WHERE lower(e.value) = ANY(more))
        RETURNING p.id::text)
    SELECT coalesce(array_agg(id), '{}') INTO more FROM gone;
    removed := removed || more;
  END LOOP;
  DELETE FROM data_model_query_snapshots s
    WHERE s.workspace_id = p_workspace
      AND jsonb_typeof(s.generations) = 'object'
      AND EXISTS (SELECT 1 FROM jsonb_each_text(s.generations) e
        WHERE lower(e.key) = v_dataset::text
          OR lower(e.value) = ANY(removed));
  RETURN true;
END; $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION remove_connection_dataset_data(uuid, uuid, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION remove_connection_dataset_data(uuid, uuid, text) TO netrics_app;--> statement-breakpoint
-- A derived result (a prepared generation, a query snapshot or page
-- session) is cached only while every generation it read still exists:
-- each source generation and prepared generation is locked FOR KEY SHARE
-- until the cache write commits, so removing a dataset's data either waits
-- for it and then deletes the entry with its dependencies, or has already
-- deleted them and the entry is not written. Under repeatable read a
-- generation deleted since the snapshot fails the lock (40001), which the
-- cache write treats as a lost race. The application cannot lock these
-- rows itself (no UPDATE privilege). True when all of them exist.
CREATE FUNCTION data_cache_admissible(p_workspace uuid, p_generations uuid[])
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  wanted integer;
  found_sources integer;
  found_prepared integer;
BEGIN
  IF p_workspace IS DISTINCT FROM nullif(current_setting('app.workspace_id', true), '')::uuid
    THEN RAISE EXCEPTION 'cache admission outside the current workspace'; END IF;
  SELECT count(DISTINCT g) INTO wanted FROM unnest(p_generations) g;
  IF wanted = 0 THEN RETURN true; END IF;
  SELECT count(*) INTO found_sources FROM (
    SELECT 1 FROM data_generations
      WHERE workspace_id = p_workspace AND id = ANY(p_generations)
      FOR KEY SHARE) s;
  SELECT count(*) INTO found_prepared FROM (
    SELECT 1 FROM data_prepared_generations
      WHERE workspace_id = p_workspace AND id = ANY(p_generations)
      FOR KEY SHARE) p;
  RETURN found_sources + found_prepared = wanted;
END; $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION data_cache_admissible(uuid, uuid[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION data_cache_admissible(uuid, uuid[]) TO netrics_app;
