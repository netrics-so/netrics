-- The workspace-wide sync run list and its 24-hour summary filter by
-- workspace and order by start time (stage 2 of the web redesign).
--
-- Drizzle runs all pending migrations in one transaction, so CREATE INDEX
-- CONCURRENTLY is not available. The build holds a SHARE lock on sync_runs
-- until the migration commits: reads go on, run inserts wait while it
-- builds.
CREATE INDEX "sync_runs_workspace_started_idx" ON "sync_runs" USING btree ("workspace_id","started_at" DESC NULLS LAST);