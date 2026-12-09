/**
 * Adversarial cross-workspace suite — the hostile twin of workspaces.test.ts.
 *
 * Where workspaces.test.ts proves that documented behavior works, this file
 * tries to break tenant isolation on purpose: identifier probing (existence
 * oracles), malformed and injection-shaped ids, role-escalation attempts,
 * session tampering/replay, and audit-log cross-reads. Two workspaces are
 * pitted against each other: W1 (owner A, editor B, admin ADM) and W2
 * (owner C), plus OUTSIDER with no memberships and D with a third workspace
 * W3 used only for member-add probes.
 *
 * The former member-add account-existence oracle (ADR 0005) is closed:
 * members join through invitations, which answer identically whether or not
 * an account exists for the invited address.
 */
import { randomUUID } from "node:crypto";

import type { FastifyInstance, InjectOptions } from "fastify";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  auditEventListResponseSchema,
  errorResponseSchema,
  meResponseSchema,
  workspaceListResponseSchema,
  type WorkspaceRole,
} from "@netrics/contracts";
import {
  createDatabase,
  createRawSqlClient,
  type Database,
  type Sql,
} from "@netrics/database";

import { buildApp } from "./app.js";
import { createAuthService } from "./auth/index.js";
import { loadConfig } from "./env.js";
import { addMemberViaInvitation } from "./test-helpers.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

type InjectResponse = Awaited<ReturnType<FastifyInstance["inject"]>>;

interface World {
  app: FastifyInstance;
  admin: Sql;
  db: Database;
  /** The application role's URL (RLS applies). */
  appUrl: string;
  close: () => Promise<void>;
}

async function createWorld(): Promise<World> {
  const testDb = await createTestDatabase();
  const config = loadConfig({
    DATABASE_URL: testDb.appUrl,
    LOG_LEVEL: "silent",
    BETTER_AUTH_URL: "http://localhost:3001",
    WEB_ORIGIN: "http://localhost:3000",
  });
  const db = createDatabase(testDb.appUrl);
  const authService = createAuthService(config, db, {
    logger: pino({ level: "silent" }),
  });
  const app = await buildApp(config, {
    db,
    authService,
    checkDb: async () => true,
  });
  const admin = createRawSqlClient(testDb.adminUrl, { max: 1 });
  return {
    app,
    admin,
    db,
    appUrl: testDb.appUrl,
    close: async () => {
      await app.close();
      await db.$client.end({ timeout: 5 }).catch(() => undefined);
      await admin.end({ timeout: 5 }).catch(() => undefined);
    },
  };
}

function sessionCookie(response: InjectResponse): string {
  const header = response.headers["set-cookie"];
  const cookies = Array.isArray(header) ? header : [header];
  const session = cookies.find((c) =>
    c?.startsWith("better-auth.session_token="),
  );
  if (!session) {
    throw new Error("expected a session cookie in the response");
  }
  return session.split(";")[0]!;
}

async function signUpUser(
  app: FastifyInstance,
  email: string,
  name: string,
): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    payload: { name, email, password: "password-12345" },
  });
  expect(response.statusCode).toBe(200);
  return sessionCookie(response);
}

interface Call {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;
  cookie?: string;
  payload?: unknown;
}

function call(
  app: FastifyInstance,
  { method, url, cookie, payload }: Call,
): Promise<InjectResponse> {
  const options: InjectOptions = {
    method,
    url,
    headers: cookie ? { cookie } : {},
    ...(payload !== undefined
      ? { payload: payload as Record<string, unknown> }
      : {}),
  };
  return app.inject(options);
}

function expectError(response: InjectResponse, code: number, error: string) {
  expect(response.statusCode).toBe(code);
  expect(errorResponseSchema.parse(response.json())).toEqual({ error });
}

type UserKey = "a" | "b" | "adm" | "c" | "d" | "outsider";
let world: World;
const cookies = {} as Record<UserKey, string>;
const userIds = {} as Record<UserKey, string>;
let w1Id: string;
let w2Id: string;
let w3Id: string;
let p1Id: string;
let p2Id: string;

async function addMember(
  cookie: string,
  workspaceId: string,
  email: string,
  role: WorkspaceRole,
) {
  return addMemberViaInvitation(
    world.app,
    world.db,
    cookie,
    workspaceId,
    email,
    role,
  );
}

beforeAll(async () => {
  world = await createWorld();
  for (const key of ["a", "b", "adm", "c", "d", "outsider"] as const) {
    cookies[key] = await signUpUser(
      world.app,
      `${key}@example.com`,
      `user-${key}`,
    );
    const me = await call(world.app, {
      method: "GET",
      url: "/v1/me",
      cookie: cookies[key],
    });
    userIds[key] = meResponseSchema.parse(me.json()).user.id;
  }

  // W1 via bootstrap (owner A), with one project and editor/admin members.
  const bootstrapped = await call(world.app, {
    method: "POST",
    url: "/v1/bootstrap",
    cookie: cookies.a,
    payload: { workspaceName: "W1" },
  });
  expect(bootstrapped.statusCode).toBe(200);
  w1Id = workspaceListResponseSchema.parse(
    (
      await call(world.app, {
        method: "GET",
        url: "/v1/workspaces",
        cookie: cookies.a,
      })
    ).json(),
  ).workspaces[0]!.id;

  const project = await call(world.app, {
    method: "POST",
    url: `/v1/workspaces/${w1Id}/projects`,
    cookie: cookies.a,
    payload: { name: "P1" },
  });
  expect(project.statusCode).toBe(200);
  p1Id = (project.json() as { project: { id: string } }).project.id;
  expect(
    (await addMember(cookies.a, w1Id, "b@example.com", "editor")).statusCode,
  ).toBe(200);
  expect(
    (await addMember(cookies.a, w1Id, "adm@example.com", "admin")).statusCode,
  ).toBe(200);

  // W2 (owner C) with one project; W3 (owner D) left empty for probes.
  for (const [key, name] of [
    ["c", "W2"],
    ["d", "W3"],
  ] as const) {
    const created = await call(world.app, {
      method: "POST",
      url: "/v1/workspaces",
      cookie: cookies[key],
      payload: { name },
    });
    expect(created.statusCode).toBe(200);
    const id = (created.json() as { workspace: { id: string } }).workspace.id;
    if (key === "c") {
      w2Id = id;
    } else {
      w3Id = id;
    }
  }
  const p2 = await call(world.app, {
    method: "POST",
    url: `/v1/workspaces/${w2Id}/projects`,
    cookie: cookies.c,
    payload: { name: "P2" },
  });
  expect(p2.statusCode).toBe(200);
  p2Id = (p2.json() as { project: { id: string } }).project.id;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await world.close();
});

describe("identifier probing: no workspace existence oracle", () => {
  // Every workspace-scoped route, with real foreign sub-resource ids where
  // the URL has one. For a non-member (C targeting W1) each response must be
  // byte-identical to the same request against a random non-existent uuid.
  const routes = (): Array<
    Omit<Call, "cookie" | "url"> & { path: (wid: string) => string }
  > => [
    { method: "GET", path: (w) => `/v1/workspaces/${w}` },
    {
      method: "PATCH",
      path: (w) => `/v1/workspaces/${w}`,
      payload: { name: "probe" },
    },
    { method: "GET", path: (w) => `/v1/workspaces/${w}/members` },
    {
      method: "POST",
      path: (w) => `/v1/workspaces/${w}/invitations`,
      payload: { email: "outsider@example.com", role: "viewer" },
    },
    {
      method: "PATCH",
      path: (w) => `/v1/workspaces/${w}/members/${userIds.a}`,
      payload: { role: "viewer" },
    },
    {
      method: "DELETE",
      path: (w) => `/v1/workspaces/${w}/members/${userIds.a}`,
    },
    { method: "GET", path: (w) => `/v1/workspaces/${w}/projects` },
    {
      method: "POST",
      path: (w) => `/v1/workspaces/${w}/projects`,
      payload: { name: "probe" },
    },
    {
      method: "PATCH",
      path: (w) => `/v1/workspaces/${w}/projects/${p1Id}`,
      payload: { name: "probe" },
    },
    { method: "DELETE", path: (w) => `/v1/workspaces/${w}/projects/${p1Id}` },
    { method: "GET", path: (w) => `/v1/workspaces/${w}/audit-events` },
    {
      method: "PATCH",
      path: (w) => `/v1/workspaces/${w}/active-project`,
      payload: { projectId: p1Id },
    },
  ];

  it("a real foreign workspace id is indistinguishable from a random uuid", async () => {
    for (const route of routes()) {
      const real = await call(world.app, {
        method: route.method,
        url: route.path(w1Id),
        cookie: cookies.c,
        ...(route.payload !== undefined ? { payload: route.payload } : {}),
      });
      const ghost = await call(world.app, {
        method: route.method,
        url: route.path(randomUUID()),
        cookie: cookies.c,
        ...(route.payload !== undefined ? { payload: route.payload } : {}),
      });
      expect(real.statusCode, `${route.method} ${route.path("<wid>")}`).toBe(
        404,
      );
      expect(ghost.statusCode).toBe(404);
      expect(real.json()).toEqual({ error: "workspace_not_found" });
      expect(real.json()).toEqual(ghost.json());
      expect(real.headers["content-type"]).toBe(ghost.headers["content-type"]);
    }
  });
});

describe("identifier probing: no sub-resource existence oracle", () => {
  // A is a member of W1 and probes W2's real ids from inside W1: a project
  // or user that exists only in another workspace must answer exactly like a
  // random uuid.
  it("W2's project id is indistinguishable from a random uuid inside W1", async () => {
    for (const method of ["PATCH", "DELETE"] as const) {
      for (const projectId of [p2Id, randomUUID()]) {
        const response = await call(world.app, {
          method,
          url: `/v1/workspaces/${w1Id}/projects/${projectId}`,
          cookie: cookies.a,
          ...(method === "PATCH" ? { payload: { name: "probe" } } : {}),
        });
        expectError(response, 404, "project_not_found");
      }
    }
    for (const projectId of [p2Id, randomUUID()]) {
      const response = await call(world.app, {
        method: "PATCH",
        url: `/v1/workspaces/${w1Id}/active-project`,
        cookie: cookies.a,
        payload: { projectId },
      });
      expectError(response, 404, "project_not_found");
    }
  });

  it("archiving another workspace's project is indistinguishable from a random uuid", async () => {
    // C owns W2 and aims W1's real project id at the archive routes.
    for (const action of ["archive", "unarchive"] as const) {
      for (const projectId of [p1Id, randomUUID()]) {
        const response = await call(world.app, {
          method: "POST",
          url: `/v1/workspaces/${w2Id}/projects/${projectId}/${action}`,
          cookie: cookies.c,
        });
        expectError(response, 404, "project_not_found");
      }
    }
    const listed = await call(world.app, {
      method: "GET",
      url: `/v1/workspaces/${w1Id}/projects`,
      cookie: cookies.a,
    });
    const p1 = (
      listed.json() as {
        projects: { id: string; archivedAt: string | null }[];
      }
    ).projects.find((project) => project.id === p1Id);
    expect(p1?.archivedAt).toBeNull();
  });

  it("W1's preparation and model impact are indistinguishable from a random uuid inside W2", async () => {
    // A writes a manual table, a preparation and a model in W1; C (owner of
    // W2) aims their real ids at W2's impact routes.
    const source = await call(world.app, {
      method: "POST",
      url: `/v1/workspaces/${w1Id}/data/manual`,
      cookie: cookies.a,
      payload: {
        definition: {
          key: "probe",
          name: "Probe",
          version: 1,
          mode: "snapshot",
          grain: "one row",
          keyFields: ["id"],
          retentionDays: 30,
          fields: [
            {
              id: "id",
              name: "ID",
              type: "string",
              nullable: false,
              classification: "internal",
            },
          ],
        },
        records: [{ values: { id: "one" } }],
      },
    });
    expect(source.statusCode, source.body).toBe(200);
    const datasetId = (source.json() as { datasetId: string }).datasetId;
    const prep = await call(world.app, {
      method: "POST",
      url: `/v1/workspaces/${w1Id}/data/preparations`,
      cookie: cookies.a,
      payload: {
        name: "Probe",
        graph: {
          version: 1,
          nodes: [{ id: "source", type: "source", datasetId }],
          outputs: ["source"],
        },
      },
    });
    expect(prep.statusCode, prep.body).toBe(200);
    const model = await call(world.app, {
      method: "POST",
      url: `/v1/workspaces/${w1Id}/data/models`,
      cookie: cookies.a,
      payload: {
        name: "Probe",
        definition: {
          version: 1,
          datasets: [datasetId],
          relationships: [],
          dimensions: [],
          measures: [
            {
              id: "rows",
              name: "Rows",
              kind: "aggregate",
              datasetId,
              aggregate: { id: "rows", name: "Rows", op: "count" },
            },
          ],
        },
      },
    });
    expect(model.statusCode, model.body).toBe(200);
    const probes = [
      [
        "preparations",
        (prep.json() as { preparation: { id: string } }).preparation.id,
        "",
      ],
      ["models", (model.json() as { model: { id: string } }).model.id, ""],
      [
        "models",
        (model.json() as { model: { id: string } }).model.id,
        "?measureId=rows",
      ],
    ] as const;
    for (const [kind, realId, query] of probes) {
      const [real, ghost] = await Promise.all(
        [realId, randomUUID()].map((id) =>
          call(world.app, {
            method: "GET",
            url: `/v1/workspaces/${w2Id}/data/${kind}/${id}/impact${query}`,
            cookie: cookies.c,
          }),
        ),
      );
      expect(real!.statusCode, `${kind} ${query}`).toBe(404);
      expect(real!.json()).toEqual(ghost!.json());
      expect(real!.headers["content-type"]).toBe(
        ghost!.headers["content-type"],
      );
      expect(real!.body).not.toContain(realId);
    }
  });

  it("a user who is not a W1 member is indistinguishable from a random uuid", async () => {
    for (const target of [userIds.c, randomUUID()]) {
      expectError(
        await call(world.app, {
          method: "PATCH",
          url: `/v1/workspaces/${w1Id}/members/${target}`,
          cookie: cookies.a,
          payload: { role: "viewer" },
        }),
        404,
        "member_not_found",
      );
      expectError(
        await call(world.app, {
          method: "DELETE",
          url: `/v1/workspaces/${w1Id}/members/${target}`,
          cookie: cookies.a,
        }),
        404,
        "member_not_found",
      );
    }
  });

  it("W2's store-template install is indistinguishable from a random uuid inside W1", async () => {
    // A store-template install of W2, written as the owner (no connections
    // needed: W1 must not get far enough to read it).
    const requestId = randomUUID();
    await world.admin`insert into data_template_installs
      (workspace_id, request_id, request_hash, result)
      values (${w2Id}, ${requestId}, ${"0".repeat(64)}, ${world.admin.json({})})`;
    for (const id of [requestId, randomUUID()]) {
      expectError(
        await call(world.app, {
          method: "GET",
          url: `/v1/workspaces/${w1Id}/dashboard-templates/stores/installs/${id}/update`,
          cookie: cookies.a,
        }),
        404,
        "store_template_not_found",
      );
      // Its product settings (#708), read and written.
      expectError(
        await call(world.app, {
          method: "GET",
          url: `/v1/workspaces/${w1Id}/dashboard-templates/stores/installs/${id}/products`,
          cookie: cookies.a,
        }),
        404,
        "store_template_not_found",
      );
      expectError(
        await call(world.app, {
          method: "PUT",
          url: `/v1/workspaces/${w1Id}/dashboard-templates/stores/installs/${id}/products`,
          cookie: cookies.a,
          payload: {
            products: [{ productId: "x:y", pricing: "paid", website: null }],
          },
        }),
        404,
        "store_template_not_found",
      );
      // Its icon retry (#740): no fetch for another workspace's install.
      expectError(
        await call(world.app, {
          method: "POST",
          url: `/v1/workspaces/${w1Id}/dashboard-templates/stores/installs/${id}/products/icons`,
          cookie: cookies.a,
        }),
        404,
        "store_template_not_found",
      );
    }
    const listed = await call(world.app, {
      method: "GET",
      url: `/v1/workspaces/${w1Id}/dashboard-templates/stores/installs`,
      cookie: cookies.a,
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json()).toEqual({ installs: [] });
  });
});

describe("malformed identifiers", () => {
  const nasty = [
    "not-a-uuid",
    "' OR '1'='1",
    "1; DROP TABLE workspaces; --",
    "null%00byte",
    "..%2f..%2fworkspaces",
    "x".repeat(500),
  ];

  it("never 500s and never leaks data for workspace-id position", async () => {
    for (const raw of nasty) {
      for (const cookie of [cookies.a, cookies.c]) {
        const response = await call(world.app, {
          method: "GET",
          url: `/v1/workspaces/${encodeURIComponent(raw)}`,
          cookie,
        });
        // Oversized segments may be rejected as 414 by the router; anything
        // below 500 without data is acceptable.
        expect(response.statusCode, raw).toBeLessThan(500);
        if (response.statusCode === 404) {
          expectError(response, 404, "workspace_not_found");
        }
        expect(response.body).not.toContain(w1Id);
      }
    }
    // Trailing-slash / empty-segment URL: routing-level 404 is fine, 500 is not.
    const empty = await call(world.app, {
      method: "GET",
      url: "/v1/workspaces/",
      cookie: cookies.c,
    });
    expect(empty.statusCode).toBeLessThan(500);
    expect(JSON.stringify(empty.json())).not.toContain(w1Id);
  });

  it("never 500s for member and project id positions", async () => {
    for (const raw of nasty) {
      const id = encodeURIComponent(raw);
      for (const [kind, path] of [
        ["member", `/v1/workspaces/${w1Id}/members/${id}`],
        ["project", `/v1/workspaces/${w1Id}/projects/${id}`],
      ] as const) {
        const response = await call(world.app, {
          method: "DELETE",
          url: path,
          cookie: cookies.a,
        });
        expect(response.statusCode, `${kind} ${raw}`).toBeLessThan(500);
        if (response.statusCode === 404) {
          expectError(response, 404, `${kind}_not_found`);
        }
      }
    }
  });
});

describe("count and list oracles", () => {
  it("workspace lists contain only the caller's own memberships", async () => {
    const list = workspaceListResponseSchema.parse(
      (
        await call(world.app, {
          method: "GET",
          url: "/v1/workspaces",
          cookie: cookies.c,
        })
      ).json(),
    );
    expect(list.workspaces).toEqual([
      { id: w2Id, name: "W2", role: "owner", activeProjectId: null },
    ]);
  });

  it("responses to C never mention W1 identifiers (and vice versa)", async () => {
    const asC = await call(world.app, {
      method: "GET",
      url: "/v1/me",
      cookie: cookies.c,
    });
    const meC = meResponseSchema.parse(asC.json());
    expect(meC.memberships.map((m) => m.workspaceId)).toEqual([w2Id]);
    for (const leaked of [w1Id, p1Id]) {
      expect(asC.body).not.toContain(leaked);
    }

    const asA = await call(world.app, {
      method: "GET",
      url: "/v1/me",
      cookie: cookies.a,
    });
    for (const leaked of [w2Id, w3Id, p2Id]) {
      expect(asA.body).not.toContain(leaked);
    }
  });
});

describe("member invitations reveal no account existence", () => {
  // Formerly an accepted trade-off (direct add answered 404 user_not_found):
  // invitations answer identically whether or not an account exists.
  it("inviting an unknown and an existing address look the same", async () => {
    const shape = async (email: string) => {
      const response = await call(world.app, {
        method: "POST",
        url: `/v1/workspaces/${w3Id}/invitations`,
        cookie: cookies.d,
        payload: { email, role: "viewer" },
      });
      const body = response.json<{
        invitation: Record<string, unknown>;
        inviteUrl: string | null;
      }>();
      return {
        status: response.statusCode,
        keys: Object.keys(body.invitation).sort(),
        hasUrl: body.inviteUrl !== null,
      };
    };
    expect(await shape("ghost@example.com")).toEqual(
      await shape("b@example.com"),
    );
  });
});

describe("role escalation attempts", () => {
  it("editor cannot reach owner/admin actions or self-promote", async () => {
    const forbidden: Array<Omit<Call, "cookie">> = [
      {
        method: "PATCH",
        url: `/v1/workspaces/${w1Id}`,
        payload: { name: "Hijack" },
      },
      {
        method: "POST",
        url: `/v1/workspaces/${w1Id}/invitations`,
        payload: { email: "outsider@example.com", role: "viewer" },
      },
      {
        method: "PATCH",
        url: `/v1/workspaces/${w1Id}/members/${userIds.adm}`,
        payload: { role: "viewer" },
      },
      {
        method: "DELETE",
        url: `/v1/workspaces/${w1Id}/members/${userIds.adm}`,
      },
      { method: "DELETE", url: `/v1/workspaces/${w1Id}/projects/${p1Id}` },
      { method: "GET", url: `/v1/workspaces/${w1Id}/audit-events` },
      {
        method: "PATCH",
        url: `/v1/workspaces/${w1Id}/members/${userIds.b}`,
        payload: { role: "admin" },
      },
      {
        method: "PATCH",
        url: `/v1/workspaces/${w1Id}/members/${userIds.b}`,
        payload: { role: "owner" },
      },
    ];
    for (const req of forbidden) {
      expectError(
        await call(world.app, { ...req, cookie: cookies.b }),
        403,
        "forbidden",
      );
    }
  });

  it("admin cannot grant, change, or remove the owner role", async () => {
    const forbidden: Array<Omit<Call, "cookie">> = [
      {
        method: "POST",
        url: `/v1/workspaces/${w1Id}/invitations`,
        payload: { email: "outsider@example.com", role: "owner" },
      },
      {
        method: "PATCH",
        url: `/v1/workspaces/${w1Id}/members/${userIds.a}`,
        payload: { role: "viewer" },
      },
      { method: "DELETE", url: `/v1/workspaces/${w1Id}/members/${userIds.a}` },
      {
        method: "PATCH",
        url: `/v1/workspaces/${w1Id}/members/${userIds.adm}`,
        payload: { role: "owner" },
      },
    ];
    for (const req of forbidden) {
      expectError(
        await call(world.app, { ...req, cookie: cookies.adm }),
        403,
        "forbidden",
      );
    }
  });
});

describe("non-member with a valid session", () => {
  it("a stolen-looking session without membership only ever sees 404/empty", async () => {
    for (const req of [
      { method: "GET", url: `/v1/workspaces/${w1Id}` },
      { method: "GET", url: `/v1/workspaces/${w2Id}` },
      { method: "GET", url: `/v1/workspaces/${w1Id}/members` },
      { method: "GET", url: `/v1/workspaces/${w1Id}/projects` },
      { method: "GET", url: `/v1/workspaces/${w1Id}/audit-events` },
      {
        method: "POST",
        url: `/v1/workspaces/${w1Id}/projects`,
        payload: { name: "x" },
      },
      {
        method: "PATCH",
        url: `/v1/workspaces/${w1Id}/active-project`,
        payload: { projectId: p1Id },
      },
    ] as const) {
      expectError(
        await call(world.app, { ...req, cookie: cookies.outsider }),
        404,
        "workspace_not_found",
      );
    }
    const list = workspaceListResponseSchema.parse(
      (
        await call(world.app, {
          method: "GET",
          url: "/v1/workspaces",
          cookie: cookies.outsider,
        })
      ).json(),
    );
    expect(list.workspaces).toEqual([]);
  });

  it("A's valid session presented against W2 yields 404, not data", async () => {
    expectError(
      await call(world.app, {
        method: "GET",
        url: `/v1/workspaces/${w2Id}`,
        cookie: cookies.a,
      }),
      404,
      "workspace_not_found",
    );
    expectError(
      await call(world.app, {
        method: "PATCH",
        url: `/v1/workspaces/${w2Id}`,
        cookie: cookies.a,
        payload: { name: "Hijack" },
      }),
      404,
      "workspace_not_found",
    );
  });

  it("a member cannot select another workspace's project as active", async () => {
    expectError(
      await call(world.app, {
        method: "PATCH",
        url: `/v1/workspaces/${w2Id}/active-project`,
        cookie: cookies.c,
        payload: { projectId: p1Id },
      }),
      404,
      "project_not_found",
    );
    const list = workspaceListResponseSchema.parse(
      (
        await call(world.app, {
          method: "GET",
          url: "/v1/workspaces",
          cookie: cookies.c,
        })
      ).json(),
    );
    expect(list.workspaces[0]!.activeProjectId).toBeNull();
  });
});

describe("session attacks", () => {
  it("a revoked session fails everywhere the old cookie is replayed", async () => {
    const cookie = await signUpUser(
      world.app,
      "revokee@example.com",
      "revokee",
    );
    expect(
      (await call(world.app, { method: "GET", url: "/v1/me", cookie }))
        .statusCode,
    ).toBe(200);

    // A browser sends its origin; better-auth checks it on cookie requests.
    const signOut = await world.app.inject({
      method: "POST",
      url: "/api/auth/sign-out",
      headers: { cookie, origin: "http://localhost:3000" },
    });
    expect(signOut.statusCode).toBe(200);

    for (const url of ["/v1/me", "/v1/workspaces"]) {
      expectError(
        await call(world.app, { method: "GET", url, cookie }),
        401,
        "unauthorized",
      );
    }
    const getSession = await call(world.app, {
      method: "GET",
      url: "/api/auth/get-session",
      cookie,
    });
    expect(getSession.statusCode).toBe(200);
    expect(getSession.body).toBe("null");
  });

  it("tampered or forged session cookies are rejected", async () => {
    const valid = cookies.a;
    const value = valid.split("=")[1]!;
    const flip = (s: string, at: number) =>
      s.slice(0, at) + (s[at] === "a" ? "b" : "a") + s.slice(at + 1);
    const forged = [
      // Token portion mutated (session lookup miss).
      `better-auth.session_token=${flip(value, 1)}`,
      // Signature portion mutated (signature mismatch).
      `better-auth.session_token=${flip(value, value.length - 2)}`,
      "better-auth.session_token=forged-token-value",
      "better-auth.session_token=",
    ];
    for (const cookie of forged) {
      for (const url of [
        "/v1/me",
        "/v1/workspaces",
        `/v1/workspaces/${w1Id}`,
      ]) {
        expectError(
          await call(world.app, { method: "GET", url, cookie }),
          401,
          "unauthorized",
        );
      }
    }
  });
});

describe("audit isolation", () => {
  it("workspace audit logs never contain each other's events", async () => {
    // Distinctive marker actions in each workspace.
    expect(
      (
        await call(world.app, {
          method: "PATCH",
          url: `/v1/workspaces/${w1Id}`,
          cookie: cookies.a,
          payload: { name: "W1-marker-alpha" },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await call(world.app, {
          method: "PATCH",
          url: `/v1/workspaces/${w2Id}`,
          cookie: cookies.c,
          payload: { name: "W2-marker-beta" },
        })
      ).statusCode,
    ).toBe(200);

    const w1Events = auditEventListResponseSchema.parse(
      (
        await call(world.app, {
          method: "GET",
          url: `/v1/workspaces/${w1Id}/audit-events`,
          cookie: cookies.a,
        })
      ).json(),
    ).events;
    const w2Events = auditEventListResponseSchema.parse(
      (
        await call(world.app, {
          method: "GET",
          url: `/v1/workspaces/${w2Id}/audit-events`,
          cookie: cookies.c,
        })
      ).json(),
    ).events;

    const w1Names = new Set(w1Events.map((e) => JSON.stringify(e.metadata)));
    const w2Names = new Set(w2Events.map((e) => JSON.stringify(e.metadata)));
    expect([...w1Names].join()).toContain("W1-marker-alpha");
    expect([...w1Names].join()).not.toContain("W2-marker-beta");
    expect([...w2Names].join()).toContain("W2-marker-beta");
    expect([...w2Names].join()).not.toContain("W1-marker-alpha");

    const w1Ids = new Set(w1Events.map((e) => e.id));
    expect(w2Events.some((e) => w1Ids.has(e.id))).toBe(false);
  });

  it("installation-level auth.login rows are unreachable via tenant routes", async () => {
    const rows = await world.admin`
      select count(*)::int as count from audit_events
      where action = 'auth.login' and workspace_id is null
    `;
    expect(rows[0]!.count).toBeGreaterThan(0);

    for (const [workspaceId, cookie] of [
      [w1Id, cookies.a],
      [w2Id, cookies.c],
    ] as const) {
      const { events } = auditEventListResponseSchema.parse(
        (
          await call(world.app, {
            method: "GET",
            url: `/v1/workspaces/${workspaceId}/audit-events`,
            cookie,
          })
        ).json(),
      );
      expect(events.some((e) => e.action === "auth.login")).toBe(false);
    }
  });
});

describe("OAuth records (ADR 0012)", () => {
  it("never surface in, or reach from, another workspace", async () => {
    // W1 owns a connection with an OAuth grant and a pending authorization.
    const created = await call(world.app, {
      method: "POST",
      url: `/v1/workspaces/${w1Id}/connections`,
      cookie: cookies.a,
      payload: { connectorId: "demo", name: "W1 Google", config: {} },
    });
    expect(created.statusCode).toBe(200);
    const connectionId = (created.json() as { connection: { id: string } })
      .connection.id;
    await world.admin`
      insert into connection_oauth
        (connection_id, workspace_id, provider, account_sub, account_email, granted_scopes)
      values (${connectionId}, ${w1Id}, 'google', 'w1-sub', 'w1-marker@example.com', '{openid}')`;
    await world.admin`
      insert into oauth_authorizations
        (workspace_id, user_id, provider, connector_id, connection_id, purpose,
         return_path, state_hash, nonce, code_verifier_encrypted, expires_at)
      values (${w1Id}, ${userIds.a}, 'google', 'demo', ${connectionId}, 'reauthorize',
              '/', ${randomUUID()}, 'n', '\\x00', now() + interval '10 minutes')`;

    // W2's owner sees neither through the API…
    const w2List = await call(world.app, {
      method: "GET",
      url: `/v1/workspaces/${w2Id}/connections`,
      cookie: cookies.c,
    });
    expect(w2List.statusCode).toBe(200);
    expect(w2List.body).not.toContain("w1-marker");
    expectError(
      await call(world.app, {
        method: "GET",
        url: `/v1/workspaces/${w2Id}/connections/${connectionId}`,
        cookie: cookies.c,
      }),
      404,
      "connection_not_found",
    );

    // …nor as the application role in W2's tenant context.
    const raw = createRawSqlClient(world.appUrl, { max: 1 });
    try {
      await raw.begin(async (tx) => {
        await tx`select set_config('app.workspace_id', ${w2Id}, true)`;
        expect(await tx`select * from connection_oauth`).toHaveLength(0);
        expect(await tx`select * from oauth_authorizations`).toHaveLength(0);
        const updated = await tx`
          update connection_oauth set account_email = 'hijacked@example.com'
          returning connection_id`;
        expect(updated).toHaveLength(0);
      });
    } finally {
      await raw.end({ timeout: 5 }).catch(() => undefined);
    }

    // W1's owner sees the linked account.
    const w1Detail = await call(world.app, {
      method: "GET",
      url: `/v1/workspaces/${w1Id}/connections/${connectionId}`,
      cookie: cookies.a,
    });
    expect(w1Detail.body).toContain("w1-marker@example.com");
  });
});

describe("sync runs", () => {
  it("a member of workspace A gets 404 for B's sync runs, and A's list never contains a run of B", async () => {
    const w1Conn = await call(world.app, {
      method: "POST",
      url: `/v1/workspaces/${w1Id}/connections`,
      cookie: cookies.a,
      payload: {
        connectorId: "demo",
        name: "Runs W1",
        config: { seed: 1, resources: 1 },
      },
    });
    expect(w1Conn.statusCode, w1Conn.body).toBe(200);
    const w1ConnId = (w1Conn.json() as { connection: { id: string } })
      .connection.id;
    const w2Conn = await call(world.app, {
      method: "POST",
      url: `/v1/workspaces/${w2Id}/connections`,
      cookie: cookies.c,
      payload: {
        connectorId: "demo",
        name: "Runs W2",
        config: { seed: 1, resources: 1 },
      },
    });
    expect(w2Conn.statusCode, w2Conn.body).toBe(200);
    const w2ConnId = (w2Conn.json() as { connection: { id: string } })
      .connection.id;
    for (const [workspace, connection] of [
      [w1Id, w1ConnId],
      [w2Id, w2ConnId],
    ] as const) {
      await world.admin`
        insert into sync_runs
          (workspace_id, connection_id, mode, requested_from, requested_to,
           attempt, status, started_at)
        values (${workspace}, ${connection}, 'incremental', now(), now(),
           1, 'failed', now())`;
    }

    expectError(
      await call(world.app, {
        method: "GET",
        url: `/v1/workspaces/${w2Id}/sync-runs`,
        cookie: cookies.a,
      }),
      404,
      "workspace_not_found",
    );

    for (const query of ["", `?connectionId=${w2ConnId}`]) {
      const listed = await call(world.app, {
        method: "GET",
        url: `/v1/workspaces/${w1Id}/sync-runs${query}`,
        cookie: cookies.a,
      });
      expect(listed.statusCode).toBe(200);
      expect(listed.body).not.toContain(w2ConnId);
      expect(listed.body).not.toContain("Runs W2");
      const parsed = listed.json() as {
        runs: { connectionId: string }[];
        total: number;
      };
      if (query === "") {
        expect(parsed.runs.map((r) => r.connectionId)).toEqual([w1ConnId]);
      } else {
        expect(parsed.runs).toEqual([]);
        expect(parsed.total).toBe(0);
      }
    }
  });
});
