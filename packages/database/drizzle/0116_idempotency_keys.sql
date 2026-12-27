-- #1363, #1370: idempotency keys of create requests. A client sends an
-- Idempotency-Key header (a UUID it made) with POST /v1/workspaces or a
-- project create; the API writes the key, the route, a fingerprint of the
-- request body (sha256 hex of its canonical JSON, never the body) and the
-- created resource's id in the transaction that creates the resource. A
-- repeat with the same key and body answers the first result; another body
-- is refused (422 idempotency_key_reused). One key per user and route (the
-- primary key, which also makes two concurrent writes of one key fail).
--
-- Row-level security, both ways like the neighbouring tables: a project
-- create's row belongs to its workspace and to its user, visible only
-- under both settings (app.workspace_id and app.user_id, as
-- signed_key_pending_keys in 0049); a workspace create's row has no
-- workspace (there is none yet when the request starts) and is visible
-- only under app.user_id, so another user, or the user from a workspace,
-- never reads it. The queries name the same columns again. The app role
-- may insert, read and delete (its own rows, under the same policies);
-- rows never change. A key answers for 24 hours: the API deletes an older
-- row of a key when the key comes again, and the scheduler deletes the
-- rest (prune_idempotency_keys below); rows also go with their user or
-- workspace (foreign keys).
--
-- prune_idempotency_keys is a new function rather than another result
-- column of prune_security_records: no drop and re-create of that function
-- with its five-table body, and a scheduler built before this migration
-- keeps calling prune_security_records unchanged (it does not know the new
-- function; key rows then wait for the new scheduler, which is harmless).
--
-- Existing rows: none; this is a new table.
CREATE TABLE "idempotency_keys" (
	"key" uuid NOT NULL,
	"route" text NOT NULL,
	"fingerprint" text NOT NULL,
	"resource_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idempotency_keys_user_id_route_key_pk" PRIMARY KEY("user_id","route","key"),
	CONSTRAINT "idempotency_keys_route" CHECK ("idempotency_keys"."route" in ('workspaces.create', 'projects.create')),
	CONSTRAINT "idempotency_keys_scope" CHECK (("idempotency_keys"."route" = 'workspaces.create') = ("idempotency_keys"."workspace_id" is null)),
	CONSTRAINT "idempotency_keys_fingerprint" CHECK ("idempotency_keys"."fingerprint" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idempotency_keys_workspace_idx" ON "idempotency_keys" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "idempotency_keys_created_idx" ON "idempotency_keys" USING btree ("created_at");
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "idempotency_keys" TO netrics_app;
--> statement-breakpoint
-- The schema's default privileges also grant UPDATE; key rows never change.
REVOKE UPDATE ON "idempotency_keys" FROM netrics_app;
--> statement-breakpoint
ALTER TABLE "idempotency_keys" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "idempotency_keys" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "idempotency_keys_workspace" ON "idempotency_keys"
  USING ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid
    AND "user_id" = nullif(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid
    AND "user_id" = nullif(current_setting('app.user_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "idempotency_keys_user" ON "idempotency_keys"
  USING ("workspace_id" IS NULL
    AND "user_id" = nullif(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK ("workspace_id" IS NULL
    AND "user_id" = nullif(current_setting('app.user_id', true), '')::uuid);
--> statement-breakpoint
CREATE FUNCTION prune_idempotency_keys(
  p_now timestamptz,
  p_older_than interval,
  p_batch integer
)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted integer;
BEGIN
  DELETE FROM idempotency_keys
  WHERE (user_id, route, key) IN (
    SELECT k.user_id, k.route, k.key FROM idempotency_keys k
    WHERE k.created_at < p_now - p_older_than
    LIMIT p_batch
  );
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN deleted;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION prune_idempotency_keys(timestamptz, interval, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION prune_idempotency_keys(timestamptz, interval, integer) TO netrics_scheduler;
