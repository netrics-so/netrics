-- Failed syncs in a row (#1193): a sync with its automatic retries counts
-- once. Existing rows start at their failed attempts, the closest count
-- there is, so a connection already in an outage stays one; no sync is
-- marked as counted yet, so the next failed attempt of a waiting retry
-- counts as it would have before.
ALTER TABLE "connection_state" ADD COLUMN "failed_syncs" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "connection_state" ADD COLUMN "failed_sync_job_id" uuid;--> statement-breakpoint
UPDATE "connection_state" SET "failed_syncs" = "consecutive_failures" WHERE "consecutive_failures" > 0;
