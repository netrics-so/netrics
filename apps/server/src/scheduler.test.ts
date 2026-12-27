import { createHash } from "node:crypto";

import { eq } from "drizzle-orm";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createDatabase,
  createRawSqlClient,
  createWorkspace,
  DEFAULT_RETENTION,
  insertConnection,
  schema,
  withWorkspace,
  type Database,
  type Sql,
} from "@netrics/database";

import { createScheduler, runSchedulerTick } from "./scheduler.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

function schedulerUrlOf(testDb: TestDatabase): string {
  const url = new URL(testDb.adminUrl);
  url.username = "netrics_scheduler";
  url.password = "netrics_scheduler";
  return url.toString();
}

async function waitFor(
  check: () => Promise<boolean>,
  timeoutMs = 10_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await check()) {
      return;
    }
    if (Date.now() > deadline) {
      throw new Error("waitFor timed out");
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

let testDb: TestDatabase;
let appDb: Database;
let schedulerDb: Database;
let schedulerRaw: Sql;
let workspaceId: string;
let connDue: string;
let connAuthFailed: string;
let connFuture: string;

const PAST = new Date("2026-09-26T10:00:00Z");
const FUTURE = new Date("2999-01-01T00:00:00Z");

beforeAll(async () => {
  testDb = await createTestDatabase();
  appDb = createDatabase(testDb.appUrl);
  schedulerDb = createDatabase(schedulerUrlOf(testDb));
  schedulerRaw = createRawSqlClient(schedulerUrlOf(testDb), { max: 2 });

  const [user] = await appDb
    .insert(schema.users)
    .values({ email: "scheduler@example.com", displayName: "Owner" })
    .returning({ id: schema.users.id });
  workspaceId = await createWorkspace(appDb, {
    name: "Scheduler WS",
    ownerUserId: user!.id,
  });
  // The demo connector's catalog row exists already (test-db runs the
  // catalog sync like `migrate`).

  [connDue, connAuthFailed, connFuture] = await withWorkspace(
    appDb,
    { workspaceId },
    (tx) =>
      tx
        .insert(schema.connections)
        .values([
          { workspaceId, connectorId: "demo", name: "due" },
          { workspaceId, connectorId: "demo", name: "auth failed" },
          { workspaceId, connectorId: "demo", name: "future" },
        ])
        .returning({ id: schema.connections.id })
        .then((rows) => rows.map((row) => row.id)),
  );
  await withWorkspace(appDb, { workspaceId }, (tx) =>
    tx.insert(schema.connectionState).values([
      // poll interval denormalized from the manifest (120s).
      {
        connectionId: connDue!,
        workspaceId,
        nextDueAt: PAST,
        pollIntervalSeconds: 120,
      },
      {
        connectionId: connAuthFailed!,
        workspaceId,
        nextDueAt: PAST,
        authState: "auth_failed",
      },
      { connectionId: connFuture!, workspaceId, nextDueAt: FUTURE },
    ]),
  );
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await schedulerRaw.end({ timeout: 5 }).catch(() => undefined);
});

describe("runSchedulerTick", () => {
  it("enqueues due syncs, advances next_due_at, skips auth_failed", async () => {
    const now = new Date("2026-09-26T12:34:56.789Z");
    const result = await runSchedulerTick(schedulerDb, now);
    expect(result).toEqual({
      ran: true,
      scanned: 2,
      enqueued: 1,
      skippedAuthFailed: 1,
      skippedNeedsReauthorization: 0,
    });

    const jobs = await schedulerRaw`
      select kind, workspace_id, connection_id, status, payload, idempotency_key
      from jobs
    `;
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "connection.sync",
      workspace_id: workspaceId,
      connection_id: connDue,
      status: "pending",
      // One job per due slot: keyed by the next_due_at being planned.
      idempotency_key: `sync:${connDue}:${PAST.toISOString()}`,
    });
    expect(jobs[0]!.payload).toEqual({
      workspace_id: workspaceId,
      connection_id: connDue,
    });

    // next_due_at advanced by the connection's poll interval; auth_failed and
    // future rows untouched.
    const states = await schedulerRaw`
      select connection_id, next_due_at from connection_state order by connection_id
    `;
    const byId = new Map(
      states.map((row) => [row.connection_id as string, row]),
    );
    // Raw timestamptz strings lose sub-second fidelity through Date.parse;
    // compare with 1s slack.
    expect(
      Math.abs(
        Date.parse(byId.get(connDue)!.next_due_at as string) -
          (now.getTime() + 120_000),
      ),
    ).toBeLessThan(1000);
    expect(Date.parse(byId.get(connAuthFailed)!.next_due_at as string)).toBe(
      PAST.getTime(),
    );
    expect(Date.parse(byId.get(connFuture)!.next_due_at as string)).toBe(
      FUTURE.getTime(),
    );
  });

  it("does not duplicate on a second tick, even when next_due_at is reset", async () => {
    const now = new Date("2026-09-26T12:34:56.789Z");
    // connDue was advanced past `now`; only the auth_failed row is still due.
    const second = await runSchedulerTick(schedulerDb, now);
    expect(second).toEqual({
      ran: true,
      scanned: 1,
      enqueued: 0,
      skippedAuthFailed: 1,
      skippedNeedsReauthorization: 0,
    });

    // Crash-window replay: the same due slot is planned again and dedupes.
    await schedulerRaw`
      update connection_state set next_due_at = ${PAST.toISOString()}::timestamptz
      where connection_id = ${connDue}
    `;
    const third = await runSchedulerTick(schedulerDb, now);
    expect(third).toEqual({
      ran: true,
      scanned: 2,
      enqueued: 0,
      skippedAuthFailed: 1,
      skippedNeedsReauthorization: 0,
    });

    const jobs = await schedulerRaw`select id from jobs`;
    expect(jobs).toHaveLength(1);
  });
});

describe("needs_reauthorization (ADR 0012)", () => {
  it("skips a connection whose OAuth grant needs reauthorization", async () => {
    const [conn] = await withWorkspace(appDb, { workspaceId }, (tx) =>
      tx
        .insert(schema.connections)
        .values({ workspaceId, connectorId: "demo", name: "revoked grant" })
        .returning({ id: schema.connections.id }),
    );
    await withWorkspace(appDb, { workspaceId }, (tx) =>
      tx.insert(schema.connectionState).values({
        connectionId: conn!.id,
        workspaceId,
        nextDueAt: PAST,
        authState: "needs_reauthorization",
        authReason: "invalid_grant",
      }),
    );

    const result = await runSchedulerTick(
      schedulerDb,
      new Date("2026-09-26T12:40:00Z"),
    );
    expect(result.skippedNeedsReauthorization).toBe(1);
    expect(
      await schedulerRaw`select id from jobs where connection_id = ${conn!.id}`,
    ).toHaveLength(0);
    const [state] = await schedulerRaw`
      select next_due_at from connection_state where connection_id = ${conn!.id}
    `;
    expect(Date.parse(state!.next_due_at as string)).toBe(PAST.getTime());

    // Reauthorized: the connection is planned again.
    await withWorkspace(appDb, { workspaceId }, (tx) =>
      tx
        .update(schema.connectionState)
        .set({ authState: "ok", authReason: null })
        .where(eq(schema.connectionState.connectionId, conn!.id)),
    );
    const after = await runSchedulerTick(
      schedulerDb,
      new Date("2026-09-26T12:41:00Z"),
    );
    expect(after.skippedNeedsReauthorization).toBe(0);
    expect(
      await schedulerRaw`select id from jobs where connection_id = ${conn!.id}`,
    ).toHaveLength(1);
  });
});

describe("poll interval", () => {
  it("plans one sync per interval, never more than one waiting", async () => {
    // Fresh 5-minute connection, due at the start of the hour.
    const start = new Date("2026-09-27T08:00:00Z");
    const [conn] = await withWorkspace(appDb, { workspaceId }, (tx) =>
      tx
        .insert(schema.connections)
        .values({ workspaceId, connectorId: "demo", name: "every 5 min" })
        .returning({ id: schema.connections.id }),
    );
    await withWorkspace(appDb, { workspaceId }, (tx) =>
      tx.insert(schema.connectionState).values({
        connectionId: conn!.id,
        workspaceId,
        nextDueAt: start,
        pollIntervalSeconds: 300,
      }),
    );
    const syncsFor = () => schedulerRaw`
      select status from jobs where connection_id = ${conn!.id}
    `;

    // Workers keep up: each planned sync completes before the next tick.
    for (let minute = 0; minute < 60; minute += 5) {
      await runSchedulerTick(
        schedulerDb,
        new Date(start.getTime() + minute * 60_000),
      );
      await schedulerRaw`
        update jobs set status = 'succeeded'
        where connection_id = ${conn!.id} and status = 'pending'
      `;
    }
    expect(await syncsFor()).toHaveLength(12);

    // Workers are down for an hour: syncs coalesce into a single waiting job.
    const later = start.getTime() + 60 * 60_000;
    for (let minute = 0; minute < 60; minute += 5) {
      await runSchedulerTick(schedulerDb, new Date(later + minute * 60_000));
    }
    const statuses = (await syncsFor()).map((row) => row.status);
    expect(statuses.filter((status) => status === "pending")).toHaveLength(1);
    expect(statuses).toHaveLength(13);
  });
});

describe("scheduler mutual exclusion", () => {
  it("skips a tick while another instance holds the tick lock", async () => {
    const other = createRawSqlClient(schedulerUrlOf(testDb), { max: 1 });
    try {
      await other.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(hashtext('netrics.scheduler'))`;
        const blocked = await runSchedulerTick(schedulerDb);
        expect(blocked).toEqual({
          ran: false,
          scanned: 0,
          enqueued: 0,
          skippedAuthFailed: 0,
          skippedNeedsReauthorization: 0,
        });
      });
      // The lock ends with the other transaction; no process has to die.
      expect((await runSchedulerTick(schedulerDb)).ran).toBe(true);
    } finally {
      await other.end({ timeout: 5 }).catch(() => undefined);
    }
  });
});

describe("createScheduler loop", () => {
  it("heartbeats and ticks until stopped", async () => {
    const scheduler = createScheduler({
      schedulerDb,
      pollMs: 50,
      schedulerId: "scheduler-test",
    });
    scheduler.start();
    try {
      await waitFor(async () => {
        const rows = await schedulerRaw`
          select role from worker_heartbeats where worker_id = 'scheduler-test'
        `;
        return rows.length === 1 && rows[0]!.role === "scheduler";
      });
    } finally {
      await scheduler.stop();
    }
  });

  it("prunes finished history and OAuth authorizations", async () => {
    const admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
    try {
      const [old] = await admin`
        insert into jobs (kind, status, created_at)
        values ('maintenance.test', 'succeeded', now() - interval '30 days')
        returning id`;
      // An authorization nobody completed (ADR 0012: 10 minutes, then gone).
      const [expired] = await admin`
        insert into oauth_authorizations
          (workspace_id, user_id, provider, connector_id, purpose,
           return_path, state_hash, nonce, code_verifier_encrypted, expires_at)
        select ${workspaceId}, id, 'google', 'demo', 'connect', '/', 'h', 'n',
               '\\x00'::bytea, now() - interval '1 minute'
        from users limit 1
        returning id`;
      const scheduler = createScheduler({
        schedulerDb,
        pollMs: 50,
        schedulerId: "scheduler-prune-test",
      });
      scheduler.start();
      try {
        await waitFor(async () => {
          const jobs = await admin`select 1 from jobs where id = ${old!.id}`;
          const authorizations = await admin`
            select 1 from oauth_authorizations where id = ${expired!.id}`;
          return jobs.length === 0 && authorizations.length === 0;
        });
      } finally {
        await scheduler.stop();
      }
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  });

  it("drains dataset history beyond one batch per maintenance window", async () => {
    // Released dataset storage no longer counts toward the workspace quota,
    // so one bounded batch an hour would let it accumulate unseen.
    const admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
    try {
      const [stage] = await admin`
        insert into data_connector_stages (workspace_id, connection_id,
          connector_id, key, dataset_key, schema_version, metadata, digest,
          byte_size, source_collected_at, expires_at)
        values (${workspaceId}, ${connFuture}, 'demo', 'drain', 'orders', 1,
          '{}'::jsonb, 'd', 0, now(), now() - interval '1 minute')
        returning id`;
      await admin`
        insert into data_connector_stage_pages
          (stage_id, workspace_id, page_key, payload, digest)
        select ${stage!.id}, ${workspaceId}, 'p' || i, '{}'::jsonb, 'd'
        from generate_series(1, 25) i`;
      const scheduler = createScheduler({
        schedulerDb,
        pollMs: 50,
        schedulerId: "scheduler-dataset-drain-test",
        retention: { ...DEFAULT_RETENTION, batch: 2 },
      });
      scheduler.start();
      try {
        await waitFor(async () => {
          const rows = await admin`
            select 1 from data_connector_stages where id = ${stage!.id}`;
          return rows.length === 0;
        });
      } finally {
        await scheduler.stop();
      }
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  });

  it("runs the rest of the hour's maintenance when the drain fails, and retries the drain (#517)", async () => {
    const now = new Date("2031-03-15T12:00:00.000Z");
    const admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
    const lines: string[] = [];
    const logger = pino(
      { level: "error" },
      { write: (line: string) => void lines.push(line) },
    );
    try {
      const [stage] = await admin`
        insert into data_connector_stages (workspace_id, connection_id,
          connector_id, key, dataset_key, schema_version, metadata, digest,
          byte_size, source_collected_at, expires_at)
        values (${workspaceId}, ${connFuture}, 'demo', 'drain-fails', 'orders', 1,
          '{}'::jsonb, 'd', 0, now(), now() - interval '1 minute')
        returning id`;
      await admin`
        insert into data_connector_stage_pages
          (stage_id, workspace_id, page_key, payload, digest)
        values (${stage!.id}, ${workspaceId}, 'p1', '{}'::jsonb, 'd')`;
      const [old] = await admin`
        insert into audit_events (workspace_id, action, created_at)
        values (${workspaceId}, 'auth.login', '2030-03-01T00:00:00Z')
        returning id`;
      // Every dataset prune call fails until the trigger is dropped.
      await admin.unsafe(`
        create function scheduler_test_refuse() returns trigger
        language plpgsql as $$ begin raise exception 'prune refused'; end $$;
        create trigger scheduler_test_refuse before delete on data_connector_stage_pages
        for each statement execute function scheduler_test_refuse();`);
      const scheduler = createScheduler({
        schedulerDb,
        pollMs: 50,
        schedulerId: "scheduler-drain-failure-test",
        now: () => now,
        logger,
      });
      scheduler.start();
      try {
        // The hourly window continues after the failed drain.
        await waitFor(async () => {
          const rows = await admin`
            select 1 from audit_events where id = ${old!.id}`;
          return rows.length === 0;
        }, 3_000);
        expect(
          lines.some((line) => {
            const entry = JSON.parse(line) as Record<string, unknown>;
            return (
              entry.msg === "maintenance task failed" &&
              entry.task === "dataset_history"
            );
          }),
        ).toBe(true);
        // The failed drain is retried on a later tick, within the same hour.
        await admin.unsafe(`
          drop trigger scheduler_test_refuse on data_connector_stage_pages;
          drop function scheduler_test_refuse();`);
        await waitFor(async () => {
          const rows = await admin`
            select 1 from data_connector_stages where id = ${stage!.id}`;
          return rows.length === 0;
        });
      } finally {
        await scheduler.stop();
      }
    } finally {
      await admin.unsafe(`
        drop trigger if exists scheduler_test_refuse on data_connector_stage_pages;
        drop function if exists scheduler_test_refuse();`);
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  });

  it("prunes audit events older than 12 months by its clock (#163)", async () => {
    const now = new Date("2031-03-15T12:00:00.000Z");
    const admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
    try {
      const [old] = await admin`
        insert into audit_events (workspace_id, action, created_at)
        values (${workspaceId}, 'auth.login', '2030-03-01T00:00:00Z')
        returning id`;
      const [recent] = await admin`
        insert into audit_events (workspace_id, action, created_at)
        values (${workspaceId}, 'auth.login', '2030-04-01T00:00:00Z')
        returning id`;
      const scheduler = createScheduler({
        schedulerDb,
        pollMs: 50,
        schedulerId: "scheduler-audit-prune-test",
        now: () => now,
      });
      scheduler.start();
      try {
        await waitFor(async () => {
          const rows = await admin`
            select 1 from audit_events where id = ${old!.id}`;
          return rows.length === 0;
        });
      } finally {
        await scheduler.stop();
      }
      const kept = await admin`
        select 1 from audit_events where id = ${recent!.id}`;
      expect(kept).toHaveLength(1);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  });

  it("prunes confirmation mail records older than 24 hours and logs their count", async () => {
    const now = new Date("2031-03-15T12:00:00.000Z");
    const admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
    const lines: string[] = [];
    const logger = pino(
      { level: "info" },
      { write: (line: string) => void lines.push(line) },
    );
    try {
      const [user] = await admin`
        select id from users where email = 'scheduler@example.com'`;
      const [old] = await admin`
        insert into email_confirmation_sends
          (user_id, kind, client_address, created_at)
        values (${user!.id as string}, 'send', '192.0.2.9',
                '2031-03-14T11:00:00Z')
        returning id`;
      const [recent] = await admin`
        insert into email_confirmation_sends
          (user_id, kind, client_address, created_at)
        values (${user!.id as string}, 'send', '192.0.2.9',
                '2031-03-14T13:00:00Z')
        returning id`;
      const scheduler = createScheduler({
        schedulerDb,
        pollMs: 50,
        schedulerId: "scheduler-email-sends-prune-test",
        now: () => now,
        logger,
      });
      scheduler.start();
      try {
        await waitFor(async () =>
          lines.some((line) => line.includes('"pruned security records"')),
        );
      } finally {
        await scheduler.stop();
      }
      const line = lines.find((l) => l.includes('"pruned security records"'));
      expect(JSON.parse(line!)).toMatchObject({ emailSendsDeleted: 1 });
      expect(line).not.toContain("192.0.2.9");
      const rows = await admin`
        select id from email_confirmation_sends
        where id in (${old!.id as string}, ${recent!.id as string})`;
      expect(rows.map((row) => row.id)).toEqual([recent!.id]);
    } finally {
      await admin`delete from email_confirmation_sends`;
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  });

  it("prunes idempotency keys older than 24 hours and logs only their count", async () => {
    const now = new Date("2031-03-15T12:00:00.000Z");
    const admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
    const lines: string[] = [];
    const logger = pino(
      { level: "info" },
      { write: (line: string) => void lines.push(line) },
    );
    const oldKey = "6a1f3a52-3c55-4bd1-9a3c-0b7f6f0e2a11";
    const recentKey = "8d0e6a3b-55a1-4c6e-8f3e-2b9c1d4e5f60";
    const fingerprint = "a".repeat(64);
    try {
      const [user] = await admin`
        select id from users where email = 'scheduler@example.com'`;
      await admin`
        insert into idempotency_keys
          (key, route, fingerprint, resource_id, user_id, workspace_id, created_at)
        values
          (${oldKey}, 'workspaces.create', ${fingerprint}, gen_random_uuid(),
           ${user!.id as string}, null, '2031-03-14T11:00:00Z'),
          (${recentKey}, 'projects.create', ${fingerprint}, gen_random_uuid(),
           ${user!.id as string}, ${workspaceId}, '2031-03-14T13:00:00Z')`;
      const scheduler = createScheduler({
        schedulerDb,
        pollMs: 50,
        schedulerId: "scheduler-idempotency-prune-test",
        now: () => now,
        logger,
      });
      scheduler.start();
      try {
        await waitFor(async () =>
          lines.some((line) => line.includes('"pruned idempotency keys"')),
        );
      } finally {
        await scheduler.stop();
      }
      const line = lines.find((l) => l.includes('"pruned idempotency keys"'));
      expect(JSON.parse(line!)).toMatchObject({ idempotencyKeysDeleted: 1 });
      expect(line).not.toContain(oldKey);
      const rows = await admin`
        select key from idempotency_keys
        where key in (${oldKey}, ${recentKey})`;
      expect(rows.map((row) => row.key)).toEqual([recentKey]);
    } finally {
      await admin`delete from idempotency_keys`;
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  });

  it("prunes review text older than 90 days by its clock (ADR 0019 §11)", async () => {
    const now = new Date("2031-03-15T12:00:00.000Z");
    const admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
    try {
      await admin`
        insert into app_reviews (connection_id, workspace_id,
          provider_review_id, resource_id, rating, body, created_at)
        values
          (${connFuture!}, ${workspaceId}, 'old', '1', 4, 'Old text',
           '2030-12-01T00:00:00Z'),
          (${connFuture!}, ${workspaceId}, 'recent', '1', 4, 'Recent text',
           '2031-03-01T00:00:00Z')`;
      const scheduler = createScheduler({
        schedulerDb,
        pollMs: 50,
        schedulerId: "scheduler-review-prune-test",
        now: () => now,
      });
      scheduler.start();
      try {
        await waitFor(async () => {
          const rows = await admin`
            select 1 from app_reviews where provider_review_id = 'old'`;
          return rows.length === 0;
        });
      } finally {
        await scheduler.stop();
      }
      const kept = await admin`
        select 1 from app_reviews where provider_review_id = 'recent'`;
      expect(kept).toHaveLength(1);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  });

  it("prunes item images unseen for longer than the grace period, and orphans older than an hour (#809)", async () => {
    const now = new Date("2031-03-15T12:00:00.000Z");
    const hours = (n: number) => new Date(now.getTime() - n * 3_600_000);
    const admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
    try {
      const image = async (label: string, createdAt: Date) => {
        const content = Buffer.from(`item image ${label}`);
        const [row] = await admin`
          insert into workspace_images (workspace_id, name, content_type,
            bytes, width, height, sha256, content, origin, created_at)
          values (${workspaceId}, 'item', 'image/png', ${content.length}, 1, 1,
            ${createHash("sha256").update(content).digest("hex")}, ${content},
            'custom_api', ${createdAt})
          returning id`;
        return row!.id as string;
      };
      const lookup = (imageId: string, seenAt: Date) => admin`
        insert into custom_api_item_images (workspace_id, url_sha256,
          image_id, last_seen_at)
        values (${workspaceId},
          ${createHash("sha256").update(imageId).digest("hex")}, ${imageId},
          ${seenAt})`;
      // A: seen 8 days ago; B: seen now; C: an orphan from a race, 2 h old;
      // D: an orphan 30 minutes old (its lookup upsert may be in flight).
      const a = await image("a", hours(24 * 10));
      const b = await image("b", hours(24 * 10));
      const c = await image("c", hours(2));
      const d = await image("d", hours(0.5));
      await lookup(a, hours(24 * 8));
      await lookup(b, now);
      const scheduler = createScheduler({
        schedulerDb,
        pollMs: 50,
        schedulerId: "scheduler-item-images-prune-test",
        now: () => now,
      });
      scheduler.start();
      try {
        await waitFor(async () => {
          const rows = await admin`
            select 1 from workspace_images where id in ${admin([a, c])}`;
          return rows.length === 0;
        });
      } finally {
        await scheduler.stop();
      }
      const kept = await admin`
        select id from workspace_images
        where workspace_id = ${workspaceId} and origin = 'custom_api'`;
      expect(kept.map((row) => row.id as string).sort()).toEqual([b, d].sort());
      const lookups = await admin`
        select image_id from custom_api_item_images
        where workspace_id = ${workspaceId}`;
      expect(lookups.map((row) => row.image_id as string)).toEqual([b]);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  });

  it("never plans a sync for a draft and prunes stale drafts during maintenance (#806)", async () => {
    const admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
    try {
      const draftId = await withWorkspace(appDb, { workspaceId }, (tx) =>
        insertConnection(tx, {
          id: crypto.randomUUID(),
          workspaceId,
          connectorId: "custom-api",
          name: "builder draft",
          config: {},
          credentialsEncrypted: null,
          projectId: null,
          pollIntervalSeconds: 60,
          status: "draft",
        }).then((connection) => connection.row.id),
      );
      const tick = await runSchedulerTick(schedulerDb, new Date());
      expect(tick.ran).toBe(true);
      const jobs = await admin`
        select 1 from jobs where connection_id = ${draftId}`;
      expect(jobs).toHaveLength(0);

      const now = new Date(Date.now() + 25 * 60 * 60 * 1000);
      const scheduler = createScheduler({
        schedulerDb,
        pollMs: 50,
        schedulerId: "scheduler-draft-prune-test",
        now: () => now,
      });
      scheduler.start();
      try {
        await waitFor(async () => {
          const rows = await admin`
            select 1 from connections where id = ${draftId}`;
          return rows.length === 0;
        });
      } finally {
        await scheduler.stop();
      }
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  });
});
