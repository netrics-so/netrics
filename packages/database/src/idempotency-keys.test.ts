import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { Transaction } from "./context.js";
import {
  claimIdempotencyKey,
  IdempotencyKeyReusedError,
  pruneIdempotencyKeys,
  recordIdempotencyKey,
  requestFingerprint,
  type IdempotencyKeyInput,
} from "./idempotency-keys.js";
import { createDatabase, type Database } from "./index.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Idempotency keys under the unprivileged netrics_app role (#1363, #1370):
// RLS lets a user read, claim and learn about only their own keys, and a
// project create's key only within its workspace; the claim answers new,
// repeat or reused; the scheduler's prune deletes keys older than 24 hours.

let testDb: TestDatabase;
let owner: postgres.Sql;
let app: Database;
let scheduler: Database;
let alice: string;
let bob: string;
let workspaceA: string;
let workspaceB: string;

const FINGERPRINT = requestFingerprint({ name: "Acme" });
const OTHER_FINGERPRINT = requestFingerprint({ name: "Other" });

beforeAll(async () => {
  testDb = await createTestDatabase();
  owner = postgres(testDb.adminUrl, { max: 1, onnotice: () => undefined });
  app = createDatabase(testDb.appUrl, { max: 2 });
  const schedulerUrl = new URL(testDb.appUrl);
  schedulerUrl.username = "netrics_scheduler";
  schedulerUrl.password = "netrics_scheduler";
  scheduler = createDatabase(schedulerUrl.toString(), { max: 1 });
  const [a, b] = await owner`
    insert into users (email, display_name)
    values ('alice@example.com', 'Alice'), ('bob@example.com', 'Bob')
    returning id`;
  alice = a!.id as string;
  bob = b!.id as string;
  const [wa, wb] = await owner`
    insert into workspaces (name) values ('A'), ('B') returning id`;
  workspaceA = wa!.id as string;
  workspaceB = wb!.id as string;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

vi.setConfig({ testTimeout: 30_000 });

afterAll(async () => {
  await app?.$client.end({ timeout: 5 }).catch(() => undefined);
  await scheduler?.$client.end({ timeout: 5 }).catch(() => undefined);
  await owner?.end({ timeout: 5 }).catch(() => undefined);
  await testDb?.drop();
});

/** A netrics_app transaction with the given settings. */
function as<T>(
  context: { userId?: string; workspaceId?: string },
  run: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return app.transaction(async (tx) => {
    if (context.userId)
      await tx.execute(
        sql`select set_config('app.user_id', ${context.userId}, true)`,
      );
    if (context.workspaceId)
      await tx.execute(
        sql`select set_config('app.workspace_id', ${context.workspaceId}, true)`,
      );
    return run(tx);
  });
}

function workspaceKey(userId: string): IdempotencyKeyInput {
  return {
    key: randomUUID(),
    route: "workspaces.create",
    fingerprint: FINGERPRINT,
    userId,
    workspaceId: null,
  };
}

function projectKey(userId: string, workspaceId: string): IdempotencyKeyInput {
  return {
    key: randomUUID(),
    route: "projects.create",
    fingerprint: FINGERPRINT,
    userId,
    workspaceId,
  };
}

/** Waits (up to 10 s) until a session waits for an advisory lock. */
async function untilWaitingOnAdvisoryLock(): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    const [row] = await owner`
      select count(*)::int as waiting from pg_locks
      where locktype = 'advisory' and not granted`;
    if ((row!.waiting as number) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("no session waited for the key's lock");
}

const visibleKeys = (tx: Transaction) =>
  tx.execute<{ key: string }>(sql`select key from idempotency_keys`);

describe("requestFingerprint", () => {
  it("is the sha256 of the canonical body: key order does not matter, values do", () => {
    expect(requestFingerprint({ a: 1, b: { d: [1, 2], c: "x" } })).toBe(
      requestFingerprint({ b: { c: "x", d: [1, 2] }, a: 1 }),
    );
    expect(requestFingerprint({ a: 1 })).not.toBe(requestFingerprint({ a: 2 }));
    expect(requestFingerprint({ d: [1, 2] })).not.toBe(
      requestFingerprint({ d: [2, 1] }),
    );
    expect(requestFingerprint({ a: 1 })).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("claim and record", () => {
  it("answers new, then repeat with the resource for the same body, reused for another", async () => {
    const input = workspaceKey(alice);
    const resourceId = randomUUID();
    await as({ userId: alice }, async (tx) => {
      expect(await claimIdempotencyKey(tx, input)).toEqual({ kind: "new" });
      await recordIdempotencyKey(tx, { ...input, resourceId });
    });
    await as({ userId: alice }, async (tx) => {
      expect(await claimIdempotencyKey(tx, input)).toEqual({
        kind: "repeat",
        resourceId,
      });
      expect(
        await claimIdempotencyKey(tx, {
          ...input,
          fingerprint: OTHER_FINGERPRINT,
        }),
      ).toEqual({ kind: "reused" });
    });
  });

  it("a second claim of one key waits for the first transaction, then answers repeat", async () => {
    const input = projectKey(alice, workspaceA);
    const resourceId = randomUUID();
    let releaseFirst!: () => void;
    const firstHolds = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let claimed!: () => void;
    const firstClaimed = new Promise<void>((resolve) => {
      claimed = resolve;
    });
    const first = as({ userId: alice, workspaceId: workspaceA }, async (tx) => {
      const claim = await claimIdempotencyKey(tx, input);
      claimed();
      await firstHolds;
      await recordIdempotencyKey(tx, { ...input, resourceId });
      return claim;
    });
    await firstClaimed;
    let secondDone = false;
    const second = as(
      { userId: alice, workspaceId: workspaceA },
      async (tx) => {
        const claim = await claimIdempotencyKey(tx, input);
        secondDone = true;
        return claim;
      },
    );
    // The second is blocked on the key's lock while the first is open.
    await untilWaitingOnAdvisoryLock();
    expect(secondDone).toBe(false);
    releaseFirst();
    expect(await first).toEqual({ kind: "new" });
    expect(await second).toEqual({ kind: "repeat", resourceId });
  });

  it("refuses to record a key the user holds for the route in another workspace", async () => {
    const input = projectKey(alice, workspaceA);
    await as({ userId: alice, workspaceId: workspaceA }, (tx) =>
      recordIdempotencyKey(tx, { ...input, resourceId: randomUUID() }),
    );
    await expect(
      as({ userId: alice, workspaceId: workspaceB }, async (tx) => {
        // Not visible from B …
        expect(
          await claimIdempotencyKey(tx, { ...input, workspaceId: workspaceB }),
        ).toEqual({ kind: "new" });
        // … but the key is taken: nothing of this transaction commits.
        await recordIdempotencyKey(tx, {
          ...input,
          workspaceId: workspaceB,
          resourceId: randomUUID(),
        });
      }),
    ).rejects.toBeInstanceOf(IdempotencyKeyReusedError);
  });
});

describe("row-level security under netrics_app", () => {
  it("a user sees only its own workspace-less keys", async () => {
    const mine = workspaceKey(alice);
    await as({ userId: alice }, (tx) =>
      recordIdempotencyKey(tx, { ...mine, resourceId: randomUUID() }),
    );
    // Bob neither reads Alice's key nor learns of it through a claim.
    const bobSees = await as({ userId: bob }, visibleKeys);
    expect(bobSees.map((row) => row.key)).not.toContain(mine.key);
    expect(
      await as({ userId: bob }, (tx) =>
        claimIdempotencyKey(tx, { ...mine, userId: bob }),
      ),
    ).toEqual({ kind: "new" });
    // Without a user, or from a workspace context alone: nothing.
    expect(await as({}, visibleKeys)).toEqual([]);
    expect(await as({ workspaceId: workspaceA }, visibleKeys)).toEqual([]);
    // Alice sees it.
    const aliceSees = await as({ userId: alice }, visibleKeys);
    expect(aliceSees.map((row) => row.key)).toContain(mine.key);
    // Nobody writes a key in another user's name.
    await expect(
      as({ userId: bob }, (tx) =>
        recordIdempotencyKey(tx, {
          ...workspaceKey(alice),
          resourceId: randomUUID(),
        }),
      ),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  it("a workspace's keys are visible only under its workspace (and its user)", async () => {
    const inA = projectKey(alice, workspaceA);
    await as({ userId: alice, workspaceId: workspaceA }, (tx) =>
      recordIdempotencyKey(tx, { ...inA, resourceId: randomUUID() }),
    );
    const keys = async (context: { userId?: string; workspaceId?: string }) =>
      (await as(context, visibleKeys)).map((row) => row.key);
    expect(await keys({ userId: alice, workspaceId: workspaceA })).toContain(
      inA.key,
    );
    expect(
      await keys({ userId: alice, workspaceId: workspaceB }),
    ).not.toContain(inA.key);
    expect(await keys({ userId: alice })).not.toContain(inA.key);
    expect(await keys({ userId: bob, workspaceId: workspaceA })).not.toContain(
      inA.key,
    );
    expect(await keys({ workspaceId: workspaceA })).not.toContain(inA.key);
    // A key row for B is refused from A's context.
    await expect(
      as({ userId: alice, workspaceId: workspaceA }, (tx) =>
        recordIdempotencyKey(tx, {
          ...projectKey(alice, workspaceB),
          resourceId: randomUUID(),
        }),
      ),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  it("rows cannot be changed by netrics_app, and a delete reaches only the caller's own", async () => {
    await expect(
      as({ userId: alice }, (tx) =>
        tx.execute(
          sql`update idempotency_keys set resource_id = gen_random_uuid()`,
        ),
      ),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
    const alices = workspaceKey(alice);
    await as({ userId: alice }, (tx) =>
      recordIdempotencyKey(tx, { ...alices, resourceId: randomUUID() }),
    );
    // Bob deletes everything he can: nothing of Alice's.
    await as({ userId: bob, workspaceId: workspaceA }, (tx) =>
      tx.execute(sql`delete from idempotency_keys`),
    );
    const [{ n }] = (await owner`
      select count(*)::int as n from idempotency_keys
      where key = ${alices.key}`) as unknown as [{ n: number }];
    expect(n).toBe(1);
  });
});

describe("a key's 24 hours", () => {
  it("a 25-hour-old key is treated as new, and its row is replaced", async () => {
    for (const input of [workspaceKey(alice), projectKey(alice, workspaceA)]) {
      const context = {
        userId: alice,
        ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
      };
      const before = randomUUID();
      await as(context, (tx) =>
        recordIdempotencyKey(tx, { ...input, resourceId: before }),
      );
      await owner`
        update idempotency_keys set created_at = now() - interval '25 hours'
        where key = ${input.key}`;
      const after = randomUUID();
      await as(context, async (tx) => {
        expect(await claimIdempotencyKey(tx, input)).toEqual({ kind: "new" });
        await recordIdempotencyKey(tx, { ...input, resourceId: after });
      });
      await as(context, async (tx) => {
        expect(await claimIdempotencyKey(tx, input)).toEqual({
          kind: "repeat",
          resourceId: after,
        });
      });
    }
  });

  it("a 23-hour-old key still answers", async () => {
    const input = workspaceKey(alice);
    const resourceId = randomUUID();
    await as({ userId: alice }, (tx) =>
      recordIdempotencyKey(tx, { ...input, resourceId }),
    );
    await owner`
      update idempotency_keys set created_at = now() - interval '23 hours'
      where key = ${input.key}`;
    expect(
      await as({ userId: alice }, (tx) => claimIdempotencyKey(tx, input)),
    ).toEqual({ kind: "repeat", resourceId });
  });
});

describe("pruneIdempotencyKeys", () => {
  it("keys older than 24 hours are pruned; younger ones stay", async () => {
    const now = new Date("2031-03-15T12:00:00.000Z");
    const hour = 60 * 60 * 1000;
    const old = randomUUID();
    const young = randomUUID();
    await owner`
      insert into idempotency_keys
        (key, route, fingerprint, resource_id, user_id, workspace_id, created_at)
      values
        (${old}, 'workspaces.create', ${FINGERPRINT}, gen_random_uuid(), ${bob}, null,
         ${new Date(now.getTime() - 25 * hour).toISOString()}::timestamptz),
        (${young}, 'projects.create', ${FINGERPRINT}, gen_random_uuid(), ${bob}, ${workspaceB},
         ${new Date(now.getTime() - 23 * hour).toISOString()}::timestamptz)`;
    expect(await pruneIdempotencyKeys(scheduler, now)).toBeGreaterThanOrEqual(
      1,
    );
    const left = await owner`
      select key from idempotency_keys where key in (${old}, ${young})`;
    expect(left.map((row) => row.key)).toEqual([young]);
    await expect(
      app.execute(
        sql`select prune_idempotency_keys(now(), make_interval(hours => 24), 10)`,
      ),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
  });
});
