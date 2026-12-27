-- Records of confirmation mails and address changes (email_confirmation_sends,
-- migration 0113) keep the client's IP address. The API deletes rows older
-- than its longest window (24 hours) when it writes the next row; on an
-- installation where nobody signs up for a while they stayed. They now come under
-- the security retention job: prune_security_records (migration 0029) also
-- deletes rows older than p_expired (24 hours, EXPIRED_AUTH_RECORD_HOURS,
-- the API's EMAIL_SENDS_KEPT_MS) and counts them in a sixth result column,
-- email_sends_deleted.
--
-- PostgreSQL cannot change a function's result columns with CREATE OR
-- REPLACE, so the function is dropped and created with the same arguments,
-- the same body for the five earlier columns (same names, same order) and
-- the same SECURITY DEFINER and search_path; its REVOKE and GRANT are
-- repeated (a dropped function loses them). A scheduler built before this
-- reads the earlier five columns by name and ignores the sixth.
-- One transaction: the scheduler never sees the function missing.
DROP FUNCTION prune_security_records(timestamptz, interval, interval, integer);
--> statement-breakpoint
CREATE FUNCTION prune_security_records(
  p_now timestamptz,
  p_audit_events interval,
  p_expired interval,
  p_batch integer
)
RETURNS TABLE (
  audit_events_deleted integer,
  sessions_deleted integer,
  session_addresses_cleared integer,
  rate_limits_deleted integer,
  device_pairings_deleted integer,
  email_sends_deleted integer
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  audit_cutoff timestamptz := p_now - p_audit_events;
  expired_cutoff timestamptz := p_now - p_expired;
BEGIN
  DELETE FROM audit_events
  WHERE id IN (
    SELECT a.id FROM audit_events a
    WHERE a.created_at < audit_cutoff
    LIMIT p_batch
  );
  GET DIAGNOSTICS audit_events_deleted = ROW_COUNT;

  DELETE FROM auth.session
  WHERE id IN (
    SELECT s.id FROM auth.session s
    WHERE s.expires_at < (expired_cutoff AT TIME ZONE 'UTC')
    LIMIT p_batch
  );
  GET DIAGNOSTICS sessions_deleted = ROW_COUNT;

  UPDATE auth.session
  SET ip_address = NULL, user_agent = NULL
  WHERE id IN (
    SELECT s.id FROM auth.session s
    WHERE s.created_at < (audit_cutoff AT TIME ZONE 'UTC')
      AND (s.ip_address IS NOT NULL OR s.user_agent IS NOT NULL)
    LIMIT p_batch
  );
  GET DIAGNOSTICS session_addresses_cleared = ROW_COUNT;

  DELETE FROM auth.rate_limit
  WHERE id IN (
    SELECT r.id FROM auth.rate_limit r
    WHERE r.last_request < (extract(epoch FROM expired_cutoff) * 1000)::bigint
    LIMIT p_batch
  );
  GET DIAGNOSTICS rate_limits_deleted = ROW_COUNT;

  DELETE FROM device_pairings
  WHERE id IN (
    SELECT p.id FROM device_pairings p
    WHERE p.expires_at < expired_cutoff
    LIMIT p_batch
  );
  GET DIAGNOSTICS device_pairings_deleted = ROW_COUNT;

  -- No index on created_at alone: the table holds about a day of sends.
  DELETE FROM email_confirmation_sends
  WHERE id IN (
    SELECT e.id FROM email_confirmation_sends e
    WHERE e.created_at < expired_cutoff
    LIMIT p_batch
  );
  GET DIAGNOSTICS email_sends_deleted = ROW_COUNT;

  RETURN NEXT;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION prune_security_records(timestamptz, interval, interval, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION prune_security_records(timestamptz, interval, interval, integer) TO netrics_scheduler;
