-- #962: the sync interval a person chose for a connection, in seconds; null
-- follows the connector's default (a custom API's definition interval). The
-- effective interval stays denormalized on connection_state, which the
-- scheduler reads.
-- A custom API connection whose effective interval differs from its pinned
-- definition's (one given at creation, or raised to the instance minimum,
-- which SQL cannot see) keeps it as its own: it is not shown as "default",
-- and saving it unchanged does not move its schedule. Every other
-- connection follows its default, as before; no state row is rewritten.
-- connections is read and written by every request path: a lock not granted
-- within 5 s fails the migration (to be re-run) instead of queueing those
-- requests behind a long-running transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "sync_interval_seconds" integer;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_sync_interval_positive" CHECK ("connections"."sync_interval_seconds" is null or "connections"."sync_interval_seconds" > 0);--> statement-breakpoint
UPDATE "connections" AS c
  SET "sync_interval_seconds" = s."poll_interval_seconds"
  FROM "connection_state" AS s, "custom_api_definition_versions" AS v
  WHERE c."connector_id" = 'custom-api'
    AND s."connection_id" = c."id"
    AND v."id" = c."custom_api_definition_version_id"
    AND s."poll_interval_seconds" <>
      coalesce((v."document" -> 'defaults' ->> 'refreshMinutes')::integer, 60) * 60;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
