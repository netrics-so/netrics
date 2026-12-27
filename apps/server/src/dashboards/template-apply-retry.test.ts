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
 * An apply that SSI cancels round after round (#1322): while applies of
 * other workspaces run beside it, each round commits one of them and
 * cancels the rest, and each attempt takes a second or more on a busy
 * database. Here the first `cancel.rounds` attempts of the apply fail with
 * a serialization failure, each taking a second on the retry's clock.
 */
const cancel = { rounds: 0 };
vi.mock("@netrics/database", async (original) => {
  const actual = await original<typeof import("@netrics/database")>();
  return {
    ...actual,
    retryOnSerializationFailure: <T>(
      attempt: (index: number) => Promise<T>,
      options: SerializationRetryOptions = {},
    ) => {
      if (!cancel.rounds) return actual.retryOnSerializationFailure(attempt);
      let clock = 0,
        rounds = cancel.rounds;
      cancel.rounds = 0;
      return actual.retryOnSerializationFailure(
        async (index) => {
          clock += 1_000;
          if (rounds-- > 0)
            throw Object.assign(new Error("could not serialize access"), {
              code: "40001",
            });
          return attempt(index);
        },
        {
          ...options,
          now: () => clock,
          sleep: async (ms) => {
            clock += ms;
          },
          random: () => 0.5,
        },
      );
    },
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

let test: TestDatabase, db: Database, owner: Sql, userId: string;
const registry = createDefaultRegistry();

beforeAll(async () => {
  test = await createTestDatabase();
  db = createDatabase(test.appUrl);
  owner = createRawSqlClient(test.adminUrl, { max: 1 });
  const admin = createDatabase(test.adminUrl, { max: 1 });
  await syncCatalog(admin, registry);
  await admin.$client.end({ timeout: 5 });
  const [user] = await db
    .insert(schema.users)
    .values({ email: "apply-retry@example.test", displayName: "Owner" })
    .returning();
  userId = user!.id;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);
afterAll(async () => {
  await db?.$client.end({ timeout: 5 });
  await owner?.end({ timeout: 5 });
  await test?.drop();
}, TEST_DATABASE_DROP_TIMEOUT_MS);

/**
 * A Developer Portfolio install that a product was just added to, so an
 * update is offered, as the products page does before it applies.
 */
async function offered() {
  const workspaceId = await createWorkspace(db, {
    name: "Apply " + randomUUID().slice(0, 8),
    ownerUserId: userId,
  });
  const actor = { workspaceId, callerId: userId, locale: "en" as const };
  const add = async (connectorId: string) => {
    const [row] = await owner<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, setup_pending)
      values (${workspaceId}, ${connectorId}, ${connectorId}, false)
      returning id`;
    return row!.id;
  };
  const railway = await add("railway"),
    vercel = await add("vercel");
  await owner`insert into connection_resources
      (connection_id, workspace_id, resource_id, name, kind)
    values (${railway}, ${workspaceId}, 'rw-focus', 'focus-api', 'project'),
      (${vercel}, ${workspaceId}, 'prj_focus', 'focus-web', 'project')`;
  const requestId = randomUUID();
  await createDeveloperTemplateService({ db, registry }).install(actor, {
    requestId,
    name: "Developer Portfolio",
    connections: [railway, vercel],
    links: [],
  });
  const products = createDeveloperProductService({ db });
  const read = await products.read(actor, requestId);
  const projectId = randomUUID();
  await products.change(
    actor,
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
  return { actor, requestId };
}

const decisions = (plan: StoreTemplatePlan) =>
  plan.records.flatMap((record) =>
    record.items.flatMap((item) =>
      item.outcome === "choose" || item.outcome === "propose_removal"
        ? [{ ref: item.ref, choice: "template" as const }]
        : [],
    ),
  );

describe("an apply cancelled round after round (#1322)", () => {
  it("still applies after ten rounds of a second each", async () => {
    const { actor, requestId } = await offered();
    const updates = createDeveloperTemplateUpdateService({ db, registry });
    const plan = await updates.plan(actor, requestId);
    cancel.rounds = 10;
    const update = await updates.apply(actor, requestId, {
      basis: plan.basis,
      decisions: decisions(plan),
    });
    expect(cancel.rounds).toBe(0);
    expect(update.drafts.length).toBeGreaterThan(0);
  }, 120_000);
});
