-- Failed syncs in a row (#1193): a sync with its automatic retries counts
-- once. Existing rows start at their failed attempts, the closest count
-- there is, so a connection already in an outage stays one. A failing
-- connection's job that waits to retry or retries now (a sync or backfill
-- job, pending, running or continuing, with a failed attempt behind it) is
-- the sync already counted: its next failed attempt does not count again.
-- With more than one, the newest is marked.
-- connections and connection_state are read and written by every request
-- path and every sync: a lock not granted within 5 s fails the migration
-- (to be re-run) instead of queueing those behind a long-running
-- transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "connection_state" ADD COLUMN "failed_syncs" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "connection_state" ADD COLUMN "failed_sync_job_id" uuid;--> statement-breakpoint
UPDATE "connection_state" SET
  "failed_syncs" = "consecutive_failures",
  "failed_sync_job_id" = (
    SELECT "jobs"."id" FROM "jobs"
    WHERE "jobs"."connection_id" = "connection_state"."connection_id"
      AND "jobs"."kind" IN ('connection.sync', 'connection.backfill')
      AND "jobs"."status" IN ('pending', 'running', 'continuing')
      AND "jobs"."attempts" > 0
    ORDER BY "jobs"."created_at" DESC, "jobs"."id" DESC
    LIMIT 1
  )
WHERE "consecutive_failures" > 0;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
