import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDatabase,
  createRawSqlClient,
  createWorkspace,
  schema,
  type Database,
  type Sql,
} from "@netrics/database";
import { createDefaultRegistry } from "../connectors.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
  type TestDatabase,
} from "../test-db.js";
import {
  createStoreTemplateService,
  INSTALL_LOCK,
  INSTALL_LOCK_TIMEOUT_MS,
} from "./store-template-service.js";
import { createStoreTemplateUpdateService } from "./store-template-updates.js";
import {
  storeTemplate,
  type StoreTemplateDefinition,
} from "./store-template.js";

/**
 * The install lock (#604): installs run one at a time, but the lock blocks
 * nothing else, and a wait for it is bounded. Applies queue behind a lock
 * of their own (#1322), which installs never wait for. A second session
 * holds the lock in the install's own mode, as a running install in
 * another workspace does (or the applies' lock, as an apply does).
 */
/** What an apply holds while it runs, as another workspace's apply does. */
const APPLY_LOCK_SQL =
  "lock table data_template_updates in share update exclusive mode";
let test: TestDatabase, db: Database, owner: Sql, holder: Sql, userId: string;
const registry = createDefaultRegistry();
/** The same template under a newer version: an update with no choices. */
/** A newer version that renames the models' first measures. */
const next: StoreTemplateDefinition = {
  version: storeTemplate.version + 1,
  keys: (inputs) => storeTemplate.keys(inputs),
  build: (key, inputs, ids) => {
    const record = storeTemplate.build(key, inputs, ids);
    if (record.kind !== "model") return record;
    const definition = structuredClone(record.definition);
    const [measure] = definition.measures;
    if (measure) measure.name = `${measure.name} (next)`;
    return { ...record, definition };
  },
};

beforeAll(async () => {
  test = await createTestDatabase();
  db = createDatabase(test.appUrl, { max: 4 });
  owner = createRawSqlClient(test.adminUrl, { max: 1 });
  holder = createRawSqlClient(test.appUrl, { max: 1 });
  const [user] = await db
    .insert(schema.users)
    .values({ email: "install-lock@example.test", displayName: "Owner" })
    .returning();
  userId = user!.id;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);
afterAll(async () => {
  await db?.$client.end({ timeout: 5 });
  await owner?.end({ timeout: 5 });
  await holder?.end({ timeout: 5 });
});

async function workspace() {
  const id = await createWorkspace(db, {
    name: "Stores " + randomUUID().slice(0, 8),
    ownerUserId: userId,
  });
  const connections: string[] = [];
  for (const connectorId of ["app-store-connect", "google-play"]) {
    const [row] = await owner<{ id: string }[]>`
      insert into connections(workspace_id,connector_id,name,setup_pending)
      values (${id},${connectorId},${connectorId},false) returning id`;
    connections.push(row!.id);
  }
  return { id, connections };
}
const actor = (workspaceId: string) => ({
  workspaceId,
  callerId: userId,
  locale: "en" as const,
});
const install = (
  w: { id: string; connections: string[] },
  options: { installLockTimeoutMs?: number } = {},
) =>
  createStoreTemplateService({ db, registry, ...options }).install(
    actor(w.id),
    {
      requestId: randomUUID(),
      name: "App portfolio",
      connections: w.connections,
      groups: [],
    },
  );

/**
 * Runs `during` while another session holds the install lock: until
 * `during` settles, or for `holdMs` once given, as an install of that
 * length in another workspace does.
 */
async function whileLocked<T>(
  during: () => Promise<T>,
  holdMs?: number,
  /** Another lock: an apply's (#1322). */
  lock = `lock table data_template_installs in ${INSTALL_LOCK.mode} mode`,
): Promise<T> {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  if (holdMs !== undefined) setTimeout(() => release(), holdMs);
  let locked!: () => void;
  const holding = new Promise<void>((resolve) => (locked = resolve));
  const held = holder.begin(async (tx) => {
    await tx.unsafe(lock);
    locked();
    await released;
  });
  await holding;
  try {
    return await during();
  } finally {
    release();
    await held;
  }
}

describe("the store-template install lock (#604)", () => {
  it("lets an update apply in another workspace run while an install holds it", async () => {
    const w = await workspace();
    const { requestId } = await (async () => {
      const requestId = randomUUID();
      await createStoreTemplateService({ db, registry }).install(actor(w.id), {
        requestId,
        name: "App portfolio",
        connections: w.connections,
        groups: [],
      });
      return { requestId };
    })();
    const updates = createStoreTemplateUpdateService({
      db,
      registry,
      template: next,
    });
    const plan = await updates.plan(actor(w.id), requestId);
    const started = Date.now();
    // Before: SHARE ROW EXCLUSIVE made the apply's write to
    // data_template_installs wait for the install to commit.
    const applied = await whileLocked(() =>
      Promise.race([
        updates
          .apply(actor(w.id), requestId, { basis: plan.basis, decisions: [] })
          .then(() => "applied"),
        new Promise((resolve) => setTimeout(() => resolve("waited"), 5_000)),
      ]),
    );
    expect(applied).toBe("applied");
    expect(Date.now() - started).toBeLessThan(5_000);
    const [row] = await owner<{ version: number }[]>`
      select template_version as version from data_template_installs
      where workspace_id = ${w.id} and request_id = ${requestId}`;
    expect(row!.version).toBe(next.version);
  }, 30_000);

  it("makes an apply wait its turn behind an apply of another workspace (#1322)", async () => {
    const w = await workspace();
    const requestId = randomUUID();
    await createStoreTemplateService({ db, registry }).install(actor(w.id), {
      requestId,
      name: "App portfolio",
      connections: w.connections,
      groups: [],
    });
    const updates = createStoreTemplateUpdateService({
      db,
      registry,
      template: next,
    });
    const plan = await updates.plan(actor(w.id), requestId);
    // Applies that ran together cancelled each other under SSI until
    // their retries ran out: they queue instead.
    const holdMs = 2_000;
    const started = Date.now();
    const applied = await whileLocked(
      () =>
        updates
          .apply(actor(w.id), requestId, { basis: plan.basis, decisions: [] })
          .then(() => "applied"),
      holdMs,
      APPLY_LOCK_SQL,
    );
    expect(applied).toBe("applied");
    expect(Date.now() - started).toBeGreaterThanOrEqual(holdMs);
  }, 30_000);

  it("lets an install run while an apply holds the applies' lock (#1322)", async () => {
    const w = await workspace();
    // The lock is held until the install settles: an install that waited
    // for it would never finish (and the test would time out).
    const result = await whileLocked(
      () => install(w),
      undefined,
      APPLY_LOCK_SQL,
    );
    expect(result).toMatchObject({ dashboardId: expect.any(String) });
  }, 60_000);

  it("lets another workspace's apply run while an apply waits for its own install's lock (#1322)", async () => {
    // Two installs at the template's last version, each with an update.
    const installed = async () => {
      const w = await workspace();
      const requestId = randomUUID();
      await createStoreTemplateService({ db, registry }).install(actor(w.id), {
        requestId,
        name: "App portfolio",
        connections: w.connections,
        groups: [],
      });
      return { w, requestId };
    };
    const a = await installed(),
      b = await installed();
    const updates = createStoreTemplateUpdateService({
      db,
      registry,
      template: next,
    });
    const planA = await updates.plan(actor(a.w.id), a.requestId),
      planB = await updates.plan(actor(b.w.id), b.requestId);
    // Workspace A's install is busy (a publish step, a products change, a
    // copy: whatever holds the install's lock), until B's apply answered.
    let settledA = false;
    const { first } = await whileLocked(
      async () => {
        const first = updates
          .apply(actor(a.w.id), a.requestId, {
            basis: planA.basis,
            decisions: [],
          })
          .finally(() => (settledA = true));
        const second = await updates
          .apply(actor(b.w.id), b.requestId, {
            basis: planB.basis,
            decisions: [],
          })
          .then(() => "applied");
        // B applied while A still waited for its install.
        expect(second).toBe("applied");
        expect(settledA).toBe(false);
        // Wrapped: A's apply goes on once the lock is released.
        return { first };
      },
      undefined,
      `select pg_advisory_xact_lock(hashtext('netrics.store_template'),
        hashtext('${a.w.id}:${a.requestId}'))`,
    );
    expect((await first).id).toEqual(expect.any(String));
  }, 120_000);

  it("waits its turn behind an install that runs longer than a few seconds (#660)", async () => {
    // An install was ~1,100 statements in one transaction (~320 since
    // #668): ~0.7 s on CI, 3-7.5 s against a busy local Docker Postgres,
    // and a slow database can still take longer. Before #660 a waiter gave up
    // after 2 s, queued again at the back twice, and answered 409
    // version_conflict after ~6 s while the install ahead still ran.
    const w = await workspace();
    const holdMs = 7_000;
    expect(holdMs).toBeLessThan(INSTALL_LOCK_TIMEOUT_MS);
    const started = Date.now();
    const result = await whileLocked(() => install(w), holdMs);
    expect(Date.now() - started).toBeGreaterThanOrEqual(holdMs);
    expect(result).toMatchObject({ dashboardId: expect.any(String) });
  }, 60_000);

  it("answers 409 version_conflict when the lock stays held, after one bounded wait", async () => {
    const w = await workspace();
    const timeoutMs = 1_500;
    const started = Date.now();
    const error = await whileLocked(() =>
      install(w, { installLockTimeoutMs: timeoutMs }).then(
        () => null,
        (caught: unknown) => caught,
      ),
    );
    const elapsed = Date.now() - started;
    expect(error).toMatchObject({ code: "version_conflict", status: 409 });
    // One wait: a retry would give up the waiter's place in the lock queue
    // to installs that came later, and wait the timeout again.
    expect(elapsed).toBeGreaterThanOrEqual(timeoutMs);
    expect(elapsed).toBeLessThan(2 * timeoutMs);
    // Nothing was installed, and the workspace installs once the lock is free.
    await expect(install(w)).resolves.toMatchObject({
      dashboardId: expect.any(String),
    });
  }, 30_000);
});
