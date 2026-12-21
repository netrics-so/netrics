-- Terms acceptance (milestone 18): when an account accepted the
-- installation's terms and privacy policy, and their two addresses as
-- accepted. The login record (auth.user) gets them in the same insert that
-- creates it, so an account on an installation with terms never exists
-- without them; the domain user (users) gets a copy when it is
-- provisioned. Three nullable columns on each, without a default (a
-- catalog change, no table rewrite) and no backfill: accounts that exist
-- now carry no acceptance. Both tables are read by every session lookup:
-- every lock this migration takes is requested under a 5 s lock_timeout,
-- so a lock not granted fails the migration (to be re-run) instead of
-- queueing sign-ins behind it.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "auth"."user"
	ADD COLUMN "terms_accepted_at" timestamp with time zone,
	ADD COLUMN "terms_url" text,
	ADD COLUMN "privacy_url" text;--> statement-breakpoint
ALTER TABLE "users"
	ADD COLUMN "terms_accepted_at" timestamp with time zone,
	ADD COLUMN "terms_url" text,
	ADD COLUMN "privacy_url" text;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
