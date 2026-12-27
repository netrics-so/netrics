import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createDatabase,
  createRawSqlClient,
  createWorkspace,
  schema,
  type Database,
  type SerializationRetryOptions,
  type Sql,
} from "@netrics/database";
import {
  developerProductsRequestSchema,
  type StoreTemplatePlan,
} from "@netrics/contracts";

/**
 * Template updates applied in different workspaces at once (#1322): a
 * serialization failure is never retried here, so an apply that SSI
 * cancels because another tenant's apply ran beside it fails the test
 * instead of being retried away. Under load such cancellations used to
 * repeat until the retry budget ran out, and the apply answered 409
 * version_conflict with no concurrent change of its own.
 */
vi.mock("@netrics/database", async (original) => {
  const actual = await original<typeof import("@netrics/database")>();
  return {
    ...actual,
    retryOnSerializationFailure: <T>(
      attempt: (index: number) => Promise<T>,
      options: SerializationRetryOptions = {},
    ) =>
      actual.retryOnSerializationFailure(attempt, {
        ...options,
        retryable: (error, index) =>
          !actual.isSerializationFailure(error) &&
          (options.retryable?.(error, index) ?? false),
      }),
  };
});

import { createDefaultRegistry } from "../connectors.js";
import { syncCatalog } from "../sync/catalog.js";
import {
  createTestDatabase,
  TEST_DATABASE_DROP_TIMEOUT_MS,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
  type TestDatabase,
} from "../test-db.js";
import { createDeveloperProductService } from "./developer-template-products.js";
import { createDeveloperTemplateService } from "./developer-template-service.js";
import { createDeveloperTemplateUpdateService } from "./developer-template-updates.js";

const WORKSPACES = 4;
let test: TestDatabase, db: Database, owner: Sql, userId: string;
const registry = createDefaultRegistry();

beforeAll(async () => {
  test = await createTestDatabase();
  db = createDatabase(test.appUrl, { max: WORKSPACES * 2 });
  owner = createRawSqlClient(test.adminUrl, { max: 1 });
  const admin = createDatabase(test.adminUrl, { max: 1 });
  await syncCatalog(admin, registry);
  await admin.$client.end({ timeout: 5 });
  const [user] = await db
    .insert(schema.users)
    .values({ email: "apply-concurrency@example.test", displayName: "Owner" })
    .returning();
  userId = user!.id;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);
afterAll(async () => {
  await db?.$client.end({ timeout: 5 });
  await owner?.end({ timeout: 5 });
  await test?.drop();
}, TEST_DATABASE_DROP_TIMEOUT_MS);

const actor = (workspaceId: string) => ({
  workspaceId,
  callerId: userId,
  locale: "en" as const,
});

/**
 * A workspace with a Developer Portfolio install that a product was just
 * added to, so an update is offered.
 */
async function workspace() {
  const id = await createWorkspace(db, {
    name: "Apply " + randomUUID().slice(0, 8),
    ownerUserId: userId,
  });
  const add = async (connectorId: string) => {
    const [row] = await owner<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, setup_pending)
      values (${id}, ${connectorId}, ${connectorId}, false) returning id`;
    return row!.id;
  };
  const railway = await add("railway"),
    vercel = await add("vercel");
  await owner`insert into connection_resources
      (connection_id, workspace_id, resource_id, name, kind)
    values (${railway}, ${id}, 'rw-focus', 'focus-api', 'project'),
      (${vercel}, ${id}, 'prj_focus', 'focus-web', 'project')`;
  const requestId = randomUUID();
  await createDeveloperTemplateService({ db, registry }).install(actor(id), {
    requestId,
    name: "Developer Portfolio",
    connections: [railway, vercel],
    links: [],
  });
  const products = createDeveloperProductService({ db });
  const read = await products.read(actor(id), requestId);
  const projectId = randomUUID();
  await products.change(
    actor(id),
    requestId,
    developerProductsRequestSchema.parse({
      tables: read.tables,
      create: { projectId, name: "Focus" },
      link: [
        {
          connectionId: railway,
          resourceId: "rw-focus",
          projectId,
          from: null,
        },
        {
          connectionId: vercel,
          resourceId: "prj_focus",
          projectId,
          from: null,
        },
      ],
    }),
  );
  return { id, requestId };
}

const decisions = (plan: StoreTemplatePlan) =>
  plan.records.flatMap((record) =>
    record.items.flatMap((item) =>
      item.outcome === "choose" || item.outcome === "propose_removal"
        ? [{ ref: item.ref, choice: "template" as const }]
        : [],
    ),
  );

describe("concurrent template update applies (#1322)", () => {
  it("apply in four workspaces at once, each in one attempt", async () => {
    const targets = [];
    for (let i = 0; i < WORKSPACES; i++) targets.push(await workspace());
    const updates = createDeveloperTemplateUpdateService({ db, registry });
    // Planned first, so the applies start together.
    const plans = await Promise.all(
      targets.map((target) => updates.plan(actor(target.id), target.requestId)),
    );
    const results = await Promise.allSettled(
      targets.map((target, index) =>
        updates.apply(actor(target.id), target.requestId, {
          basis: plans[index]!.basis,
          decisions: decisions(plans[index]!),
        }),
      ),
    );
    expect(
      results.map((result) =>
        result.status === "fulfilled" ? "applied" : String(result.reason),
      ),
    ).toEqual(Array(WORKSPACES).fill("applied"));
  }, 240_000);
});
