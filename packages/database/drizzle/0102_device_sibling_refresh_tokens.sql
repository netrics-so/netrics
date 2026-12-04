-- #992: a repeated rotation of the same refresh token within the retry
-- window keeps the earlier successor pair valid and issues a sibling pair
-- (ADR 0011, amended). Before, the retry revoked the earlier successor, so
-- two tabs of one browser that rotated the same token could leave the
-- revoked pair in their shared storage and the screen had to pair again.
--
-- What counts as a retry does not change: the same token, rotated less
-- than the retry window ago, none of its successors rotated yet and one of
-- them still live. Only its effect changes: the earlier successors stay,
-- at most MAX_SIBLINGS (5) refresh tokens per rotated token; one more
-- counts as reuse and revokes the device. When any sibling refresh token
-- is rotated, the other siblings are revoked with their access tokens, so
-- at most one line of the device's tokens continues.
--
-- An access token now names the refresh token issued with it (refresh_id),
-- so a sibling pair is revoked as one while the rotating pair's own access
-- token stays valid until it expires, as after every rotation. Nullable:
-- tokens of a pairing (no parent) do not need it.
ALTER TABLE "principal_tokens" ADD COLUMN "refresh_id" uuid;--> statement-breakpoint
-- Pairs issued by earlier rotations: both rows were inserted by one
-- statement (one created_at) under the same parent, device and workspace.
-- Rows only gain the link; nothing is revoked.
UPDATE principal_tokens a SET refresh_id = r.id
FROM principal_tokens r
WHERE a.kind = 'device'
  AND a.parent_id IS NOT NULL
  AND a.refresh_id IS NULL
  AND 'device:read' = ANY (a.scopes)
  AND r.kind = 'device'
  AND 'device:refresh' = ANY (r.scopes)
  AND r.parent_id = a.parent_id
  AND r.workspace_id = a.workspace_id
  AND r.device_id = a.device_id
  AND r.created_at = a.created_at;--> statement-breakpoint
CREATE OR REPLACE FUNCTION rotate_device_refresh_token(
  p_refresh_hash text,
  p_new_access_hash text,
  p_access_expires_at timestamptz,
  p_new_refresh_hash text,
  p_refresh_expires_at timestamptz,
  p_retry_window interval
)
RETURNS TABLE (status text, device_id uuid, workspace_id uuid, device_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  -- Refresh tokens one rotated token may have: its first successor and
  -- the siblings of retries (#992).
  max_siblings constant integer := 5;
  t principal_tokens%ROWTYPE;
  parent uuid;
  ws uuid;
  dev uuid;
  new_refresh_id uuid;
BEGIN
  -- No new tokens for a deleted workspace (#839): wait out a deletion in
  -- progress before the token row is locked.
  IF EXISTS (
    SELECT 1 FROM principal_tokens p
    WHERE p.token_hash = p_refresh_hash
      AND p.workspace_id IS NOT NULL
      AND workspace_fence(p.workspace_id) = 'deleted'
  ) THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::uuid, NULL::uuid, NULL::text;
    RETURN;
  END IF;
  -- Locks are taken parent first, then the token (#992): a retry of the
  -- parent locks the parent, and rotations of two siblings at once wait
  -- for each other on their common parent instead of deadlocking. The
  -- parent of a device token is a token of the same device.
  SELECT p.parent_id, p.workspace_id, p.device_id INTO parent, ws, dev
  FROM principal_tokens p
  WHERE p.token_hash = p_refresh_hash AND p.kind = 'device';
  IF parent IS NOT NULL THEN
    PERFORM 1 FROM principal_tokens p
    WHERE p.id = parent AND p.workspace_id = ws AND p.device_id = dev
    FOR UPDATE;
  END IF;
  -- Read again under the lock: a sibling rotated meanwhile may have ended
  -- this one.
  SELECT * INTO t FROM principal_tokens p
  WHERE p.token_hash = p_refresh_hash
  FOR UPDATE;

  IF NOT FOUND
    OR t.kind <> 'device'
    OR NOT ('device:refresh' = ANY (t.scopes))
    OR (t.expires_at IS NOT NULL AND t.expires_at <= now()) THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::uuid, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF t.revoked_at IS NOT NULL THEN
    IF t.rotated_at IS NULL THEN
      RETURN QUERY SELECT 'invalid'::text, NULL::uuid, NULL::uuid, NULL::text;
      RETURN;
    END IF;
    -- A rotated token again. A retry only while it was rotated recently, a
    -- successor pair is still live, no successor refresh token was used,
    -- and it has fewer than max_siblings refresh tokens. Successors are
    -- tokens of the same workspace and device.
    IF t.rotated_at <= now() - p_retry_window
      OR EXISTS (
        SELECT 1 FROM principal_tokens s
        WHERE s.parent_id = t.id
          AND s.workspace_id = t.workspace_id
          AND s.device_id = t.device_id
          AND s.rotated_at IS NOT NULL
      )
      OR NOT EXISTS (
        SELECT 1 FROM principal_tokens s
        WHERE s.parent_id = t.id
          AND s.workspace_id = t.workspace_id
          AND s.device_id = t.device_id
          AND s.revoked_at IS NULL
      )
      OR (
        SELECT count(*) FROM principal_tokens s
        WHERE s.parent_id = t.id
          AND s.workspace_id = t.workspace_id
          AND s.device_id = t.device_id
          AND 'device:refresh' = ANY (s.scopes)
      ) >= max_siblings THEN
      UPDATE principal_tokens p SET revoked_at = now()
      WHERE p.workspace_id = t.workspace_id
        AND p.device_id = t.device_id
        AND p.revoked_at IS NULL;
      RETURN QUERY SELECT 'reused'::text, t.device_id, t.workspace_id, t.name;
      RETURN;
    END IF;
    -- The retry issues a sibling pair; the earlier successors stay valid.
  ELSE
    IF t.parent_id IS NOT NULL THEN
      -- This line continues: the sibling pairs end, access tokens included.
      -- The pair's own access token stays valid until it expires.
      UPDATE principal_tokens p SET revoked_at = now()
      WHERE p.parent_id = t.parent_id
        AND p.workspace_id = t.workspace_id
        AND p.device_id = t.device_id
        AND p.id <> t.id
        AND p.refresh_id IS DISTINCT FROM t.id
        AND p.revoked_at IS NULL;
    END IF;
    UPDATE principal_tokens p SET revoked_at = now(), rotated_at = now()
    WHERE p.id = t.id
      AND p.workspace_id = t.workspace_id
      AND p.device_id = t.device_id;
  END IF;

  new_refresh_id := gen_random_uuid();
  INSERT INTO principal_tokens
    (id, kind, name, token_hash, scopes, workspace_id, device_id, expires_at, parent_id, refresh_id)
  VALUES
    (new_refresh_id, 'device', t.name, p_new_refresh_hash, ARRAY['device:refresh'], t.workspace_id, t.device_id, p_refresh_expires_at, t.id, NULL),
    (gen_random_uuid(), 'device', t.name, p_new_access_hash, ARRAY['device:read'], t.workspace_id, t.device_id, p_access_expires_at, t.id, new_refresh_id);
  RETURN QUERY SELECT 'rotated'::text, t.device_id, t.workspace_id, t.name;
END;
$$;
