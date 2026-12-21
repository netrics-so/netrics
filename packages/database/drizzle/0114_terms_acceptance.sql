-- Terms acceptance (milestone 18): when an account accepted the
-- installation's terms and privacy policy, and their two addresses as
-- accepted. Three nullable columns without a default (a catalog change, no
-- table rewrite) and no backfill: accounts that exist now carry no
-- acceptance. users is read by every session lookup: its lock is requested
-- under a 5 s lock_timeout, so a lock not granted fails the migration (to
-- be re-run) instead of queueing sign-ins behind it.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "users"
	ADD COLUMN "terms_accepted_at" timestamp with time zone,
	ADD COLUMN "terms_url" text,
	ADD COLUMN "privacy_url" text;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
