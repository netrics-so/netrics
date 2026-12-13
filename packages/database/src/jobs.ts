import { and, desc, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";

import { hasSqlstate, type Db, type Transaction } from "./context.js";
import * as schema from "./schema.js";

// Typed wrappers around the durable job queue (ADR 0006). Two calling
// classes, separated by database role rather than by API:
//
//  - App role (netrics_app): enqueueJob inside tenant transactions — the
//    domain write and the job commit atomically, and RLS scopes the row to
//    the caller's workspace.
//  - Scheduler role (netrics_scheduler): claimJobs / completeJob / failJob /
//    heartbeat / enqueueSyncJob. Claiming deliberately bypasses tenant
//    context (claim_jobs is SECURITY DEFINER under the migration role): the
//    scheduler claims across all workspaces by design and never sets
//    app.workspace_id. The scheduler role has no grant on connections, so it
//    can never read credential material while doing so.

export type Job = typeof schema.jobs.$inferSelect;

export interface EnqueueJobInput {
  kind: string;
  workspaceId: string;
  connectionId?: string | null;
  payload?: Record<string, unknown>;
  runAt?: Date;
  maxAttempts?: number;
  idempotencyKey?: string;
}

/**
 * Transactional enqueue on the app role: call inside withWorkspace() so the
 * domain write and the job commit in one transaction. The job's workspace and
 * connection identity are forced into the payload (milestone invariant: every
 * job carries both explicitly) — caller-supplied payload keys cannot override
 * them; the worker executor rejects rows whose payload disagrees with the
 * columns. Returns the new job id.
 */
export async function enqueueJob(
  tx: Transaction,
  job: EnqueueJobInput,
): Promise<string> {
  const rows = await tx
    .insert(schema.jobs)
    .values({
      kind: job.kind,
      workspaceId: job.workspaceId,
      connectionId: job.connectionId ?? null,
      payload: {
        ...(job.payload ?? {}),
        workspace_id: job.workspaceId,
        connection_id: job.connectionId ?? null,
      },
      ...(job.runAt ? { runAt: job.runAt } : {}),
      ...(job.maxAttempts !== undefined
        ? { maxAttempts: job.maxAttempts }
        : {}),
      ...(job.idempotencyKey ? { idempotencyKey: job.idempotencyKey } : {}),
    })
    .returning({ id: schema.jobs.id });
  const row = rows[0];
  if (!row) {
    throw new Error("enqueueJob returned no row");
  }
  return row.id;
}

function asDate(value: unknown): Date {
  // Raw function results bypass drizzle's column mapping; postgres.js returns
  // timestamptz as an ISO string.
  return value instanceof Date ? value : new Date(value as string);
}

function mapJobRow(row: Record<string, unknown>): Job {
  return {
    id: row.id as string,
    kind: row.kind as string,
    workspaceId: (row.workspace_id as string | null) ?? null,
    connectionId: (row.connection_id as string | null) ?? null,
    payload: row.payload,
    runAt: asDate(row.run_at),
    attempts: row.attempts as number,
    maxAttempts: row.max_attempts as number,
    status: row.status as string,
    lockedBy: (row.locked_by as string | null) ?? null,
    lockedAt: row.locked_at == null ? null : asDate(row.locked_at),
    lastError: (row.last_error as string | null) ?? null,
    idempotencyKey: (row.idempotency_key as string | null) ?? null,
    createdAt: asDate(row.created_at),
  };
}

/**
 * How many backfills of one connector's OAuth connections run (or wait to
 * continue) at a time across all workspaces (#635), unless the worker is
 * configured otherwise (WORKER_BACKFILLS_PER_APP).
 */
export const DEFAULT_BACKFILLS_PER_APP = 4;

/**
 * Atomically requeues stale running jobs (locked longer than
 * staleAfterSeconds — the worker crashed) and claims up to `limit` due jobs
 * for `workerId` via the claim_jobs() SQL function (migrations 0006, 0080).
 * Per-connection serialization: at most one claimed/running connection.* job
 * per connection. `backfillsPerApp` caps the backfills of OAuth connections
 * per connector and provider across workspaces, which share the provider
 * app's quota (#635); null or 0 is no cap. Runs as the scheduler role and
 * bypasses tenant context BY DESIGN (the function is SECURITY DEFINER);
 * never call this on an app-role handle.
 */
export async function claimJobs(
  schedulerDb: Db | Transaction,
  workerId: string,
  limit: number,
  staleAfterSeconds: number,
  backfillsPerApp: number | null = DEFAULT_BACKFILLS_PER_APP,
): Promise<Job[]> {
  const rows = await schedulerDb.execute(
    sql`select * from claim_jobs(
      ${workerId},
      ${limit},
      make_interval(secs => ${staleAfterSeconds}),
      ${backfillsPerApp}::integer
    )`,
  );
  return rows.map((row) => mapJobRow(row));
}

/**
 * Marks a claimed job succeeded (scheduler role). Returns false when the job
 * was not running (e.g. already completed by another path) — callers should
 * treat that as worth logging, not as an error.
 */
/**
 * Marks a job succeeded. Fenced on the lease: only the worker that holds the
 * job (locked_by) can complete it, so a slow worker whose lease was reclaimed
 * cannot complete the run its replacement owns. Returns false when fenced.
 */
export async function completeJob(
  schedulerDb: Db | Transaction,
  jobId: string,
  workerId: string,
): Promise<boolean> {
  const rows = await schedulerDb.execute(
    sql`update jobs
        set status = 'succeeded', locked_by = null, locked_at = null
        where id = ${jobId}::uuid and status = 'running'
          and locked_by = ${workerId}
        returning id`,
  );
  return rows.length === 1;
}

/** Cooperatively release a committed checkpoint without consuming a retry. */
export async function deferJob(
  schedulerDb: Db | Transaction,
  jobId: string,
  workerId: string,
  continuation?: Record<string, unknown>,
): Promise<boolean> {
  const rows = await schedulerDb.execute(sql`update jobs
    set status = 'continuing', run_at = now() + interval '1 second',
        locked_by = null, locked_at = null, last_error = null,
        payload = jsonb_set(payload, '{continuation}', ${continuation === undefined ? sql`coalesce(payload->'continuation', '{}'::jsonb)` : sql`${JSON.stringify(continuation)}::jsonb`})
    where id = ${jobId}::uuid and status = 'running' and locked_by = ${workerId}
    returning id`);
  return rows.length === 1;
}

/**
 * At most one sync and one backfill of a connection wait as `pending`
 * (jobs_one_pending_sync, jobs_one_pending_backfill). A running job that
 * goes back to `pending` while another of its kind already waits (a "Sync
 * now" queued while it ran) would break that rule (#781 review): instead,
 * the waiting job stays, runs no sooner than `runAt` (the later of the
 * two), and the running one ends as `failed`, superseded. Returns false
 * when the job is not running under `workerId`'s lease or nothing waits
 * any more (the caller may then requeue it as usual).
 */
async function supersedeByWaiting(
  schedulerDb: Db | Transaction,
  jobId: string,
  workerId: string,
  runAt: ReturnType<typeof sql>,
  note: string,
  options: { countAttempt: boolean },
): Promise<boolean> {
  const rows = await schedulerDb.execute(sql`
    with job as (
      select id, kind, connection_id from jobs
      where id = ${jobId}::uuid and status = 'running' and locked_by = ${workerId}
      for update
    ),
    waiting as (
      update jobs w set run_at = greatest(w.run_at, ${runAt})
      from job
      where w.kind = job.kind and w.connection_id = job.connection_id
        and w.status = 'pending' and w.id <> job.id
      returning w.id
    )
    update jobs
    set status = 'failed', locked_by = null, locked_at = null,
        attempts = attempts + ${options.countAttempt ? 1 : 0},
        last_error = ${`${note} (superseded by a waiting job of the connection)`.slice(0, 500)}
    where id = ${jobId}::uuid and status = 'running' and locked_by = ${workerId}
      and exists (select 1 from waiting)
    returning id`);
  return rows.length === 1;
}

/** The unique index on waiting jobs refused the update (see above). */
function waitingCollision(error: unknown): boolean {
  return hasSqlstate(error, "23505");
}

/**
 * Puts a running job back to wait until `runAt` without consuming a retry
 * (#781: a provider rate limit with a known reset). With a continuation the
 * job continues (status continuing, which also keeps the connection's other
 * jobs waiting behind it, see claim_jobs); otherwise it keeps the status a
 * retry would give it. When that is `pending` and another job of its kind
 * already waits, the waiting one stays and runs no sooner than `runAt`
 * (supersedeByWaiting). `note` lands in last_error: callers pass an already
 * redacted message. Fenced on the lease like completeJob.
 */
export async function deferJobUntil(
  schedulerDb: Db | Transaction,
  jobId: string,
  workerId: string,
  runAt: Date,
  options: { continuation?: Record<string, unknown>; note?: string } = {},
): Promise<boolean> {
  const { continuation, note } = options;
  const at = sql`${runAt.toISOString()}::timestamptz`;
  const requeue = async () =>
    (
      await schedulerDb.execute(sql`update jobs
    set status = ${
      continuation === undefined
        ? sql`case when payload ? 'continuation' then 'continuing' else 'pending' end`
        : sql`'continuing'`
    },
        run_at = ${at},
        locked_by = null, locked_at = null, last_error = ${note ?? null},
        payload = ${
          continuation === undefined
            ? sql`payload`
            : sql`jsonb_set(payload, '{continuation}', ${JSON.stringify(continuation)}::jsonb)`
        }
    where id = ${jobId}::uuid and status = 'running' and locked_by = ${workerId}
    returning id`)
    ).length === 1;
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await requeue();
    } catch (error) {
      if (!waitingCollision(error) || attempt >= 2) throw error;
    }
    if (
      await supersedeByWaiting(
        schedulerDb,
        jobId,
        workerId,
        at,
        note ?? "deferred",
        {
          countAttempt: false,
        },
      )
    ) {
      return true;
    }
  }
}

/**
 * Extends the lease of a running job held by `workerId`. Workers call this
 * periodically while a handler runs so long jobs are not reclaimed as stale.
 * Returns false when the lease is no longer held (the job was reclaimed).
 */
export async function renewJobLease(
  schedulerDb: Db | Transaction,
  jobId: string,
  workerId: string,
): Promise<boolean> {
  const rows = await schedulerDb.execute(
    sql`update jobs set locked_at = now()
        where id = ${jobId}::uuid and status = 'running'
          and locked_by = ${workerId}
        returning id`,
  );
  return rows.length === 1;
}

export interface FailJobResult {
  status: string;
  attempts: number;
  runAt: Date;
}

/**
 * Fails a claimed job (scheduler role). Retryable failures increment attempts
 * and reschedule with exponential backoff (2^attempts * 15s, capped at 15
 * minutes); once attempts reach max_attempts — or immediately for
 * non-retryable failures — the job moves to dead for dead-letter visibility.
 * With `deadLetter: false` a non-retryable failure instead lands in the
 * terminal `failed` status: an expected domain failure (e.g. rejected
 * credentials) that must not page the dead-letter queue. `error` lands in
 * last_error verbatim: callers MUST pass an already-redacted message (see
 * redactSecrets in @netrics/connector-runtime). Returns null when the job is
 * not running under `workerId`'s lease (fenced, like completeJob).
 */
export async function failJob(
  schedulerDb: Db | Transaction,
  jobId: string,
  workerId: string,
  error: string,
  options: { retryable: boolean; deadLetter?: boolean },
): Promise<FailJobResult | null> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await failJobOnce(schedulerDb, jobId, workerId, error, options);
    } catch (failure) {
      // A retry would wait as `pending` beside another waiting job of its
      // kind (#781 review): the waiting one stays, no sooner than this
      // retry would have run, and this one ends superseded.
      if (!waitingCollision(failure) || attempt >= 2) throw failure;
    }
    const [job] = await schedulerDb.execute(
      sql`select now() + least(power(2, attempts + 1) * interval '15 seconds',
            interval '15 minutes') as run_at, attempts
          from jobs where id = ${jobId}::uuid`,
    );
    if (!job) return null;
    if (
      await supersedeByWaiting(
        schedulerDb,
        jobId,
        workerId,
        sql`${asDate(job.run_at).toISOString()}::timestamptz`,
        error,
        { countAttempt: true },
      )
    ) {
      return {
        status: "failed",
        attempts: (job.attempts as number) + 1,
        runAt: asDate(job.run_at),
      };
    }
  }
}

async function failJobOnce(
  schedulerDb: Db | Transaction,
  jobId: string,
  workerId: string,
  error: string,
  options: { retryable: boolean; deadLetter?: boolean },
): Promise<FailJobResult | null> {
  const deadLetter = options.deadLetter ?? true;
  const rows = await schedulerDb.execute(
    sql`update jobs
        set attempts = attempts + 1,
            status = case
              when ${options.retryable} and attempts + 1 < max_attempts
                then case when payload ? 'continuation' then 'continuing' else 'pending' end
              when not ${deadLetter}
                then 'failed'
              else 'dead'
            end,
            run_at = case
              when ${options.retryable} and attempts + 1 < max_attempts
                then now() + least(
                  power(2, attempts + 1) * interval '15 seconds',
                  interval '15 minutes'
                )
              else run_at
            end,
            last_error = ${error},
            locked_by = null,
            locked_at = null
        where id = ${jobId}::uuid and status = 'running'
          and locked_by = ${workerId}
        returning status, attempts, run_at`,
  );
  const row = rows[0];
  if (!row) {
    return null;
  }
  return {
    status: row.status as string,
    attempts: row.attempts as number,
    runAt: asDate(row.run_at),
  };
}

/**
 * Idempotent enqueue for the scheduler (enqueue_sync_job SQL function,
 * migration 0006): ON CONFLICT on the idempotency key suppresses duplicates.
 * Returns the new job id, or null when a job with the key already exists.
 */
export async function enqueueSyncJob(
  schedulerDb: Db | Transaction,
  job: {
    connectionId: string;
    workspaceId: string;
    kind: string;
    runAt: Date;
    idempotencyKey: string;
  },
): Promise<string | null> {
  const rows = await schedulerDb.execute(
    sql`select enqueue_sync_job(
      ${job.connectionId}::uuid,
      ${job.workspaceId}::uuid,
      ${job.kind},
      ${job.runAt.toISOString()}::timestamptz,
      ${job.idempotencyKey}
    ) as id`,
  );
  return (rows[0]?.id as string | null) ?? null;
}

/**
 * Requests a sync for a connection on the app role (inside withWorkspace()).
 * If a sync is already waiting, that job is reused instead of queueing
 * another one (jobs_one_pending_sync). Returns the id of the waiting job.
 */
export async function requestConnectionSync(
  tx: Transaction,
  input: { workspaceId: string; connectionId: string },
): Promise<string> {
  const payload = {
    workspace_id: input.workspaceId,
    connection_id: input.connectionId,
  };
  const inserted = await tx
    .insert(schema.jobs)
    .values({
      kind: "connection.sync",
      workspaceId: input.workspaceId,
      connectionId: input.connectionId,
      payload,
    })
    .onConflictDoNothing()
    .returning({ id: schema.jobs.id });
  // A requested sync is a sync of its own (#1193): its failure counts in
  // failed_syncs even when it runs the retry already waiting.
  await tx
    .update(schema.connectionState)
    .set({ failedSyncJobId: null })
    .where(
      and(
        eq(schema.connectionState.workspaceId, input.workspaceId),
        eq(schema.connectionState.connectionId, input.connectionId),
      ),
    );
  if (inserted[0]) {
    return inserted[0].id;
  }
  const [waiting] = await tx
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.workspaceId, input.workspaceId),
        eq(schema.jobs.connectionId, input.connectionId),
        eq(schema.jobs.kind, "connection.sync"),
        eq(schema.jobs.status, "pending"),
      ),
    )
    .limit(1);
  if (!waiting) {
    throw new Error("requestConnectionSync: no job inserted and none waiting");
  }
  return waiting.id;
}

/**
 * Requests a fresh backfill of the connector's whole window (#153), e.g.
 * after a config change that affects the collected data. App role, inside
 * the caller's tenant transaction. A backfill that is still waiting (never
 * started, or waiting to retry) is superseded: it would resume its
 * checkpoint, which belongs to the previous request. A running backfill is
 * left alone; the new job runs after it (one connection job runs at a time).
 * When a concurrent request queued one first, that job is returned instead.
 */
/** The last error of a waiting backfill a newer one replaced. */
export const SUPERSEDED_BACKFILL = "superseded by a newer backfill";

/**
 * Whether the connection's latest backfill job ended without reading its
 * window (#378): dead, or failed for a reason other than being replaced by
 * a newer one (a refused key, for example). False without such a job, also
 * once the job history retention pruned it.
 */
export async function latestBackfillFailed(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
): Promise<boolean> {
  const [latest] = await tx
    .select({ status: schema.jobs.status, lastError: schema.jobs.lastError })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.workspaceId, workspaceId),
        eq(schema.jobs.connectionId, connectionId),
        eq(schema.jobs.kind, "connection.backfill"),
      ),
    )
    .orderBy(desc(schema.jobs.createdAt))
    .limit(1);
  return (
    latest?.status === "dead" ||
    (latest?.status === "failed" && latest.lastError !== SUPERSEDED_BACKFILL)
  );
}

export async function requestConnectionBackfill(
  tx: Transaction,
  input: { workspaceId: string; connectionId: string },
): Promise<string> {
  const waiting = and(
    eq(schema.jobs.workspaceId, input.workspaceId),
    eq(schema.jobs.connectionId, input.connectionId),
    eq(schema.jobs.kind, "connection.backfill"),
    inArray(schema.jobs.status, ["pending", "continuing"]),
  );
  await tx
    .update(schema.jobs)
    .set({ status: "failed", lastError: SUPERSEDED_BACKFILL })
    .where(waiting);
  const inserted = await tx
    .insert(schema.jobs)
    .values({
      kind: "connection.backfill",
      workspaceId: input.workspaceId,
      connectionId: input.connectionId,
      payload: {
        workspace_id: input.workspaceId,
        connection_id: input.connectionId,
      },
    })
    .onConflictDoNothing()
    .returning({ id: schema.jobs.id });
  if (inserted[0]) {
    return inserted[0].id;
  }
  const [queued] = await tx
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(waiting)
    .limit(1);
  if (!queued) {
    throw new Error(
      "requestConnectionBackfill: no job inserted and none waiting",
    );
  }
  return queued.id;
}

export type DueConnection = Pick<
  typeof schema.connectionState.$inferSelect,
  | "connectionId"
  | "workspaceId"
  | "nextDueAt"
  | "pollIntervalSeconds"
  | "authState"
>;

/**
 * Connections due for a sync (scheduler role). Deliberately selects only the
 * columns covered by the scheduler's column-level grant — the scheduler role
 * has no access to connections or the credential-bearing columns.
 */
export async function listDueConnections(
  schedulerDb: Db | Transaction,
  now: Date,
): Promise<DueConnection[]> {
  return schedulerDb
    .select({
      connectionId: schema.connectionState.connectionId,
      workspaceId: schema.connectionState.workspaceId,
      nextDueAt: schema.connectionState.nextDueAt,
      pollIntervalSeconds: schema.connectionState.pollIntervalSeconds,
      authState: schema.connectionState.authState,
    })
    .from(schema.connectionState)
    .where(
      and(
        isNotNull(schema.connectionState.nextDueAt),
        lte(schema.connectionState.nextDueAt, now),
      ),
    );
}

/** A claim that found the row changed: its savepoint is rolled back. */
class NotClaimed extends Error {}

/**
 * Queues one due connection's sync and advances its next_due_at to
 * `nextDueAt` (#962), only if the row is still as the tick read it: still
 * due, at the interval read. A change committed meanwhile (an interval
 * change, a finishing run, a custom API version update) wins: nothing is
 * queued and the due time stays as that change wrote it; the next tick
 * plans from the row as it is then.
 *
 * Lock order as every other writer: the workspace fence (migration 0094),
 * then the connections row (the job's foreign key, inside
 * enqueue_sync_job), then the state row. So a writer that holds the
 * connection row (a version update) never waits for a state row this
 * holds. The job and the claim share a savepoint: a claim that finds the
 * row changed takes the job back. Returns the new job's id (null when one
 * was waiting already), or "changed" when the row was not claimed.
 */
export async function claimDueSync(
  tx: Transaction,
  due: DueConnection,
  now: Date,
  nextDueAt: Date,
): Promise<string | null | "changed"> {
  try {
    return await tx.transaction(async (savepoint) => {
      const id = await enqueueSyncJob(savepoint, {
        connectionId: due.connectionId,
        workspaceId: due.workspaceId,
        kind: "connection.sync",
        runAt: now,
        idempotencyKey: `sync:${due.connectionId}:${due.nextDueAt!.toISOString()}`,
      });
      const fence = await savepoint.execute(
        sql`select workspace_fence(${due.workspaceId}::uuid) as state`,
      );
      if (fence[0]?.state !== "live") throw new NotClaimed();
      const claimed = await savepoint
        .update(schema.connectionState)
        .set({ nextDueAt })
        .where(
          and(
            eq(schema.connectionState.connectionId, due.connectionId),
            eq(schema.connectionState.workspaceId, due.workspaceId),
            lte(schema.connectionState.nextDueAt, now),
            eq(
              schema.connectionState.pollIntervalSeconds,
              due.pollIntervalSeconds,
            ),
          ),
        )
        .returning({ connectionId: schema.connectionState.connectionId });
      if (claimed.length === 0) throw new NotClaimed();
      return id;
    });
  } catch (error) {
    if (error instanceof NotClaimed) return "changed";
    throw error;
  }
}

/**
 * Advances a connection's next_due_at (scheduler role; the only column it may
 * update on connection_state).
 */
export async function setConnectionNextDue(
  schedulerDb: Db | Transaction,
  connectionId: string,
  nextDueAt: Date,
): Promise<void> {
  await schedulerDb
    .update(schema.connectionState)
    .set({ nextDueAt })
    .where(eq(schema.connectionState.connectionId, connectionId));
}

/**
 * Upserts this process's liveness row (scheduler role; used by both worker
 * and scheduler processes). started_at is kept from the first heartbeat of
 * the worker_id; metadata replaces the previous value.
 */
export async function heartbeat(
  schedulerDb: Db | Transaction,
  workerId: string,
  role: "worker" | "scheduler",
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await schedulerDb
    .insert(schema.workerHeartbeats)
    .values({ workerId, role, metadata })
    .onConflictDoUpdate({
      target: schema.workerHeartbeats.workerId,
      set: { role, lastHeartbeatAt: new Date(), metadata },
    });
}

/** How long finished history is kept. Defaults: see DEFAULT_RETENTION. */
export interface RetentionPolicy {
  /** Succeeded jobs, by creation time. */
  succeededJobsDays: number;
  /** Failed and dead jobs (dead-letter inspection), by creation time. */
  failedJobsDays: number;
  /** Finished sync runs, by finish time; each connection's latest is kept. */
  syncRunsDays: number;
  /** Maximum rows deleted per table per call. */
  batch: number;
}

export const DEFAULT_RETENTION: RetentionPolicy = {
  succeededJobsDays: 7,
  failedJobsDays: 30,
  syncRunsDays: 90,
  batch: 10_000,
};

/**
 * Deletes finished jobs and sync runs past their retention (scheduler role;
 * prune_history is SECURITY DEFINER, migration 0016). Returns the number of
 * rows deleted per table; a result equal to `batch` means more remain.
 */
export async function pruneHistory(
  schedulerDb: Db | Transaction,
  policy: RetentionPolicy = DEFAULT_RETENTION,
): Promise<{ jobsDeleted: number; syncRunsDeleted: number }> {
  const [row] = await schedulerDb.execute<{
    jobs_deleted: number;
    sync_runs_deleted: number;
  }>(
    sql`select * from prune_history(
          make_interval(days => ${policy.succeededJobsDays}),
          make_interval(days => ${policy.failedJobsDays}),
          make_interval(days => ${policy.syncRunsDays}),
          ${policy.batch}
        )`,
  );
  return {
    jobsDeleted: row?.jobs_deleted ?? 0,
    syncRunsDeleted: row?.sync_runs_deleted ?? 0,
  };
}
