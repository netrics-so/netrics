import type { FastifyInstance, InjectOptions } from "fastify";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { TERMS_ACCEPTED_HEADER } from "@netrics/contracts";
import {
  createDatabase,
  createRawSqlClient,
  type Database,
  type Sql,
} from "@netrics/database";

import { buildApp } from "./app.js";
import { INVITATION_TOKEN_HEADER, createAuthService } from "./auth/index.js";
import { loadConfig } from "./env.js";
import type { Mailer } from "./mail/mailer.js";
import { SETUP_TOKEN_HEADER, prepareInstallationSetup } from "./setup.js";
import { confirmTestUser } from "./test-helpers.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Terms acceptance, the server side (milestone 18): with both addresses
// configured, every account creation except the first setup carries the
// header with exactly those addresses, else no account exists; the
// acceptance is stored with the account and audited; without addresses
// nothing is asked or stored. Review Focus 5.

type InjectResponse = Awaited<ReturnType<FastifyInstance["inject"]>>;

const PASSWORD = "password-12345";
const TERMS_URL = "https://example.org/legal/terms-v2";
const PRIVACY_URL = "https://example.org/legal/privacy-v2";
const ACCEPTED = `${TERMS_URL} ${PRIVACY_URL}`;
const TERMS = { termsUrl: TERMS_URL, privacyUrl: PRIVACY_URL };

interface Instance {
  app: FastifyInstance;
  db: Database;
  admin: Sql;
  mails: Array<{ kind: string; to: string; url: string }>;
  setupToken: string | null;
}

/** Every log line of every instance, and of the library's own logger. */
const logs: string[] = [];
const instances: Instance[] = [];

async function createInstance(opts: {
  terms: boolean;
  signup: "open" | "closed";
  delivers?: boolean;
}): Promise<Instance> {
  const testDb = await createTestDatabase();
  const config = loadConfig({
    DATABASE_URL: testDb.appUrl,
    LOG_LEVEL: "info",
    BETTER_AUTH_URL: "http://localhost:3001",
    WEB_ORIGIN: "http://localhost:3000",
    NETRICS_SIGNUP: opts.signup,
    ...(opts.terms
      ? { NETRICS_TERMS_URL: TERMS_URL, NETRICS_PRIVACY_URL: PRIVACY_URL }
      : {}),
  });
  const db = createDatabase(testDb.appUrl);
  const logger = pino(
    { level: "trace" },
    { write: (line: string) => logs.push(line) },
  );
  const mails: Instance["mails"] = [];
  const mailer: Mailer = {
    delivers: opts.delivers ?? false,
    async sendVerificationEmail({ to, url }) {
      mails.push({ kind: "verification", to, url });
    },
    async sendPasswordResetEmail({ to, url }) {
      mails.push({ kind: "password-reset", to, url });
    },
    async sendInvitationEmail({ to, url }) {
      mails.push({ kind: "invitation", to, url });
    },
  };
  const app = await buildApp(config, {
    db,
    mailer,
    logger,
    checkDb: async () => true,
    authService: createAuthService(config, db, { logger, mailer }),
  });
  let setupToken: string | null = null;
  if (opts.signup === "closed") {
    const at = logs.length;
    await prepareInstallationSetup(config, db, logger);
    const line = logs.slice(at).find((l) => l.includes("setupUrl"))!;
    const { setupUrl } = JSON.parse(line) as { setupUrl: string };
    setupToken = new URL(setupUrl).searchParams.get("token");
  }
  const instance: Instance = {
    app,
    db,
    admin: createRawSqlClient(testDb.adminUrl, { max: 1 }),
    mails,
    setupToken,
  };
  instances.push(instance);
  return instance;
}

const consoleMethods = ["log", "info", "warn", "error", "debug"] as const;

beforeAll(() => {
  for (const method of consoleMethods) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logs.push(args.map((arg) => String(arg)).join(" "));
    });
  }
});

afterAll(async () => {
  vi.restoreAllMocks();
  for (const { app, db, admin } of instances) {
    await app.close();
    await db.$client.end({ timeout: 5 }).catch(() => undefined);
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
});

function call(
  inst: Instance,
  method: InjectOptions["method"],
  url: string,
  options: {
    cookie?: string | null;
    payload?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<InjectResponse> {
  return inst.app.inject({
    method,
    url,
    headers: {
      ...options.headers,
      ...(options.cookie ? { cookie: options.cookie } : {}),
    },
    ...(options.payload !== undefined
      ? { payload: options.payload as InjectOptions["payload"] }
      : {}),
  });
}

function sessionCookie(response: InjectResponse): string | null {
  const header = response.headers["set-cookie"];
  return (
    (Array.isArray(header) ? header : [header])
      .find((c) => c?.startsWith("better-auth.session_token="))
      ?.split(";")[0] ?? null
  );
}

function trySignUp(
  inst: Instance,
  email: string,
  headers: Record<string, string> = {},
): Promise<InjectResponse> {
  return call(inst, "POST", "/api/auth/sign-up/email", {
    payload: { name: email.split("@")[0], email, password: PASSWORD },
    headers,
  });
}

async function signUp(
  inst: Instance,
  email: string,
  headers: Record<string, string> = {},
): Promise<string> {
  const response = await trySignUp(inst, email, headers);
  expect(response.statusCode).toBe(200);
  return sessionCookie(response)!;
}

/** 400 TERMS_NOT_ACCEPTED, no session, and neither row for the address. */
async function expectRefused(
  inst: Instance,
  response: InjectResponse,
  email: string,
) {
  expect(response.statusCode).toBe(400);
  expect(response.json()).toMatchObject({
    code: "TERMS_NOT_ACCEPTED",
    message: "The terms were not accepted.",
  });
  expect(sessionCookie(response)).toBeNull();
  expect(
    await inst.admin`select id from auth."user" where email = ${email}`,
  ).toHaveLength(0);
  expect(
    await inst.admin`select id from users where email = ${email}`,
  ).toHaveLength(0);
}

async function termsColumns(inst: Instance, email: string) {
  const [row] = await inst.admin`
    select id, terms_accepted_at, terms_url, privacy_url
    from users where email = ${email}`;
  expect(row).toBeDefined();
  return row!;
}

async function termsEvents(inst: Instance, userId?: string) {
  return userId
    ? inst.admin`
        select workspace_id, actor_user_id, target, metadata
        from audit_events
        where action = 'terms.accepted' and actor_user_id = ${userId}`
    : inst.admin`
        select actor_user_id from audit_events
        where action = 'terms.accepted'`;
}

async function expectNoAcceptance(inst: Instance, email: string) {
  const row = await termsColumns(inst, email);
  expect([row.terms_accepted_at, row.terms_url, row.privacy_url]).toEqual([
    null,
    null,
    null,
  ]);
  expect(await termsEvents(inst, row.id as string)).toHaveLength(0);
}

async function expectAccepted(
  inst: Instance,
  email: string,
  window: { from: Date; to: Date },
) {
  const row = await termsColumns(inst, email);
  expect(row.terms_url).toBe(TERMS_URL);
  expect(row.privacy_url).toBe(PRIVACY_URL);
  const at = row.terms_accepted_at as Date;
  expect(at.getTime()).toBeGreaterThanOrEqual(window.from.getTime() - 1000);
  expect(at.getTime()).toBeLessThanOrEqual(window.to.getTime() + 1000);
  const events = await termsEvents(inst, row.id as string);
  expect(events).toHaveLength(1);
  expect(events[0]).toEqual({
    workspace_id: null,
    actor_user_id: row.id,
    target: row.id,
    metadata: { termsUrl: TERMS_URL, privacyUrl: PRIVACY_URL },
  });
}

/** An owner with a workspace on `inst`, and an invitation token for `email`. */
async function invite(
  inst: Instance,
  ownerCookie: string,
  email: string,
): Promise<string> {
  const me = await call(inst, "GET", "/v1/me", { cookie: ownerCookie });
  let workspaceId = me.json<{ memberships: Array<{ workspaceId: string }> }>()
    .memberships[0]?.workspaceId;
  if (!workspaceId) {
    const created = await call(inst, "POST", "/v1/workspaces", {
      cookie: ownerCookie,
      payload: { name: "Team" },
    });
    expect(created.statusCode).toBe(200);
    workspaceId = created.json<{ workspace: { id: string } }>().workspace.id;
  }
  const invited = await call(
    inst,
    "POST",
    `/v1/workspaces/${workspaceId}/invitations`,
    { cookie: ownerCookie, payload: { email, role: "viewer" } },
  );
  expect(invited.statusCode).toBe(200);
  const manual = invited.json<{ inviteUrl: string | null }>().inviteUrl;
  const url =
    manual ??
    inst.mails.filter((m) => m.kind === "invitation" && m.to === email).at(-1)!
      .url;
  return new URL(url).pathname.split("/").pop()!;
}

let open: Instance;
let closed: Instance;
let plain: Instance;

beforeAll(async () => {
  [open, closed, plain] = await Promise.all([
    createInstance({ terms: true, signup: "open" }),
    // Mail delivers here: the invitation is emailed.
    createInstance({ terms: true, signup: "closed", delivers: true }),
    createInstance({ terms: false, signup: "open" }),
  ]);
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

vi.setConfig({ testTimeout: 30_000 });

describe("open sign-up with terms", () => {
  it("sign-up without the header, with one address and with other addresses is 400 TERMS_NOT_ACCEPTED and no auth user and no users row exists afterwards", async () => {
    const marker = "terms-marker-7f3a";
    const cases: Array<[string, Record<string, string>]> = [
      ["no header", {}],
      ["empty", { [TERMS_ACCEPTED_HEADER]: "" }],
      ["terms only", { [TERMS_ACCEPTED_HEADER]: TERMS_URL }],
      ["privacy only", { [TERMS_ACCEPTED_HEADER]: PRIVACY_URL }],
      ["swapped", { [TERMS_ACCEPTED_HEADER]: `${PRIVACY_URL} ${TERMS_URL}` }],
      [
        "older addresses",
        {
          [TERMS_ACCEPTED_HEADER]:
            "https://example.org/legal/terms-v1 https://example.org/legal/privacy-v1",
        },
      ],
      ["other case", { [TERMS_ACCEPTED_HEADER]: ACCEPTED.toUpperCase() }],
      // A leading or trailing space is not part of a header's value over
      // HTTP (RFC 9110 5.5): Node and the Fetch Headers the library reads
      // strip it before any code sees it, so it cannot be sent. The pure
      // comparison refuses it all the same (auth/terms.test.ts).
      [
        "other addresses",
        {
          [TERMS_ACCEPTED_HEADER]: `https://example.org/${marker} https://example.org/${marker}`,
        },
      ],
    ];
    const at = logs.length;
    for (const [name, headers] of cases) {
      const email = `refused-${name.replace(/ /g, "-")}@example.org`;
      await expectRefused(open, await trySignUp(open, email, headers), email);
    }
    // The header's value is never logged.
    expect(logs.slice(at).join("\n")).not.toContain(marker);
    expect(await termsEvents(open)).toHaveLength(0);
  });

  it("with the right header the three columns are written and the audit event exists", async () => {
    const from = new Date();
    await signUp(open, "accepted@example.org", {
      [TERMS_ACCEPTED_HEADER]: ACCEPTED,
    });
    await expectAccepted(open, "accepted@example.org", {
      from,
      to: new Date(),
    });
  });

  it("a setup-token header on an open installation does not exempt: 400 without the terms header", async () => {
    const email = "setup-header@example.org";
    await expectRefused(
      open,
      await trySignUp(open, email, {
        [SETUP_TOKEN_HEADER]: "a-setup-token-of-24-chars-or-more",
      }),
      email,
    );
  });
});

describe("the invitation's sign-up is checked the same way (closed and open sign-up)", () => {
  it("open sign-up, a link invitation", async () => {
    const owner = await signUp(open, "open-owner@example.org", {
      [TERMS_ACCEPTED_HEADER]: ACCEPTED,
    });
    const token = await invite(open, owner, "open-guest@example.org");
    await expectRefused(
      open,
      await trySignUp(open, "open-guest@example.org", {
        [INVITATION_TOKEN_HEADER]: token,
      }),
      "open-guest@example.org",
    );
    await expectRefused(
      open,
      await trySignUp(open, "open-guest@example.org", {
        [INVITATION_TOKEN_HEADER]: token,
        [TERMS_ACCEPTED_HEADER]: `${PRIVACY_URL} ${TERMS_URL}`,
      }),
      "open-guest@example.org",
    );
    const from = new Date();
    await signUp(open, "open-guest@example.org", {
      [INVITATION_TOKEN_HEADER]: token,
      [TERMS_ACCEPTED_HEADER]: ACCEPTED,
    });
    await expectAccepted(open, "open-guest@example.org", {
      from,
      to: new Date(),
    });
  });

  it("closed sign-up: first setup is exempt and stores nulls, an emailed invitation is checked", async () => {
    // First setup without the terms header: the setup token was consumed
    // for this account, which is the only exemption.
    const owner = await signUp(closed, "closed-owner@example.org", {
      [SETUP_TOKEN_HEADER]: closed.setupToken!,
    });
    await expectNoAcceptance(closed, "closed-owner@example.org");
    await confirmTestUser(closed.db, "closed-owner@example.org");

    const token = await invite(closed, owner, "closed-guest@example.org");
    await expectRefused(
      closed,
      await trySignUp(closed, "closed-guest@example.org", {
        [INVITATION_TOKEN_HEADER]: token,
      }),
      "closed-guest@example.org",
    );
    // The used setup token, sent again with the invitation, exempts nothing.
    await expectRefused(
      closed,
      await trySignUp(closed, "closed-guest@example.org", {
        [INVITATION_TOKEN_HEADER]: token,
        [SETUP_TOKEN_HEADER]: closed.setupToken!,
      }),
      "closed-guest@example.org",
    );
    const from = new Date();
    await signUp(closed, "closed-guest@example.org", {
      [INVITATION_TOKEN_HEADER]: token,
      [TERMS_ACCEPTED_HEADER]: ACCEPTED,
    });
    await expectAccepted(closed, "closed-guest@example.org", {
      from,
      to: new Date(),
    });
  });
});

describe("first setup", () => {
  it(
    "first setup is exempt and stores nulls, also when it sends the terms header",
    async () => {
      const setup = await createInstance({ terms: true, signup: "closed" });
      await signUp(setup, "setup-owner@example.org", {
        [SETUP_TOKEN_HEADER]: setup.setupToken!,
        [TERMS_ACCEPTED_HEADER]: ACCEPTED,
      });
      await expectNoAcceptance(setup, "setup-owner@example.org");
      // Without the setup token nobody else gets in on a closed
      // installation, terms or not.
      const other = await trySignUp(setup, "setup-other@example.org", {
        [TERMS_ACCEPTED_HEADER]: ACCEPTED,
      });
      expect(other.statusCode).toBe(403);
      expect(other.json()).toMatchObject({ code: "SIGNUP_DISABLED" });
    },
    TEST_DATABASE_SETUP_TIMEOUT_MS,
  );
});

describe("no addresses configured", () => {
  it("with no addresses configured nothing is asked and the columns stay null, with or without a header", async () => {
    await signUp(plain, "plain-none@example.org");
    await signUp(plain, "plain-header@example.org", {
      [TERMS_ACCEPTED_HEADER]: ACCEPTED,
    });
    await signUp(plain, "plain-other@example.org", {
      [TERMS_ACCEPTED_HEADER]: "anything at all",
    });
    for (const email of [
      "plain-none@example.org",
      "plain-header@example.org",
      "plain-other@example.org",
    ]) {
      await expectNoAcceptance(plain, email);
    }
    expect(await termsEvents(plain)).toHaveLength(0);
  });
});

describe("what is answered", () => {
  it("the setup status holds the two addresses, or null", async () => {
    expect((await call(open, "GET", "/v1/setup-status")).json()).toEqual({
      setupRequired: false,
      signup: "open",
      emailConfirmation: "off",
      terms: TERMS,
    });
    expect((await call(plain, "GET", "/v1/setup-status")).json()).toEqual({
      setupRequired: false,
      signup: "open",
      emailConfirmation: "off",
      terms: null,
    });
  });

  it("GET /v1/me holds no terms field", async () => {
    const cookie = await signUp(open, "me@example.org", {
      [TERMS_ACCEPTED_HEADER]: ACCEPTED,
    });
    const me = await call(open, "GET", "/v1/me", { cookie });
    expect(me.statusCode).toBe(200);
    expect(Object.keys(me.json<{ user: object }>().user).sort()).toEqual([
      "displayName",
      "email",
      "emailConfirmed",
      "id",
      "locale",
    ]);
    expect(me.body).not.toMatch(/terms|privacy/i);
  });
});
