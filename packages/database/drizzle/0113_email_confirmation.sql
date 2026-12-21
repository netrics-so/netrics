-- Address confirmation (milestone 18): one row per confirmation mail sent
-- to an unproven address and per address change, counted per account and
-- per client address to bound those mails. Installation-level like
-- installation_setup: no workspace_id, no tenant RLS.
-- users (the foreign key below) and auth.user (the update at the end) are
-- read by every session lookup: every lock this migration takes on them is
-- requested under a 5 s lock_timeout, so a lock not granted fails the
-- migration (to be re-run) instead of queueing sign-ins behind it.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "email_confirmation_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"client_address" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_confirmation_sends_kind" CHECK ("email_confirmation_sends"."kind" in ('send', 'change'))
);
--> statement-breakpoint
ALTER TABLE "email_confirmation_sends" ADD CONSTRAINT "email_confirmation_sends_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_confirmation_sends_user_idx" ON "email_confirmation_sends" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "email_confirmation_sends_client_idx" ON "email_confirmation_sends" USING btree ("client_address","created_at");--> statement-breakpoint
-- Default privileges grant netrics_app full DML; rows are only inserted,
-- read and deleted (old rows on write), never updated.
REVOKE UPDATE, TRUNCATE ON "email_confirmation_sends" FROM netrics_app;--> statement-breakpoint
-- Every account that exists now counts as confirmed: nobody who has one
-- asked to be stopped by the new gate on creating a workspace.
UPDATE auth."user" SET email_verified = true WHERE email_verified = false;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
