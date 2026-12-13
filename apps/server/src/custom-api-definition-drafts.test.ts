import type { FastifyInstance, InjectOptions } from "fastify";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  customApiDefinitionDraftResponseSchema,
  customApiDefinitionListResponseSchema,
  customApiDefinitionResponseSchema,
  customApiDraftResponseSchema,
  customApiErrorResponseSchema,
  workspaceResponseSchema,
} from "@netrics/contracts";
import {
  createDatabase,
  createRawSqlClient,
  type Database,
  type Sql,
} from "@netrics/database";

import { buildApp } from "./app.js";
import { createAuthService } from "./auth/index.js";
import { customApiFixture } from "./custom-api/test-helpers.js";
import { loadConfig } from "./env.js";
import { addMemberViaInvitation } from "./test-helpers.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Drafts of custom API definitions (#1188): unfinished builder input saved
// with only a name, listed with its state, never usable by a connection,
// finished with the full validation, deleted (never archived).

type InjectResponse = Awaited<ReturnType<FastifyInstance["inject"]>>;

let app: FastifyInstance;
let limitedApp: FastifyInstance;
let db: Database;
let admin: Sql;
let owner: string;
let editor: string;
let viewer: string;
let stranger: string;
let workspaceId: string;
let strangerWorkspaceId: string;

function call(
  method: "GET" | "POST" | "PUT" | "DELETE",
  url: string,
  cookie: string | null,
  payload?: unknown,
  target: FastifyInstance = app,
): Promise<InjectResponse> {
  const options: InjectOptions = {
    method,
    url,
    headers: cookie ? { cookie } : {},
    ...(payload !== undefined
      ? { payload: payload as Record<string, unknown> }
      : {}),
  };
  return target.inject(options);
}

async function signUp(email: string): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    payload: { name: email, email, password: "password-12345" },
  });
  expect(response.statusCode).toBe(200);
  const header = response.headers["set-cookie"];
  const cookies = Array.isArray(header) ? header : [header];
  return cookies
    .find((c) => c?.startsWith("better-auth.session_token="))!
    .split(";")[0]!;
}

async function newWorkspace(cookie: string): Promise<string> {
  const response = await call("POST", "/v1/workspaces", cookie, {
    name: "Custom API drafts",
  });
  return workspaceResponseSchema.parse(response.json()).workspace.id;
}

const defs = (workspace = workspaceId) =>
  `/v1/workspaces/${workspace}/custom-api/definitions`;

function expectError(response: InjectResponse, status: number, error: string) {
  expect(response.statusCode, response.body).toBe(status);
  const body = customApiErrorResponseSchema.parse(response.json());
  expect(body.error).toBe(error);
  return body;
}

/** What the builder holds after Basics: a name and an empty request. */
const builderState = (name: string) => ({
  name,
  projectId: null,
  environments: [{ id: "production", name: "Production", baseUrl: "" }],
  environmentId: "production",
  auth: { type: "none" },
  variables: [],
  stream: { key: "records", name: "Records", path: "", fields: [] },
});

async function saveDraft(
  name = "Half-built API",
  extra: Record<string, unknown> = {},
  workspace = workspaceId,
  cookie = editor,
) {
  const response = await call("POST", `${defs(workspace)}/drafts`, cookie, {
    name,
    step: "login",
    state: builderState(name),
    ...extra,
  });
  expect(response.statusCode, response.body).toBe(201);
  return customApiDefinitionDraftResponseSchema.parse(response.json()).draft;
}

async function list(query = "?includeDrafts=true", cookie = viewer) {
  const response = await call("GET", `${defs()}${query}`, cookie);
  expect(response.statusCode).toBe(200);
  return customApiDefinitionListResponseSchema.parse(response.json())
    .definitions;
}

beforeAll(async () => {
  const testDb = await createTestDatabase();
  const env = {
    DATABASE_URL: testDb.appUrl,
    LOG_LEVEL: "silent",
    BETTER_AUTH_URL: "http://localhost:3001",
    WEB_ORIGIN: "http://localhost:3000",
  };
  const config = loadConfig(env);
  db = createDatabase(testDb.appUrl);
  const authService = createAuthService(config, db, {
    logger: pino({ level: "silent" }),
  });
  app = await buildApp(config, { db, authService, checkDb: async () => true });
  const limitedConfig = loadConfig({
    ...env,
    NETRICS_CUSTOM_API_MAX_DEFINITIONS: "1",
  });
  limitedApp = await buildApp(limitedConfig, {
    db,
    authService: createAuthService(limitedConfig, db, {
      logger: pino({ level: "silent" }),
    }),
    checkDb: async () => true,
  });
  admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
  owner = await signUp("drafts-owner@example.com");
  editor = await signUp("drafts-editor@example.com");
  viewer = await signUp("drafts-viewer@example.com");
  stranger = await signUp("drafts-stranger@example.com");
  workspaceId = await newWorkspace(owner);
  for (const [email, role] of [
    ["drafts-editor@example.com", "editor"],
    ["drafts-viewer@example.com", "viewer"],
  ] as const) {
    const added = await addMemberViaInvitation(
      app,
      db,
      owner,
      workspaceId,
      email,
      role,
    );
    expect(added.statusCode).toBe(200);
  }
  strangerWorkspaceId = await newWorkspace(stranger);
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await limitedApp?.close();
  await app?.close();
  await db?.$client.end({ timeout: 5 }).catch(() => undefined);
  await admin?.end({ timeout: 5 }).catch(() => undefined);
});

describe("custom API definition drafts", () => {
  it("saves a draft with only a name and lists it as a draft when asked", async () => {
    const draft = await saveDraft("Only a name");
    expect(draft).toMatchObject({
      name: "Only a name",
      projectId: null,
      step: "login",
      state: builderState("Only a name"),
    });
    const got = await call("GET", `${defs()}/${draft.id}/draft`, viewer);
    expect(got.statusCode).toBe(200);
    expect(
      customApiDefinitionDraftResponseSchema.parse(got.json()).draft,
    ).toEqual(draft);

    const listed = (await list()).find((row) => row.id === draft.id);
    expect(listed).toMatchObject({
      name: "Only a name",
      status: "draft",
      currentVersion: 0,
      connectionCount: 0,
      archivedAt: null,
    });
    // Not offered where definitions are picked: the default list, the
    // definition itself.
    expect((await list("")).some((row) => row.id === draft.id)).toBe(false);
    expect(
      (await list("?includeArchived=true")).some((row) => row.id === draft.id),
    ).toBe(false);
    expectError(
      await call("GET", `${defs()}/${draft.id}`, viewer),
      404,
      "custom_api_definition_not_found",
    );
  });

  it("refuses a draft without a name, too large, or with a secret value", async () => {
    const missing = await call("POST", `${defs()}/drafts`, editor, {
      name: "  ",
      step: "basics",
      state: {},
    });
    expect(missing.statusCode).toBe(400);
    const bad = await call("POST", `${defs()}/drafts`, editor, {
      name: "Bad step",
      step: "nowhere",
      state: {},
    });
    expect(bad.statusCode).toBe(400);
    expectError(
      await call("POST", `${defs()}/drafts`, editor, {
        name: "Huge",
        step: "basics",
        state: { blob: "x".repeat(262_145) },
      }),
      400,
      "custom_api_definition_draft_too_large",
    );
    expectError(
      await call("POST", `${defs()}/drafts`, editor, {
        name: "Leaky",
        step: "request",
        state: {
          ...builderState("Leaky"),
          variables: [
            { id: "tenant", label: "Tenant", secret: true, value: "s3cret" },
          ],
        },
      }),
      400,
      "custom_api_definition_draft_secret",
    );
    const [row] = await admin<{ n: number }[]>`
      select count(*)::int as n from custom_api_definitions
      where workspace_id = ${workspaceId} and name in ('Huge', 'Leaky')`;
    expect(row!.n).toBe(0);
  });

  it("keeps neither the last test answer nor the stored secret names", async () => {
    const draft = await saveDraft("Tested", {
      state: {
        ...builderState("Tested"),
        secretsSet: ["apiKey"],
        lastTest: { records: [{ email: "someone@example.com" }] },
      },
    });
    expect(draft.state).toEqual(builderState("Tested"));
    const [row] = await admin<{ draft: unknown }[]>`
      select draft from custom_api_definitions where id = ${draft.id}`;
    expect(JSON.stringify(row!.draft)).not.toContain("someone@example.com");
  });

  it("updates a draft: name, step, input and project", async () => {
    const draft = await saveDraft("Before");
    const project = await call(
      "POST",
      `/v1/workspaces/${workspaceId}/projects`,
      owner,
      { name: "Drafts project" },
    );
    expect(project.statusCode).toBe(200);
    const projectId = (project.json() as { project: { id: string } }).project
      .id;
    const updated = await call("PUT", `${defs()}/${draft.id}/draft`, editor, {
      name: "After",
      projectId,
      step: "response",
      state: { ...builderState("After"), projectId },
    });
    expect(updated.statusCode, updated.body).toBe(200);
    const saved = customApiDefinitionDraftResponseSchema.parse(
      updated.json(),
    ).draft;
    expect(saved).toMatchObject({
      id: draft.id,
      name: "After",
      projectId,
      step: "response",
    });
    expect(saved.state.name).toBe("After");
    expect(Date.parse(saved.updatedAt)).toBeGreaterThanOrEqual(
      Date.parse(draft.updatedAt),
    );
    const listed = (await list(`?includeDrafts=true&project=${projectId}`)).map(
      (row) => row.name,
    );
    expect(listed).toEqual(["After"]);
  });

  it("lets viewers read drafts but not save, finish or delete them", async () => {
    const draft = await saveDraft("Viewer cannot touch");
    expect(
      (
        await call("POST", `${defs()}/drafts`, viewer, {
          name: "Nope",
          step: "basics",
          state: {},
        })
      ).statusCode,
    ).toBe(403);
    for (const [method, path, body] of [
      ["PUT", "", { name: "X", step: "basics", state: {} }],
      ["POST", "/finish", { document: customApiFixture("v1-shop") }],
      ["DELETE", "", undefined],
    ] as const) {
      const response = await call(
        method,
        `${defs()}/${draft.id}/draft${path}`,
        viewer,
        body,
      );
      expect(response.statusCode).toBe(403);
    }
  });

  it("hides a draft from another workspace and refuses changes from it", async () => {
    const draft = await saveDraft("Ours alone");
    // A member of another workspace, in their own workspace's paths.
    for (const [method, path, body] of [
      ["GET", "", undefined],
      ["PUT", "", { name: "Taken", step: "basics", state: {} }],
      ["POST", "/finish", { document: customApiFixture("v1-shop") }],
      ["DELETE", "", undefined],
    ] as const) {
      expectError(
        await call(
          method,
          `${defs(strangerWorkspaceId)}/${draft.id}/draft${path}`,
          stranger,
          body,
        ),
        404,
        "custom_api_definition_not_found",
      );
    }
    const theirs = await call(
      "GET",
      `${defs(strangerWorkspaceId)}?includeDrafts=true`,
      stranger,
    );
    expect(
      customApiDefinitionListResponseSchema
        .parse(theirs.json())
        .definitions.some((row) => row.id === draft.id),
    ).toBe(false);
    // And not in ours without membership.
    expect(
      (await call("GET", `${defs()}/${draft.id}/draft`, stranger)).statusCode,
    ).toBe(404);
    const [row] = await admin<{ name: string }[]>`
      select name from custom_api_definitions where id = ${draft.id}`;
    expect(row!.name).toBe("Ours alone");
  });

  it("refuses a connection, a builder login and an archive for a draft", async () => {
    const draft = await saveDraft("Not usable");
    expectError(
      await call("POST", `${defs()}/${draft.id}/connections`, owner, {
        name: "From a draft",
        environmentId: "production",
      }),
      404,
      "custom_api_definition_not_found",
    );
    // The builder's test login of a saved definition cannot name a draft.
    expect(
      (
        await call(
          "POST",
          `/v1/workspaces/${workspaceId}/custom-api/drafts`,
          owner,
          { definitionId: draft.id },
        )
      ).statusCode,
    ).toBe(404);
    // Nor can a test login be promoted into one.
    const login = await call(
      "POST",
      `/v1/workspaces/${workspaceId}/custom-api/drafts`,
      owner,
      {},
    );
    expect(login.statusCode, login.body).toBe(201);
    const loginId = customApiDraftResponseSchema.parse(login.json()).draft.id;
    expect(
      (
        await call(
          "POST",
          `/v1/workspaces/${workspaceId}/custom-api/drafts/${loginId}/promote`,
          owner,
          {
            definitionId: draft.id,
            version: 1,
            name: "Sneaky",
            projectId: null,
          },
        )
      ).statusCode,
    ).toBe(404);
    expectError(
      await call("POST", `${defs()}/${draft.id}/archive`, owner),
      404,
      "custom_api_definition_not_found",
    );
    // At the database too: a draft has no version to pin.
    const [row] = await admin<{ n: number }[]>`
      select count(*)::int as n from custom_api_definition_versions
      where definition_id = ${draft.id}`;
    expect(row!.n).toBe(0);
  });

  it("finishes a draft only with a valid document, then it is a definition", async () => {
    const draft = await saveDraft("Finish me");
    const incomplete = customApiFixture("v1-shop") as Record<string, unknown>;
    incomplete.name = "";
    incomplete.environments = [];
    const refused = expectError(
      await call("POST", `${defs()}/${draft.id}/draft/finish`, editor, {
        document: incomplete,
      }),
      400,
      "custom_api_definition_invalid",
    );
    expect(refused.issues?.map((issue) => issue.path)).toEqual(
      expect.arrayContaining(["name", "environments"]),
    );
    expect((await list()).find((row) => row.id === draft.id)?.status).toBe(
      "draft",
    );

    const finished = await call(
      "POST",
      `${defs()}/${draft.id}/draft/finish`,
      editor,
      { document: customApiFixture("v1-shop") },
    );
    expect(finished.statusCode, finished.body).toBe(201);
    const { definition } = customApiDefinitionResponseSchema.parse(
      finished.json(),
    );
    expect(definition).toMatchObject({
      id: draft.id,
      name: "Shop API",
      status: "ready",
      currentVersion: 1,
      datasetVersions: { daily_stats: 1 },
    });
    expect((await list("")).find((row) => row.id === draft.id)).toMatchObject({
      status: "ready",
      currentVersion: 1,
    });
    expectError(
      await call("GET", `${defs()}/${draft.id}/draft`, viewer),
      404,
      "custom_api_definition_not_found",
    );
    // Finishing twice, or saving over a finished one, finds no draft.
    expectError(
      await call("POST", `${defs()}/${draft.id}/draft/finish`, editor, {
        document: customApiFixture("v1-shop"),
      }),
      404,
      "custom_api_definition_not_found",
    );
    expectError(
      await call("PUT", `${defs()}/${draft.id}/draft`, editor, {
        name: "Back to draft",
        step: "basics",
        state: {},
      }),
      404,
      "custom_api_definition_not_found",
    );
    const [row] = await admin<{ draft: unknown }[]>`
      select draft from custom_api_definitions where id = ${draft.id}`;
    expect(row!.draft).toBeNull();
  });

  it("deletes a draft, never a finished definition", async () => {
    const draft = await saveDraft("Delete me");
    const deleted = await call("DELETE", `${defs()}/${draft.id}/draft`, editor);
    expect(deleted.statusCode).toBe(204);
    expect((await list()).some((row) => row.id === draft.id)).toBe(false);
    expectError(
      await call("DELETE", `${defs()}/${draft.id}/draft`, editor),
      404,
      "custom_api_definition_not_found",
    );
    const ready = await call("POST", defs(), editor, {
      document: customApiFixture("v1-shop"),
    });
    const readyId = customApiDefinitionResponseSchema.parse(ready.json())
      .definition.id;
    expectError(
      await call("DELETE", `${defs()}/${readyId}/draft`, editor),
      404,
      "custom_api_definition_not_found",
    );
    expect((await call("GET", `${defs()}/${readyId}`, viewer)).statusCode).toBe(
      200,
    );
  });

  it("counts drafts against the definition limit", async () => {
    const workspace = await newWorkspace(owner);
    const first = await call(
      "POST",
      `${defs(workspace)}/drafts`,
      owner,
      { name: "First", step: "basics", state: {} },
      limitedApp,
    );
    expect(first.statusCode).toBe(201);
    expectError(
      await call(
        "POST",
        `${defs(workspace)}/drafts`,
        owner,
        { name: "Second", step: "basics", state: {} },
        limitedApp,
      ),
      409,
      "custom_api_definition_limit",
    );
    expectError(
      await call(
        "POST",
        defs(workspace),
        owner,
        { document: customApiFixture("v1-shop") },
        limitedApp,
      ),
      409,
      "custom_api_definition_limit",
    );
  });

  it("writes audit events without the draft's input", async () => {
    const draft = await saveDraft("Audited");
    await call("DELETE", `${defs()}/${draft.id}/draft`, editor);
    const events = await admin<{ action: string; metadata: unknown }[]>`
      select action, metadata from audit_events
      where workspace_id = ${workspaceId} and target = ${draft.id}
      order by created_at`;
    expect(events.map((event) => event.action)).toEqual([
      "custom_api_definition.draft_created",
      "custom_api_definition.draft_deleted",
    ]);
    expect(JSON.stringify(events)).not.toContain("production");
  });
});
