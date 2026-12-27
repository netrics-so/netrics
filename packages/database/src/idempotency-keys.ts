import { createHash } from "node:crypto";

import { and, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";

import type { Db, Transaction } from "./context.js";
import * as schema from "./schema.js";

// Idempotency keys of create requests (#1363, #1370; migration 0116), for
// netrics_app inside the transaction that creates the resource. RLS lets a
// row be read only by its user (app.user_id) and, for a project create,
// only within its workspace (app.workspace_id); every query names the same
// columns again (defense in depth). The key and the request body are never
// logged: only the body's fingerprint is stored.

/** The fixed name of each create route that takes a key. */
export type IdempotentRoute = "workspaces.create" | "projects.create";

/** How long a key answers repeats; the scheduler deletes older rows. */
export const IDEMPOTENCY_KEY_RETENTION_HOURS = 24;

export interface IdempotencyKeyInput {
  key: string;
  route: IdempotentRoute;
  fingerprint: string;
  userId: string;
  /** The project create's workspace; null for a workspace create. */
  workspaceId: string | null;
}

/**
 * What a key says before the resource is made: nothing yet (`new`), the
 * same request again (`repeat`, with the resource the first one made), or
 * another request under the same key (`reused`).
 */
export type IdempotencyClaim =
  { kind: "new" } | { kind: "repeat"; resourceId: string } | { kind: "reused" };

const uuidSchema = z.uuid();
const fingerprintSchema = z.string().regex(/^[0-9a-f]{64}$/);

function checked(input: IdempotencyKeyInput): IdempotencyKeyInput {
  return {
    // One spelling per key: the lock name is text.
    key: uuidSchema.parse(input.key).toLowerCase(),
    route: input.route,
    fingerprint: fingerprintSchema.parse(input.fingerprint),
    userId: uuidSchema.parse(input.userId),
    workspaceId:
      input.workspaceId === null ? null : uuidSchema.parse(input.workspaceId),
  };
}

function keyRow(input: IdempotencyKeyInput) {
  const t = schema.idempotencyKeys;
  return and(
    eq(t.userId, input.userId),
    eq(t.route, input.route),
    eq(t.key, input.key),
    input.workspaceId === null
      ? isNull(t.workspaceId)
      : eq(t.workspaceId, input.workspaceId),
  );
}

/**
 * Looks the key up before the resource is made, in the transaction that
 * will make it. A transaction lock on (user, route, key) comes first: a
 * second request with the key waits here until the first one's
 * transaction ends, then reads the row it wrote (read committed: the read
 * after the wait sees the commit), so two requests with one key make one
 * resource. The primary key is the last guard (recordIdempotencyKey).
 * A key answers for IDEMPOTENCY_KEY_RETENTION_HOURS: an older row of this
 * key (not pruned yet) is deleted under the lock and the key is new again.
 */
export async function claimIdempotencyKey(
  tx: Transaction,
  input: IdempotencyKeyInput,
): Promise<IdempotencyClaim> {
  const claim = checked(input);
  const lockName = `idempotency:${claim.userId}:${claim.route}:${claim.key}`;
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${lockName}, 0))`,
  );
  const expiry = sql`now() - make_interval(hours => ${IDEMPOTENCY_KEY_RETENTION_HOURS})`;
  await tx
    .delete(schema.idempotencyKeys)
    .where(and(keyRow(claim), lte(schema.idempotencyKeys.createdAt, expiry)));
  const [row] = await tx
    .select({
      resourceId: schema.idempotencyKeys.resourceId,
      fingerprint: schema.idempotencyKeys.fingerprint,
    })
    .from(schema.idempotencyKeys)
    .where(and(keyRow(claim), gt(schema.idempotencyKeys.createdAt, expiry)))
    .limit(1);
  if (!row) return { kind: "new" };
  return row.fingerprint === claim.fingerprint
    ? { kind: "repeat", resourceId: row.resourceId }
    : { kind: "reused" };
}

/**
 * The key was used for another request the caller cannot see from here
 * (the same user's project create in another workspace): the transaction
 * must not commit what it made.
 */
export class IdempotencyKeyReusedError extends Error {
  constructor() {
    super("idempotency key used for another request");
    this.name = "IdempotencyKeyReusedError";
  }
}

export function isIdempotencyKeyReused(error: unknown): boolean {
  return error instanceof IdempotencyKeyReusedError;
}

/**
 * Records the key with the resource made, in the same transaction. Throws
 * IdempotencyKeyReusedError when the user's key is taken for this route by
 * a row claimIdempotencyKey could not see (another workspace).
 */
export async function recordIdempotencyKey(
  tx: Transaction,
  input: IdempotencyKeyInput & { resourceId: string },
): Promise<void> {
  const record = checked(input);
  const inserted = await tx
    .insert(schema.idempotencyKeys)
    .values({ ...record, resourceId: uuidSchema.parse(input.resourceId) })
    .onConflictDoNothing()
    .returning({ key: schema.idempotencyKeys.key });
  if (inserted.length === 0) throw new IdempotencyKeyReusedError();
}

/** JSON with object keys sorted at every level; arrays keep their order. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item ?? null)).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** sha256 hex of the request body's canonical JSON (sorted keys). */
export function requestFingerprint(body: unknown): string {
  return createHash("sha256").update(canonicalJson(body)).digest("hex");
}

/**
 * Deletes keys older than `hours` as of `now` (scheduler role;
 * prune_idempotency_keys is SECURITY DEFINER, migration 0116). A count
 * equal to `batch` means more rows remain for the next call.
 */
export async function pruneIdempotencyKeys(
  schedulerDb: Db | Transaction,
  now: Date,
  hours: number = IDEMPOTENCY_KEY_RETENTION_HOURS,
  batch = 10_000,
): Promise<number> {
  const [row] = await schedulerDb.execute<{ deleted: number }>(
    sql`select prune_idempotency_keys(
          ${now.toISOString()}::timestamptz,
          make_interval(hours => ${hours}),
          ${batch}
        ) as deleted`,
  );
  return row?.deleted ?? 0;
}
