import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDatabase,
  createRawSqlClient,
  createWorkspace,
  findDashboard,
  schema,
  withWorkspace,
  type Database,
  type Sql,
} from "@netrics/database";
import {
  developerProductsRequestSchema,
  type DeveloperProducts,
  type StoreTemplatePlan,
} from "@netrics/contracts";

import { createDefaultRegistry } from "../connectors.js";
import { createDataService } from "../data/service.js";
import { syncCatalog } from "../sync/catalog.js";
import {
  createTestDatabase,
  TEST_DATABASE_DROP_TIMEOUT_MS,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
  type TestDatabase,
} from "../test-db.js";
import {
  applyDeveloperLinks,
  createDeveloperProductService,
} from "./developer-template-products.js";
import {
  createDeveloperTemplateService,
  developerProjectMembers,
  projectProduct,
} from "./developer-template-service.js";
import { projectSlideKey } from "./developer-portfolio.js";
import { createDeveloperTemplateUpdateService } from "./developer-template-updates.js";

/**
 * A Developer Portfolio's products (#879): one change names the project
 * and links a resource per source, made on the reviewed snapshots of the
 * install's tables (409 when they changed), idempotent on retry, merged
 * by resource key; the slide follows through the update it offers.
 */
const NOW = "2026-12-04T12:00:00.000Z";
const at = () => new Date(NOW);
let test: TestDatabase, db: Database, owner: Sql, userId: string;
const registry = createDefaultRegistry();
const products = () => createDeveloperProductService({ db, now: at });
const updates = () =>
  createDeveloperTemplateUpdateService({ db, registry, now: at });

beforeAll(async () => {
  test = await createTestDatabase();
  db = createDatabase(test.appUrl);
  owner = createRawSqlClient(test.adminUrl, { max: 1 });
  const admin = createDatabase(test.adminUrl, { max: 1 });
  await syncCatalog(admin, registry);
  await admin.$client.end({ timeout: 5 });
  const [user] = await db
    .insert(schema.users)
    .values({ email: "developer-products@example.test", displayName: "Owner" })
    .returning();
  userId = user!.id;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);
afterAll(async () => {
  await db?.$client.end({ timeout: 5 });
  await owner?.end({ timeout: 5 });
  await test?.drop();
}, TEST_DATABASE_DROP_TIMEOUT_MS);

/**
 * A workspace with a project "Alpha", a Railway connection in it, a Vercel
 * connection and an HTTP check connection in none, and their resources.
 */
async function setup() {
  const workspaceId = await createWorkspace(db, {
    name: "Products " + randomUUID().slice(0, 8),
    ownerUserId: userId,
  });
  const [alpha] = await owner<{ id: string }[]>`
    insert into projects (workspace_id, name) values (${workspaceId}, 'Alpha')
    returning id`;
  const connection = async (connectorId: string, projectId: string | null) => {
    const [row] = await owner<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, setup_pending, project_id)
      values (${workspaceId}, ${connectorId}, ${connectorId}, false, ${projectId})
      returning id`;
    return row!.id;
  };
  const railway = await connection("railway", alpha!.id);
  const vercel = await connection("vercel", null);
  const checks = await connection("http-check", null);
  const resource = async (
    connectionId: string,
    resourceId: string,
    name: string,
    kind: string,
    domains: string[] | null = null,
  ) => {
    await owner`insert into connection_resources
        (connection_id, workspace_id, resource_id, name, kind, domains)
      values (${connectionId}, ${workspaceId}, ${resourceId}, ${name}, ${kind},
        ${domains})`;
  };
  await resource(railway, "rw-alpha", "alpha-api", "project");
  await resource(railway, "rw-focus", "focus-api", "project");
  await resource(vercel, "prj_focus", "focus-web", "project", ["focus.app"]);
  await resource(vercel, "prj_other", "other-site", "project", ["other.app"]);
  await resource(checks, "chk_focus", "Focus up", "check", ["api.focus.app"]);
  const actor = { workspaceId, callerId: userId, locale: "en" as const };
  const requestId = randomUUID();
  const result = await createDeveloperTemplateService({
    db,
    registry,
    now: at,
  }).install(actor, {
    requestId,
    name: "Developer Portfolio",
    connections: [railway, vercel, checks],
    links: [],
  });
  return {
    workspaceId,
    actor,
    requestId,
    result,
    alpha: alpha!.id,
    connections: { railway, vercel, checks },
  };
}
type Target = Awaited<ReturnType<typeof setup>>;

const resourceOf = (
  read: DeveloperProducts,
  connectionId: string,
  id: string,
) =>
  read.sources
    .find((source) => source.connectionId === connectionId)!
    .resources.find((resource) => resource.id === id)!;

/** The request to add "Focus": a new project with a resource per source. */
function addFocus(target: Target, read: DeveloperProducts, projectId: string) {
  return developerProductsRequestSchema.parse({
    tables: read.tables,
    create: { projectId, name: "Focus" },
    link: [
      {
        connectionId: target.connections.railway,
        resourceId: "rw-focus",
        projectId,
        // Seen in Alpha: its connection's project.
        from: target.alpha,
      },
      {
        connectionId: target.connections.vercel,
        resourceId: "prj_focus",
        projectId,
        from: null,
      },
      {
        connectionId: target.connections.checks,
        resourceId: "chk_focus",
        projectId,
        from: null,
      },
    ],
  });
}

async function linkRows(target: Target) {
  const table = await createDataService(db, at).readManual(
    target.actor,
    target.result.linksDatasetId,
    { offset: 0, limit: 1000 },
  );
  return table.records.map((record) => record.values);
}

const decisions = (plan: StoreTemplatePlan) =>
  plan.records.flatMap((record) =>
    record.items.flatMap((item) =>
      item.outcome === "choose" || item.outcome === "propose_removal"
        ? [item.ref]
        : [],
    ),
  );

/** Adds a row to the install's links table, as Data & measures can. */
async function linkRow(target: Target, appKey: string, productId: string) {
  const data = createDataService(db, at);
  const table = await data.readManual(
    target.actor,
    target.result.linksDatasetId,
    { offset: 0, limit: 1000 },
  );
  await data.saveManual(
    target.actor,
    {
      definition: table.definition,
      records: [
        ...table.records.map((record) => ({ values: record.values })),
        { values: { app_key: appKey, product_id: productId } },
      ],
      generationId: table.generationId,
    },
    target.result.linksDatasetId,
  );
}

/** Adds a row to the install's projects table. */
async function projectRow(target: Target, productId: string, name: string) {
  const data = createDataService(db, at);
  const table = await data.readManual(
    target.actor,
    target.result.projectsDatasetId,
    { offset: 0, limit: 1000 },
  );
  await data.saveManual(
    target.actor,
    {
      definition: table.definition,
      records: [
        ...table.records.map((record) => ({ values: record.values })),
        { values: { product_id: productId, product_name: name } },
      ],
      generationId: table.generationId,
    },
    target.result.projectsDatasetId,
  );
}

/** The rows of the install's projects table. */
async function projectRows(target: Target) {
  const table = await createDataService(db, at).readManual(
    target.actor,
    target.result.projectsDatasetId,
    { offset: 0, limit: 1000 },
  );
  return table.records.map((record) => record.values);
}

/** The slide names once the offered update is applied and swapped in. */
async function slideNames(target: Target) {
  const plan = await updates().plan(target.actor, target.requestId);
  const update = await updates().apply(target.actor, target.requestId, {
    basis: plan.basis,
    // Slides a change removed go.
    decisions: plan.records.flatMap((record) =>
      record.items.flatMap((item) =>
        item.outcome === "propose_removal"
          ? [{ ref: item.ref, choice: "remove" as const }]
          : [],
      ),
    ),
  });
  if (update.drafts.some((draft) => !draft.published)) {
    const impact = await updates().draftsImpact(
      { ...target.actor, role: "owner" },
      target.requestId,
      update.id,
    );
    await updates().publishDrafts(
      target.actor,
      target.requestId,
      update.id,
      impact.versions,
    );
  }
  const copied = await updates().createCopy(
    target.actor,
    update.id,
    "dashboard:portfolio",
  );
  await updates().swap(target.actor, update.id, "dashboard:portfolio");
  const copy = await withWorkspace(
    db,
    { workspaceId: target.workspaceId },
    (tx) =>
      findDashboard(tx, target.workspaceId, copied.dashboards[0]!.copyId!),
  );
  return copy!.slides.map((slide) => slide.name);
}

const TIMEOUT_MS = 60_000;

describe("Developer Portfolio products (#879)", { timeout: TIMEOUT_MS }, () => {
  it("reads every selected resource with its project, why, and domains", async () => {
    const target = await setup();
    const read = await products().read(target.actor, target.requestId);
    expect(read.name).toBe("Developer Portfolio");
    expect(read.projects.map((project) => project.name)).toEqual(["Alpha"]);
    expect(resourceOf(read, target.connections.railway, "rw-alpha")).toEqual({
      id: "rw-alpha",
      name: "alpha-api",
      domains: [],
      projectId: target.alpha,
      via: "default",
    });
    expect(resourceOf(read, target.connections.vercel, "prj_focus")).toEqual({
      id: "prj_focus",
      name: "focus-web",
      domains: ["focus.app"],
      projectId: null,
      via: null,
    });
    expect(read.tables.links).not.toBeNull();
  });

  it("adds a product in one change, and its slide in an update with nothing to decide", async () => {
    const target = await setup();
    const read = await products().read(target.actor, target.requestId);
    const focus = randomUUID();
    const after = await products().change(
      target.actor,
      target.requestId,
      addFocus(target, read, focus),
    );
    expect(after.projects.map((project) => project.name)).toEqual([
      "Alpha",
      "Focus",
    ]);
    for (const [connectionId, id] of [
      [target.connections.railway, "rw-focus"],
      [target.connections.vercel, "prj_focus"],
      [target.connections.checks, "chk_focus"],
    ] as const)
      expect(resourceOf(after, connectionId, id)).toMatchObject({
        projectId: focus,
        via: "link",
      });
    // Alpha keeps its default link.
    expect(
      resourceOf(after, target.connections.railway, "rw-alpha"),
    ).toMatchObject({ projectId: target.alpha, via: "default" });
    // The update adds Focus's slide; nothing needs a decision.
    const plan = await updates().plan(target.actor, target.requestId);
    expect(decisions(plan)).toEqual([]);
    const update = await updates().apply(target.actor, target.requestId, {
      basis: plan.basis,
      decisions: [],
    });
    // The new project's name reaches the sources' preparations as drafts,
    // published in one step at the versions whose impact was read.
    const impact = await updates().draftsImpact(
      { ...target.actor, role: "owner" },
      target.requestId,
      update.id,
    );
    const published = await updates().publishDrafts(
      target.actor,
      target.requestId,
      update.id,
      impact.versions,
    );
    expect(published.failed).toBeNull();
    expect(published.published).toBe(update.drafts.length);
    const copied = await updates().createCopy(
      target.actor,
      update.id,
      "dashboard:portfolio",
    );
    const copy = await withWorkspace(
      db,
      { workspaceId: target.workspaceId },
      (tx) =>
        findDashboard(tx, target.workspaceId, copied.dashboards[0]!.copyId!),
    );
    expect(copy!.slides.map((slide) => slide.name)).toEqual([
      "Overview",
      "Alpha",
      "Focus",
    ]);
    expect(copy!.slides[2]!.scope).toEqual({
      project: { kind: "values", values: [projectProduct(focus)] },
    });
  });

  it("marks a record the update redrafted over the customer's own draft, even one it only redrafts for its inputs", async () => {
    const target = await setup();
    // The customer saved a draft of the state model, unpublished, with
    // the same content: the plan has nothing to say about it.
    const modelId = target.result.models.state!;
    const [model] = await owner<
      { name: string; definition: unknown; version: number }[]
    >`select name, definition, version from data_models
      where workspace_id = ${target.workspaceId} and id = ${modelId}`;
    await createDataService(db, at).saveModel(
      target.actor,
      {
        name: model!.name,
        definition: model!.definition as never,
        version: model!.version,
      },
      modelId,
    );
    const read = await products().read(target.actor, target.requestId);
    await products().change(
      target.actor,
      target.requestId,
      addFocus(target, read, randomUUID()),
    );
    const plan = await updates().plan(target.actor, target.requestId);
    expect(
      plan.records.some(
        (record) => record.recordId === modelId && record.hasUnpublishedDraft,
      ),
    ).toBe(false);
    const update = await updates().apply(target.actor, target.requestId, {
      basis: plan.basis,
      decisions: [],
    });
    // Redrafted because it reads a redrafted preparation, over the draft.
    expect(
      update.drafts.find((draft) => draft.recordId === modelId),
    ).toMatchObject({ overDraft: true });
    expect(
      update.drafts
        .filter((draft) => draft.recordId !== modelId)
        .every((draft) => !draft.overDraft),
    ).toBe(true);
  });

  it("answers a repeated request as the first, making the project once", async () => {
    const target = await setup();
    const read = await products().read(target.actor, target.requestId);
    const focus = randomUUID();
    const request = addFocus(target, read, focus);
    const first = await products().change(
      target.actor,
      target.requestId,
      request,
    );
    const rows = await linkRows(target);
    // The answer was lost: the client sends the same request again, on
    // the snapshots it had.
    const again = await products().change(
      target.actor,
      target.requestId,
      request,
    );
    expect(again).toEqual(first);
    expect(await linkRows(target)).toEqual(rows);
    const [made] = await owner<{ count: number }[]>`
      select count(*)::int from projects
      where workspace_id = ${target.workspaceId} and name = 'Focus'`;
    expect(made!.count).toBe(1);
  });

  it("refuses a change made on stale snapshots (409), and one whose resource moved since", async () => {
    const target = await setup();
    const read = await products().read(target.actor, target.requestId);
    // Another tab links the Vercel project to Alpha first.
    await products().change(
      target.actor,
      target.requestId,
      developerProductsRequestSchema.parse({
        tables: read.tables,
        link: [
          {
            connectionId: target.connections.vercel,
            resourceId: "prj_other",
            projectId: target.alpha,
            from: null,
          },
        ],
      }),
    );
    await expect(
      products().change(
        target.actor,
        target.requestId,
        addFocus(target, read, randomUUID()),
      ),
    ).rejects.toMatchObject({ code: "developer_links_stale", status: 409 });
    // Nothing of the refused change was kept: no project "Focus".
    expect(
      (await products().read(target.actor, target.requestId)).projects.map(
        (project) => project.name,
      ),
    ).toEqual(["Alpha"]);
    // On fresh snapshots, a resource seen in another project than it is in
    // now is refused too.
    const fresh = await products().read(target.actor, target.requestId);
    await expect(
      products().change(
        target.actor,
        target.requestId,
        developerProductsRequestSchema.parse({
          tables: fresh.tables,
          link: [
            {
              connectionId: target.connections.vercel,
              resourceId: "prj_other",
              projectId: randomUUID(),
              from: null,
            },
          ],
          create: undefined,
        }),
      ),
    ).rejects.toMatchObject({ code: "project_not_found" });
    const beta = randomUUID();
    await expect(
      products().change(
        target.actor,
        target.requestId,
        developerProductsRequestSchema.parse({
          tables: fresh.tables,
          create: { projectId: beta, name: "Beta" },
          link: [
            {
              connectionId: target.connections.vercel,
              resourceId: "prj_other",
              projectId: beta,
              // Seen without a project; it is in Alpha now.
              from: null,
            },
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: "developer_links_stale", status: 409 });
  });

  it("unlinks only the reviewed resources: a default link stays out, a table link goes, no projects row is deleted", async () => {
    const target = await setup();
    const read = await products().read(target.actor, target.requestId);
    const focus = randomUUID();
    const added = await products().change(
      target.actor,
      target.requestId,
      addFocus(target, read, focus),
    );
    const projectsBefore = await createDataService(db, at).readManual(
      target.actor,
      target.result.projectsDatasetId,
      { offset: 0, limit: 1000 },
    );
    const after = await products().change(
      target.actor,
      target.requestId,
      developerProductsRequestSchema.parse({
        tables: added.tables,
        unlink: [
          {
            connectionId: target.connections.vercel,
            resourceId: "prj_focus",
            projectId: focus,
          },
          {
            connectionId: target.connections.railway,
            resourceId: "rw-alpha",
            projectId: target.alpha,
          },
        ],
      }),
    );
    expect(
      resourceOf(after, target.connections.vercel, "prj_focus"),
    ).toMatchObject({ projectId: null, via: null });
    expect(
      resourceOf(after, target.connections.railway, "rw-alpha"),
    ).toMatchObject({ projectId: null, via: null });
    // Untouched: Focus's other resources.
    expect(
      resourceOf(after, target.connections.checks, "chk_focus"),
    ).toMatchObject({ projectId: focus });
    const rows = await linkRows(target);
    expect(
      rows.find(
        (row) => row.app_key === `${target.connections.vercel}:prj_focus`,
      ),
    ).toBeUndefined();
    // Alpha's connection would link it again: an empty row keeps it out.
    expect(
      rows.find(
        (row) => row.app_key === `${target.connections.railway}:rw-alpha`,
      ),
    ).toMatchObject({ product_id: "" });
    const projectsAfter = await createDataService(db, at).readManual(
      target.actor,
      target.result.projectsDatasetId,
      { offset: 0, limit: 1000 },
    );
    expect(projectsAfter.records.map((record) => record.values)).toEqual(
      projectsBefore.records.map((record) => record.values),
    );
  });

  it("renames the workspace project, keeping a seeded row seeded so later renames still reach the slide", async () => {
    const target = await setup();
    const read = await products().read(target.actor, target.requestId);
    const after = await products().change(
      target.actor,
      target.requestId,
      developerProductsRequestSchema.parse({
        tables: read.tables,
        rename: { projectId: target.alpha, name: "Alpha One", from: "Alpha" },
      }),
    );
    expect(after.projects).toEqual([
      { id: target.alpha, name: "Alpha One", archived: false },
    ]);
    // The row still says its seeded name: no override.
    expect(await projectRows(target)).toEqual([
      { product_id: projectProduct(target.alpha), product_name: "Alpha" },
    ]);
    expect(await slideNames(target)).toEqual(["Overview", "Alpha One"]);
    // A later rename in the workspace settings reaches the slide too.
    await owner`update projects set name = 'Alpha Two'
      where workspace_id = ${target.workspaceId} and id = ${target.alpha}`;
    expect(await slideNames(target)).toEqual(["Overview", "Alpha Two"]);
  });

  it("renames a customer's own name in the projects table", async () => {
    const target = await setup();
    const data = createDataService(db, at);
    const table = await data.readManual(
      target.actor,
      target.result.projectsDatasetId,
      { offset: 0, limit: 1000 },
    );
    await data.saveManual(
      target.actor,
      {
        definition: table.definition,
        records: [
          {
            values: {
              product_id: projectProduct(target.alpha),
              product_name: "Alpha (ours)",
            },
          },
        ],
        generationId: table.generationId,
      },
      target.result.projectsDatasetId,
    );
    const read = await products().read(target.actor, target.requestId);
    await products().change(
      target.actor,
      target.requestId,
      developerProductsRequestSchema.parse({
        tables: read.tables,
        rename: { projectId: target.alpha, name: "Alpha One", from: "Alpha" },
      }),
    );
    expect(await projectRows(target)).toEqual([
      { product_id: projectProduct(target.alpha), product_name: "Alpha One" },
    ]);
  });

  it("refuses a rename or a new project made on stale snapshots, even with no table row to write", async () => {
    const target = await setup();
    const read = await products().read(target.actor, target.requestId);
    const focus = randomUUID();
    // Focus has no projects-table row: it was made here.
    const added = await products().change(
      target.actor,
      target.requestId,
      addFocus(target, read, focus),
    );
    // Another tab changes the links meanwhile.
    await products().change(
      target.actor,
      target.requestId,
      developerProductsRequestSchema.parse({
        tables: added.tables,
        link: [
          {
            connectionId: target.connections.vercel,
            resourceId: "prj_other",
            projectId: target.alpha,
            from: null,
          },
        ],
      }),
    );
    await expect(
      products().change(
        target.actor,
        target.requestId,
        developerProductsRequestSchema.parse({
          tables: added.tables,
          rename: { projectId: focus, name: "Focus Pro", from: "Focus" },
        }),
      ),
    ).rejects.toMatchObject({ code: "developer_links_stale", status: 409 });
    await expect(
      products().change(
        target.actor,
        target.requestId,
        developerProductsRequestSchema.parse({
          tables: added.tables,
          create: { projectId: randomUUID(), name: "Beta" },
        }),
      ),
    ).rejects.toMatchObject({ code: "developer_links_stale", status: 409 });
    expect(
      (await products().read(target.actor, target.requestId)).projects.map(
        (project) => project.name,
      ),
    ).toEqual(["Alpha", "Focus"]);
  });

  it("refuses to unlink a resource moved to another project since (409)", async () => {
    const target = await setup();
    const read = await products().read(target.actor, target.requestId);
    const focus = randomUUID();
    const added = await products().change(
      target.actor,
      target.requestId,
      addFocus(target, read, focus),
    );
    // Another tab moves Focus's health check to Alpha.
    const moved = await products().change(
      target.actor,
      target.requestId,
      developerProductsRequestSchema.parse({
        tables: added.tables,
        link: [
          {
            connectionId: target.connections.checks,
            resourceId: "chk_focus",
            projectId: target.alpha,
            from: focus,
          },
        ],
      }),
    );
    // Even on the current snapshots: it is in Alpha now, not in none.
    await expect(
      products().change(
        target.actor,
        target.requestId,
        developerProductsRequestSchema.parse({
          tables: moved.tables,
          unlink: [
            {
              connectionId: target.connections.checks,
              resourceId: "chk_focus",
              projectId: focus,
            },
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: "developer_links_stale", status: 409 });
    expect(
      resourceOf(
        await products().read(target.actor, target.requestId),
        target.connections.checks,
        "chk_focus",
      ),
    ).toMatchObject({ projectId: target.alpha });
  });

  it("unlinks a whole project by its members, refuses other members of the same count, and repeats a done one", async () => {
    const target = await setup();
    const read = await products().read(target.actor, target.requestId);
    const focus = randomUUID();
    const added = await products().change(
      target.actor,
      target.requestId,
      addFocus(target, read, focus),
    );
    const whole = (members: string, tables = added.tables) =>
      developerProductsRequestSchema.parse({
        tables,
        unlinkProject: { projectId: focus, members },
      });
    // Another tab swaps Focus's Vercel project for another: still three.
    const swapped = await products().change(
      target.actor,
      target.requestId,
      developerProductsRequestSchema.parse({
        tables: added.tables,
        link: [
          {
            connectionId: target.connections.vercel,
            resourceId: "prj_other",
            projectId: focus,
            from: null,
          },
        ],
        unlink: [
          {
            connectionId: target.connections.vercel,
            resourceId: "prj_focus",
            projectId: focus,
          },
        ],
      }),
    );
    // Even on the current tables, the members the owner saw are gone.
    await expect(
      products().change(
        target.actor,
        target.requestId,
        whole(added.memberships[focus]!, swapped.tables),
      ),
    ).rejects.toMatchObject({ code: "developer_links_stale", status: 409 });
    const after = await products().change(
      target.actor,
      target.requestId,
      whole(swapped.memberships[focus]!, swapped.tables),
    );
    expect(
      after.sources.flatMap((source) =>
        source.resources.filter((resource) => resource.projectId === focus),
      ),
    ).toEqual([]);
    expect(after.memberships[focus]).toBeUndefined();
    // Alpha keeps its own.
    expect(
      resourceOf(after, target.connections.railway, "rw-alpha"),
    ).toMatchObject({ projectId: target.alpha });
    // Sent again (a lost answer): answered as the first.
    expect(
      await products().change(
        target.actor,
        target.requestId,
        whole(swapped.memberships[focus]!, swapped.tables),
      ),
    ).toEqual(after);
  });

  it("lists every member a slide shows, one no discovery lists too, and unlinks it with the project", async () => {
    const target = await setup();
    // A links-table row of a resource the Vercel connection never listed
    // (not selected, or not named yet): Alpha's slide counts it.
    const data = createDataService(db, at);
    const table = await data.readManual(
      target.actor,
      target.result.linksDatasetId,
      { offset: 0, limit: 1000 },
    );
    await data.saveManual(
      target.actor,
      {
        definition: table.definition,
        records: [
          ...table.records.map((record) => ({ values: record.values })),
          {
            values: {
              app_key: `${target.connections.vercel}:prj_ghost`,
              product_id: projectProduct(target.alpha),
            },
          },
        ],
        generationId: table.generationId,
      },
      target.result.linksDatasetId,
    );
    const read = await products().read(target.actor, target.requestId);
    expect(
      resourceOf(read, target.connections.vercel, "prj_ghost"),
    ).toMatchObject({
      name: "prj_ghost",
      projectId: target.alpha,
      via: "link",
    });
    const after = await products().change(
      target.actor,
      target.requestId,
      developerProductsRequestSchema.parse({
        tables: read.tables,
        unlinkProject: {
          projectId: target.alpha,
          members: read.memberships[target.alpha]!,
        },
      }),
    );
    expect(after.memberships[target.alpha]).toBeUndefined();
    // No slide is left that the page could not unlink.
    const names = await slideNames(target);
    expect(names).toHaveLength(1);
    expect(names).not.toContain("Alpha");
  });

  it("refuses a rename made on a name changed since, and repeats a done one", async () => {
    const target = await setup();
    const read = await products().read(target.actor, target.requestId);
    const rename = (name: string) =>
      developerProductsRequestSchema.parse({
        tables: read.tables,
        rename: { projectId: target.alpha, name, from: "Alpha" },
      });
    await products().change(
      target.actor,
      target.requestId,
      rename("Alpha One"),
    );
    // Another tab renamed it from the same name: refused, not overwritten.
    await expect(
      products().change(target.actor, target.requestId, rename("Alpha Two")),
    ).rejects.toMatchObject({ code: "developer_links_stale", status: 409 });
    // The first again (a lost answer): done.
    expect(
      (
        await products().change(
          target.actor,
          target.requestId,
          rename("Alpha One"),
        )
      ).projects,
    ).toEqual([{ id: target.alpha, name: "Alpha One", archived: false }]);
  });

  it("lists an archived project that still has a slide as archived, gives every slide key, and skips a malformed project id", async () => {
    const target = await setup();
    await linkRow(
      target,
      `${target.connections.vercel}:prj_other`,
      projectProduct(target.alpha),
    );
    // 36 hex digits without hyphens: not a project id (z.uuid()).
    const bogus = "product:" + "a".repeat(36);
    await linkRow(target, `${target.connections.vercel}:prj_focus`, bogus);
    await projectRow(target, bogus, "Bogus");
    await owner`update projects set archived_at = now()
      where workspace_id = ${target.workspaceId} and id = ${target.alpha}`;
    const read = await products().read(target.actor, target.requestId);
    expect(read.projects).toEqual([
      { id: target.alpha, name: "Alpha", archived: true },
    ]);
    expect(read.slides).toEqual({
      [target.alpha]: projectSlideKey(projectProduct(target.alpha)),
    });
    expect(
      resourceOf(read, target.connections.vercel, "prj_focus"),
    ).toMatchObject({ projectId: null });
    // It can be unlinked.
    const after = await products().change(
      target.actor,
      target.requestId,
      developerProductsRequestSchema.parse({
        tables: read.tables,
        unlinkProject: {
          projectId: target.alpha,
          members: read.memberships[target.alpha]!,
        },
      }),
    );
    expect(after.projects).toEqual([]);
  });

  it("refuses an unknown resource, a resource twice and another workspace's project id", async () => {
    const target = await setup();
    const read = await products().read(target.actor, target.requestId);
    const link = (resourceId: string) => ({
      connectionId: target.connections.vercel,
      resourceId,
      projectId: target.alpha,
      from: null,
    });
    await expect(
      products().change(
        target.actor,
        target.requestId,
        developerProductsRequestSchema.parse({
          tables: read.tables,
          link: [link("prj_unknown")],
        }),
      ),
    ).rejects.toMatchObject({ code: "developer_resource_unknown" });
    await expect(
      products().change(
        target.actor,
        target.requestId,
        developerProductsRequestSchema.parse({
          tables: read.tables,
          link: [link("prj_focus")],
          unlink: [
            {
              connectionId: target.connections.vercel,
              resourceId: "prj_focus",
              projectId: target.alpha,
            },
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: "developer_link_invalid" });
    const other = await setup();
    await expect(
      products().change(
        target.actor,
        target.requestId,
        developerProductsRequestSchema.parse({
          tables: read.tables,
          create: { projectId: other.alpha, name: "Taken" },
        }),
      ),
    ).rejects.toMatchObject({ code: "project_id_taken", status: 409 });
  });
});

describe("developerProjectMembers", () => {
  it("collects many members of one project in linear time", () => {
    const connection = "11111111-1111-4111-8111-111111111111";
    const product = "product:22222222-2222-4222-8222-222222222222";
    const links = Array.from({ length: 80_000 }, (_, index) => ({
      app_key: `${connection}:r${index}`,
      product_id: product,
    }));
    const started = performance.now();
    const members = developerProjectMembers(
      { projects: [{ product_id: product, product_name: "Big" }], links },
      [{ id: connection, connectorId: "railway" }],
    );
    expect(members.get(product)!.keys).toHaveLength(80_000);
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe("applyDeveloperLinks", () => {
  const vercel = "11111111-1111-4111-8111-111111111111";
  const p1 = "22222222-2222-4222-8222-222222222222";
  const p2 = "33333333-3333-4333-8333-333333333333";
  it("merges a linked resource into its first row, keeping other columns and rows", () => {
    const links = [
      { app_key: `${vercel}:a`, product_id: projectProduct(p1), note: "mine" },
      { app_key: `${vercel}:a`, product_id: "later row" },
      { app_key: `${vercel}:b`, product_id: projectProduct(p1) },
    ];
    const change = applyDeveloperLinks(
      [],
      links,
      {},
      {
        link: [
          { connectionId: vercel, resourceId: "a", projectId: p2, from: p1 },
        ],
        unlink: [],
      },
    );
    expect(change).toMatchObject({ changed: true, conflict: false });
    expect(change.links).toEqual([
      { app_key: `${vercel}:b`, product_id: projectProduct(p1) },
      { app_key: `${vercel}:a`, product_id: projectProduct(p2), note: "mine" },
    ]);
  });

  it("reads a resource of an archived project as in none, as the owner sees it", () => {
    const links = [{ app_key: `${vercel}:a`, product_id: projectProduct(p1) }];
    const input = {
      link: [
        { connectionId: vercel, resourceId: "a", projectId: p2, from: null },
      ],
      unlink: [],
    };
    expect(
      applyDeveloperLinks([], links, {}, input, new Set([p2])),
    ).toMatchObject({ changed: true, conflict: false });
    // Without the archive known, it was seen elsewhere: stale.
    expect(applyDeveloperLinks([], links, {}, input)).toMatchObject({
      conflict: true,
    });
  });

  it("is unchanged when the tables hold the change, and leaves them the same arrays", () => {
    const projects = [{ product_id: projectProduct(p1), product_name: "One" }];
    const links = [{ app_key: `${vercel}:a`, product_id: projectProduct(p1) }];
    const change = applyDeveloperLinks(
      projects,
      links,
      { [`${vercel}:b`]: projectProduct(p1) },
      {
        link: [
          { connectionId: vercel, resourceId: "a", projectId: p1, from: null },
          { connectionId: vercel, resourceId: "b", projectId: p1, from: null },
        ],
        unlink: [{ connectionId: vercel, resourceId: "c", projectId: p1 }],
        rename: { projectId: p1, name: "One", from: "One" },
      },
    );
    expect(change.changed).toBe(false);
    expect(change.projects).toBe(projects);
    expect(change.links).toBe(links);
  });
});
