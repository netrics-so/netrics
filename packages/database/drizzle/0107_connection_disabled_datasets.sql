-- #964: datasets a person turned off for a connection, by dataset key (a
-- custom API's stream key), and the datasets turned on again whose missed
-- history a backfill has not read yet. Empty for every existing
-- connection: nothing is turned off, so every connection keeps syncing
-- what it synced. A constant default adds a column without rewriting the
-- table.
-- connections and connection_state are read and written by every request
-- path and every sync: a lock not granted within 5 s fails the migration
-- (to be re-run) instead of queueing those behind a long-running
-- transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "disabled_datasets" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "connection_state" ADD COLUMN "dataset_catch_up" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
