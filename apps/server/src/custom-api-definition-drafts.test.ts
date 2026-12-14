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
    version: 2,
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
      version: 2,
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
      version: 2,
      state: {},
    });
    expect(missing.statusCode).toBe(400);
    const bad = await call("POST", `${defs()}/drafts`, editor, {
      name: "Bad step",
      step: "nowhere",
      version: 2,
      state: {},
    });
    expect(bad.statusCode).toBe(400);
    expectError(
      await call("POST", `${defs()}/drafts`, editor, {
        name: "Huge",
        step: "basics",
        version: 2,
        state: { blob: "x".repeat(262_145) },
      }),
      400,
      "custom_api_definition_draft_too_large",
    );
    expectError(
      await call("POST", `${defs()}/drafts`, editor, {
        name: "Leaky",
        step: "request",
        version: 2,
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
      version: 2,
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
      version: 2,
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
          version: 2,
          state: {},
        })
      ).statusCode,
    ).toBe(403);
    for (const [method, path, body] of [
      ["PUT", "", { name: "X", step: "basics", version: 2, state: {} }],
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
      ["PUT", "", { name: "Taken", step: "basics", version: 2, state: {} }],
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

  it("refuses a connection, a builder login, an archive and a restore for a draft", async () => {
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
    // Nor is a draft ever archived, so there is nothing to restore (#1189).
    expectError(
      await call("POST", `${defs()}/${draft.id}/unarchive`, owner),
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
        version: 2,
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
      { name: "First", step: "basics", version: 2, state: {} },
      limitedApp,
    );
    expect(first.statusCode).toBe(201);
    expectError(
      await call(
        "POST",
        `${defs(workspace)}/drafts`,
        owner,
        { name: "Second", step: "basics", version: 2, state: {} },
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

  it("refuses a draft without its shape version", async () => {
    const response = await call("POST", `${defs()}/drafts`, editor, {
      name: "No version",
      step: "basics",
      state: builderState("No version"),
    });
    expect(response.statusCode).toBe(400);
  });

  describe("refuses every login a definition refuses, at its field", () => {
    const withAuth = (auth: Record<string, unknown>) => ({
      ...builderState("Leaky"),
      auth,
    });
    const cases: Array<[string, Record<string, unknown>, string]> = [
      [
        "an Authorization header",
        {
          ...builderState("Leaky"),
          stream: {
            ...builderState("Leaky").stream,
            headers: [
              { key: "Accept", value: "application/json" },
              { key: "Authorization", value: "Bearer sk_live_draft" },
            ],
          },
        },
        "streams.0.request.headers.Authorization",
      ],
      [
        "a Proxy-Authorization header",
        {
          ...builderState("Leaky"),
          stream: {
            ...builderState("Leaky").stream,
            headers: [{ key: "proxy-authorization", value: "Basic c2VjcmV0" }],
          },
        },
        "streams.0.request.headers.proxy-authorization",
      ],
      [
        "a Cookie header",
        {
          ...builderState("Leaky"),
          stream: {
            ...builderState("Leaky").stream,
            headers: [{ key: " COOKIE ", value: "session=sk_live_draft" }],
          },
        },
        "streams.0.request.headers.COOKIE",
      ],
      [
        "a user name and password in the base URL",
        {
          ...builderState("Leaky"),
          environments: [
            { id: "production", name: "Production", baseUrl: "https://x.test" },
            {
              id: "staging",
              name: "Staging",
              baseUrl: "https://me:sk_live_draft@api.example.test",
            },
          ],
        },
        "environments.1.baseUrl",
      ],
      [
        "a user name and password in a base URL typed without https:// (#1197)",
        {
          ...builderState("Leaky"),
          environments: [
            {
              id: "production",
              name: "Production",
              baseUrl: "me:sk_live_draft@api.example.test/v1",
            },
          ],
        },
        "environments.0.baseUrl",
      ],
      [
        "a login in a base URL whose port does not parse (#1205 review)",
        {
          ...builderState("Leaky"),
          environments: [
            {
              id: "production",
              name: "Production",
              baseUrl: "https://me:sk_live_draft@api.example.test:99999/v1",
            },
          ],
        },
        "environments.0.baseUrl",
      ],
      [
        "a login in a base URL with a template host (#1205 review)",
        {
          ...builderState("Leaky"),
          environments: [
            {
              id: "production",
              name: "Production",
              baseUrl: "https://me:sk_live_draft@{{host}}",
            },
          ],
        },
        "environments.0.baseUrl",
      ],
      [
        "a login in a half-typed OAuth token URL (#1205 review)",
        withAuth({
          type: "oauth_client_credentials",
          tokenUrl: "https://client:sk_live_draft@",
        }),
        "auth.tokenUrl",
      ],
      [
        "an Authorization header under the login method's own headers (#1197)",
        withAuth({
          type: "api_key",
          placement: "header",
          name: "X-Api-Key",
          headers: {
            Accept: "application/json",
            Authorization: "Bearer sk_live_draft",
          },
        }),
        "auth.headers.Authorization",
      ],
      [
        "a Cookie header under the login method's own headers, in any case (#1197)",
        withAuth({
          type: "none",
          headers: { " cookie ": "session=sk_live_draft" },
        }),
        "auth.headers.cookie",
      ],
      [
        "a user name in the OAuth token URL",
        withAuth({
          type: "oauth_client_credentials",
          tokenUrl: "https://client:sk_live_draft@auth.example.test/token",
        }),
        "auth.tokenUrl",
      ],
      [
        "a password in the OAuth authorize URL",
        withAuth({
          type: "oauth_authorization_code",
          authorizeUrl: "https://:sk_live_draft@auth.example.test/authorize",
          tokenUrl: "https://auth.example.test/token",
        }),
        "auth.authorizeUrl",
      ],
      [
        "a user name in the OAuth revoke URL",
        withAuth({
          type: "oauth_authorization_code",
          authorizeUrl: "https://auth.example.test/authorize",
          tokenUrl: "https://auth.example.test/token",
          revokeUrl: "https://sk_live_draft@auth.example.test/revoke",
        }),
        "auth.revokeUrl",
      ],
    ];

    it.each(cases)("%s", async (_kind, state, path) => {
      const saved = await saveDraft("Leaky");
      for (const [method, url] of [
        ["POST", `${defs()}/drafts`],
        ["PUT", `${defs()}/${saved.id}/draft`],
      ] as const) {
        const body = expectError(
          await call(method, url, editor, {
            name: "Leaky",
            step: "request",
            version: 2,
            state,
          }),
          400,
          "custom_api_definition_draft_secret",
        );
        expect(body.issues).toEqual([
          expect.objectContaining({ path, code: "draft_credential" }),
        ]);
        expect(JSON.stringify(body)).not.toContain("sk_live_draft");
        expect(JSON.stringify(body)).not.toContain("c2VjcmV0");
      }
      // Nothing of it was stored, and reading never returns it.
      const got = await call("GET", `${defs()}/${saved.id}/draft`, viewer);
      expect(got.statusCode).toBe(200);
      expect(got.body).not.toContain("sk_live_draft");
      expect(got.body).not.toContain("c2VjcmV0");
      const listed = await call("GET", `${defs()}?includeDrafts=true`, viewer);
      expect(listed.body).not.toContain("sk_live_draft");
      const [row] = await admin<{ n: number }[]>`
        select count(*)::int as n from custom_api_definitions
        where workspace_id = ${workspaceId} and draft::text like '%sk_live_draft%'`;
      expect(row!.n).toBe(0);
    });

    it("keeps a header without a login and a URL without one", async () => {
      const draft = await saveDraft("Clean", {
        state: {
          ...builderState("Clean"),
          stream: {
            ...builderState("Clean").stream,
            headers: [{ key: "X-Authorization-Hint", value: "none" }],
          },
        },
      });
      expect(draft.state.stream).toMatchObject({
        headers: [{ key: "X-Authorization-Hint", value: "none" }],
      });
    });
  });
});
