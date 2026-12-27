import { createHmac } from "node:crypto";

import type { FastifyInstance, InjectOptions } from "fastify";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  createDatabase,
  createRawSqlClient,
  type Database,
  type Sql,
} from "@netrics/database";

import { buildApp } from "./app.js";
import { CLOSED_AUTH_PATHS } from "./auth/closed-paths.js";
import { EMAIL_CONFIRMATION_RATE_LIMIT } from "./auth/email-budget.js";
import { INVITATION_TOKEN_HEADER, createAuthService } from "./auth/index.js";
import { loadConfig } from "./env.js";
import { VERIFICATION_TTL_SECONDS } from "./link-lifetimes.js";
import type { Mailer } from "./mail/mailer.js";
import { SETUP_TOKEN_HEADER, prepareInstallationSetup } from "./setup.js";
import { confirmTestUser } from "./test-helpers.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Address confirmation, the server side (milestone 18): the gate on
// creating a workspace, the confirm route, the library's three routes
// closed in the bridge, the mail and its link, and accepting an emailed
// invitation. Review Focus 1, 2 and 5.

type InjectResponse = Awaited<ReturnType<FastifyInstance["inject"]>>;

const API_ORIGIN = "http://localhost:3001";
const WEB_ORIGIN = "http://localhost:3000";
const PASSWORD = "password-12345";

interface Mail {
  kind: "verification" | "invitation" | "password-reset";
  to: string;
  url: string;
}

interface Instance {
  app: FastifyInstance;
  db: Database;
  admin: Sql;
  mails: Mail[];
  setupToken: string | null;
}

/** Every log line of every instance, and of the library's own logger. */
const logs: string[] = [];
const instances: Instance[] = [];

async function createInstance(opts: {
  delivers: boolean;
  signup?: "open" | "closed";
}): Promise<Instance> {
  const testDb = await createTestDatabase();
  const config = loadConfig({
    DATABASE_URL: testDb.appUrl,
    // Not silent: the library's logger stays on (its lines are captured
    // below with the console).
    LOG_LEVEL: "info",
    BETTER_AUTH_URL: API_ORIGIN,
    WEB_ORIGIN,
    NETRICS_SIGNUP: opts.signup ?? "open",
  });
  const db = createDatabase(testDb.appUrl);
  const logger = pino(
    { level: "trace" },
    { write: (line: string) => logs.push(line) },
  );
  const mails: Mail[] = [];
  const mailer: Mailer = {
    delivers: opts.delivers,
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

async function signUp(
  inst: Instance,
  email: string,
  headers: Record<string, string> = {},
): Promise<string> {
  const response = await call(inst, "POST", "/api/auth/sign-up/email", {
    payload: { name: email.split("@")[0], email, password: PASSWORD },
    headers,
  });
  expect(response.statusCode).toBe(200);
  return sessionCookie(response)!;
}

function verificationMails(inst: Instance, to: string): Mail[] {
  return inst.mails.filter((m) => m.kind === "verification" && m.to === to);
}

/** The token of the one confirmation mail sent to `to`. */
function mailedToken(inst: Instance, to: string): string {
  const mails = verificationMails(inst, to);
  expect(mails).toHaveLength(1);
  return new URL(mails[0]!.url).searchParams.get("token")!;
}

function confirm(
  inst: Instance,
  payload: unknown,
  cookie?: string | null,
): Promise<InjectResponse> {
  return call(inst, "POST", "/v1/email-confirmation", { payload, cookie });
}

async function isConfirmed(inst: Instance, email: string): Promise<boolean> {
  const [row] = await inst.admin`
    select email_verified from auth."user" where email = ${email}`;
  return row!.email_verified as boolean;
}

async function authUserId(inst: Instance, email: string): Promise<string> {
  const [row] = await inst.admin`
    select id from auth."user" where email = ${email}`;
  return row!.id as string;
}

/** An HS256 JWT signed with `secret` (a token the server never issued). */
function signedToken(payload: Record<string, unknown>, secret: string) {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const head = `${encode({ alg: "HS256" })}.${encode(payload)}`;
  const signature = createHmac("sha256", secret)
    .update(head)
    .digest("base64url");
  return `${head}.${signature}`;
}

async function createWorkspace(inst: Instance, cookie: string, name: string) {
  return call(inst, "POST", "/v1/workspaces", { cookie, payload: { name } });
}

let mail: Instance;
let noMail: Instance;

beforeAll(async () => {
  [mail, noMail] = await Promise.all([
    createInstance({ delivers: true }),
    createInstance({ delivers: false }),
  ]);
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

vi.setConfig({ testTimeout: 30_000 });

describe("the setup status and the mail", () => {
  it('the setup status says "required" with a delivering mailer and "off" without', async () => {
    const withMail = await call(mail, "GET", "/v1/setup-status");
    expect(withMail.json()).toEqual({
      setupRequired: false,
      signup: "open",
      emailConfirmation: "required",
      terms: null,
    });
    const without = await call(noMail, "GET", "/v1/setup-status");
    expect(without.json()).toEqual({
      setupRequired: false,
      signup: "open",
      emailConfirmation: "off",
      terms: null,
    });
  });

  it("sign-up sends one mail when the gate applies and none without mail", async () => {
    await signUp(mail, "mailed@example.org");
    expect(verificationMails(mail, "mailed@example.org")).toHaveLength(1);
    await signUp(noMail, "unmailed@example.org");
    expect(noMail.mails).toEqual([]);
  });

  it("the mailed link is <WEB_ORIGIN>/confirm-email?token=… and holds no API address", async () => {
    await signUp(mail, "link@example.org");
    const [sent] = verificationMails(mail, "link@example.org");
    const link = new URL(sent!.url);
    expect(link.origin).toBe(WEB_ORIGIN);
    expect(link.pathname).toBe("/confirm-email");
    expect([...link.searchParams.keys()]).toEqual(["token"]);
    expect(link.searchParams.get("token")!.split(".")).toHaveLength(3);
    expect(sent!.url).not.toContain(API_ORIGIN);
    expect(sent!.url).not.toContain("/api/auth");
  });
});

describe("no mail for an account marked confirmed at creation", () => {
  it("an emailed invitation", async () => {
    const owner = await signUp(mail, "inviter@example.org");
    await confirmTestUser(mail.db, "inviter@example.org");
    const created = await createWorkspace(mail, owner, "Invites");
    expect(created.statusCode).toBe(200);
    const { workspace } = created.json<{ workspace: { id: string } }>();
    const invited = await call(
      mail,
      "POST",
      `/v1/workspaces/${workspace.id}/invitations`,
      {
        cookie: owner,
        payload: { email: "guest@example.org", role: "viewer" },
      },
    );
    expect(invited.statusCode).toBe(200);
    const invitation = mail.mails.find(
      (m) => m.kind === "invitation" && m.to === "guest@example.org",
    )!;
    const token = new URL(invitation.url).pathname.split("/").pop()!;

    await signUp(mail, "guest@example.org", {
      [INVITATION_TOKEN_HEADER]: token,
    });
    expect(await isConfirmed(mail, "guest@example.org")).toBe(true);
    expect(verificationMails(mail, "guest@example.org")).toEqual([]);
  });

  it(
    "first setup",
    async () => {
      const setup = await createInstance({ delivers: true, signup: "closed" });
      await signUp(setup, "first-owner@example.org", {
        [SETUP_TOKEN_HEADER]: setup.setupToken!,
      });
      expect(await isConfirmed(setup, "first-owner@example.org")).toBe(true);
      expect(setup.mails).toEqual([]);
      const status = await call(setup, "GET", "/v1/setup-status");
      expect(status.json()).toEqual({
        setupRequired: false,
        signup: "closed",
        emailConfirmation: "required",
        terms: null,
      });
    },
    TEST_DATABASE_SETUP_TIMEOUT_MS,
  );
});

describe("the library's three routes", () => {
  it("answer the same 404, signed out and signed in, GET and POST, for an unknown, an unconfirmed and a confirmed address, and no mail is sent", async () => {
    const reference = await call(mail, "GET", "/v1/nope");
    expect(reference.statusCode).toBe(404);
    expect(reference.json()).toEqual({ error: "not_found" });

    const unconfirmed = "closed-unconfirmed@example.org";
    const confirmed = "closed-confirmed@example.org";
    const signedIn = await signUp(mail, unconfirmed);
    await signUp(mail, confirmed);
    await confirmTestUser(mail.db, confirmed);
    const mailsBefore = mail.mails.length;

    const spellings = CLOSED_AUTH_PATHS.flatMap((path) => [
      `/api/auth${path}`,
      `/api/auth${path}/`,
      `/api/auth/${path}`,
      `/api/auth${path.toUpperCase()}`,
      `/api/auth/%${path.charCodeAt(1).toString(16)}${path.slice(2)}`,
    ]);
    for (const url of spellings) {
      for (const cookie of [null, signedIn]) {
        for (const email of ["nobody@example.org", unconfirmed, confirmed]) {
          for (const method of ["GET", "POST"] as const) {
            const response =
              method === "GET"
                ? await call(mail, "GET", `${url}?email=${email}&token=x`, {
                    cookie,
                  })
                : await call(mail, "POST", url, {
                    cookie,
                    headers: { origin: WEB_ORIGIN },
                    payload: { email, newEmail: email, callbackURL: "/" },
                  });
            const what = `${method} ${url} ${cookie ? "signed in" : "signed out"} ${email}`;
            expect(response.statusCode, what).toBe(reference.statusCode);
            expect(response.body, what).toBe(reference.body);
          }
        }
      }
    }
    expect(mail.mails.length).toBe(mailsBefore);
    expect(await isConfirmed(mail, unconfirmed)).toBe(false);
  });
});

describe("the gate on creating a workspace", () => {
  let gate: Instance;

  beforeAll(async () => {
    gate = await createInstance({ delivers: true });
  }, TEST_DATABASE_SETUP_TIMEOUT_MS);

  it("an unconfirmed session gets 403 email_not_confirmed on POST /v1/workspaces and on POST /v1/bootstrap, and no workspace exists afterwards", async () => {
    const cookie = await signUp(gate, "gated@example.org");
    const created = await createWorkspace(gate, cookie, "Gated");
    expect(created.statusCode).toBe(403);
    expect(created.json()).toEqual({ error: "email_not_confirmed" });
    const bootstrapped = await call(gate, "POST", "/v1/bootstrap", {
      cookie,
      payload: { workspaceName: "Gated" },
    });
    expect(bootstrapped.statusCode).toBe(403);
    expect(bootstrapped.json()).toEqual({ error: "email_not_confirmed" });
    expect(await gate.admin`select id from workspaces`).toHaveLength(0);
  });

  it("the refusal comes before the body is parsed (an empty body still answers 403, not 400)", async () => {
    const cookie = await signUp(gate, "gated-empty@example.org");
    for (const url of ["/v1/workspaces", "/v1/bootstrap"]) {
      for (const options of [
        { cookie },
        { cookie, payload: {} },
        {
          cookie,
          payload: "",
          headers: { "content-type": "application/json" },
        },
        {
          cookie,
          payload: "{not json",
          headers: { "content-type": "application/json" },
        },
      ]) {
        const response = await call(gate, "POST", url, options);
        expect(response.statusCode, url).toBe(403);
        expect(response.json()).toEqual({ error: "email_not_confirmed" });
      }
    }
    expect(await gate.admin`select id from workspaces`).toHaveLength(0);
  });

  it("after confirming, both succeed", async () => {
    const cookie = await signUp(gate, "gated-then@example.org");
    const confirmed = await confirm(gate, {
      token: mailedToken(gate, "gated-then@example.org"),
    });
    expect(confirmed.statusCode).toBe(200);
    const bootstrapped = await call(gate, "POST", "/v1/bootstrap", {
      cookie,
      payload: { workspaceName: "First" },
    });
    expect(bootstrapped.statusCode).toBe(200);
    const created = await createWorkspace(gate, cookie, "Second");
    expect(created.statusCode).toBe(200);
  });

  it("with a mailer that does not deliver the same session is allowed", async () => {
    const cookie = await signUp(noMail, "ungated@example.org");
    expect(await isConfirmed(noMail, "ungated@example.org")).toBe(false);
    const created = await createWorkspace(noMail, cookie, "Ungated");
    expect(created.statusCode).toBe(200);
  });

  it("without a session the answer stays 401", async () => {
    const created = await createWorkspace(gate, "", "Nobody");
    expect(created.statusCode).toBe(401);
  });
});

describe("an unconfirmed account", () => {
  it("GET /v1/me says emailConfirmed false, then true", async () => {
    const cookie = await signUp(mail, "me-flag@example.org");
    const before = await call(mail, "GET", "/v1/me", { cookie });
    expect(before.json().user.emailConfirmed).toBe(false);
    await confirm(mail, { token: mailedToken(mail, "me-flag@example.org") });
    const after = await call(mail, "GET", "/v1/me", { cookie });
    expect(after.json().user.emailConfirmed).toBe(true);
  });

  it("signing in, PATCH /v1/me, sign-out and change-password stay open for an unconfirmed session", async () => {
    await signUp(mail, "open-doors@example.org");
    const signIn = await call(mail, "POST", "/api/auth/sign-in/email", {
      payload: { email: "open-doors@example.org", password: PASSWORD },
    });
    expect(signIn.statusCode).toBe(200);
    const cookie = sessionCookie(signIn)!;
    const patched = await call(mail, "PATCH", "/v1/me", {
      cookie,
      payload: { locale: "de" },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().user).toMatchObject({
      locale: "de",
      emailConfirmed: false,
    });
    const changed = await call(mail, "POST", "/api/auth/change-password", {
      cookie,
      headers: { origin: WEB_ORIGIN },
      payload: { currentPassword: PASSWORD, newPassword: "password-67890" },
    });
    expect(changed.statusCode).toBe(200);
    const signOut = await call(mail, "POST", "/api/auth/sign-out", {
      cookie: sessionCookie(changed) ?? cookie,
      headers: { origin: WEB_ORIGIN },
    });
    expect(signOut.statusCode).toBe(200);
    expect(await isConfirmed(mail, "open-doors@example.org")).toBe(false);
  });
});

describe("POST /v1/email-confirmation", () => {
  it("confirm sets the flag for the token's account and creates or changes no session", async () => {
    await signUp(mail, "confirm-flag@example.org");
    const token = mailedToken(mail, "confirm-flag@example.org");
    const before = await mail.admin`
      select id, token, expires_at, updated_at from auth.session order by id`;
    const response = await confirm(mail, { token });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      confirmedEmail: "confirm-flag@example.org",
      session: "none",
    });
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(await isConfirmed(mail, "confirm-flag@example.org")).toBe(true);
    const after = await mail.admin`
      select id, token, expires_at, updated_at from auth.session order by id`;
    expect(after).toEqual(before);
  });

  it('session is "same", "other" and "none" for the three callers', async () => {
    const other = await signUp(mail, "session-other@example.org");
    const cases = [
      { email: "session-same@example.org", caller: "own", want: "same" },
      { email: "session-b@example.org", caller: "other", want: "other" },
      { email: "session-none@example.org", caller: "none", want: "none" },
    ] as const;
    for (const { email, caller, want } of cases) {
      const own = await signUp(mail, email);
      const cookie =
        caller === "own" ? own : caller === "other" ? other : undefined;
      const response = await confirm(
        mail,
        { token: mailedToken(mail, email) },
        cookie,
      );
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ confirmedEmail: email, session: want });
      expect(response.headers["set-cookie"]).toBeUndefined();
    }
  });

  it("confirm with B's session confirms A and leaves B's own flag false", async () => {
    await signUp(mail, "account-a@example.org");
    const b = await signUp(mail, "account-b@example.org");
    const response = await confirm(
      mail,
      { token: mailedToken(mail, "account-a@example.org") },
      b,
    );
    expect(response.json()).toEqual({
      confirmedEmail: "account-a@example.org",
      session: "other",
    });
    expect(await isConfirmed(mail, "account-a@example.org")).toBe(true);
    expect(await isConfirmed(mail, "account-b@example.org")).toBe(false);
    const me = await call(mail, "GET", "/v1/me", { cookie: b });
    expect(me.json().user).toMatchObject({
      email: "account-b@example.org",
      emailConfirmed: false,
    });
  });

  it("a forged signature, a truncated token, an empty body, a token of another secret and a second use of a good token all answer 400 confirmation_link_invalid with the same body, and none names an address", async () => {
    await signUp(mail, "forge-target@example.org");
    const good = mailedToken(mail, "forge-target@example.org");
    const [head, , signature] = good.split(".");
    const victimId = await authUserId(mail, "forge-target@example.org");
    await signUp(mail, "forge-other@example.org");
    const otherId = await authUserId(mail, "forge-other@example.org");
    const now = Math.floor(Date.now() / 1000);
    const claims = (email: string, userId: string) =>
      Buffer.from(
        JSON.stringify({ email, userId, iat: now, exp: now + 3600 }),
      ).toString("base64url");

    const bad: Array<{ what: string; payload?: unknown; raw?: string }> = [
      {
        what: "forged signature (another account's claims, the good signature)",
        payload: {
          token: `${head}.${claims("forge-other@example.org", otherId)}.${signature}`,
        },
      },
      { what: "truncated", payload: { token: good.slice(0, -12) } },
      {
        what: "two segments",
        payload: { token: good.split(".").slice(0, 2).join(".") },
      },
      { what: "not a token", payload: { token: "nonsense" } },
      { what: "empty token", payload: { token: "" } },
      { what: "empty object", payload: {} },
      { what: "no body" },
      { what: "not JSON", raw: "{token" },
      { what: "too long", payload: { token: "a".repeat(5000) } },
      {
        what: "another secret",
        payload: {
          token: signedToken(
            {
              email: "forge-target@example.org",
              userId: victimId,
              iat: now,
              exp: now + 3600,
            },
            "another-secret-another-secret-another-secret",
          ),
        },
      },
      {
        what: "an account that does not exist",
        payload: {
          token: signedToken(
            {
              email: "ghost@example.org",
              userId: "ghost",
              iat: now,
              exp: now + 3600,
            },
            "another-secret-another-secret-another-secret",
          ),
        },
      },
    ];
    const answers: InjectResponse[] = [];
    for (const { what, payload, raw } of bad) {
      const response =
        raw !== undefined
          ? await call(mail, "POST", "/v1/email-confirmation", {
              payload: raw,
              headers: { "content-type": "application/json" },
            })
          : await confirm(mail, payload);
      expect(response.statusCode, what).toBe(400);
      answers.push(response);
    }
    expect(await isConfirmed(mail, "forge-target@example.org")).toBe(false);
    expect(await isConfirmed(mail, "forge-other@example.org")).toBe(false);

    const first = await confirm(mail, { token: good });
    expect(first.statusCode).toBe(200);
    const second = await confirm(mail, { token: good });
    expect(second.statusCode).toBe(400);
    answers.push(second);

    for (const answer of answers) {
      expect(answer.body).toBe('{"error":"confirmation_link_invalid"}');
      expect(answer.body).not.toContain("@");
      expect(answer.headers["cache-control"]).toBe("no-store");
      expect(answer.headers["set-cookie"]).toBeUndefined();
    }
  });

  it("claims no account could have (control characters, wrong types, oversized) answer the one 400, reach no query and log nothing", async () => {
    const now = Math.floor(Date.now() / 1000);
    const marker = "hostile-claim-marker";
    const payloads: Array<Record<string, unknown>> = [
      { email: `nul\u0000${marker}@example.org`, userId: "u1" },
      { email: "a@example.org", userId: `u\u0000${marker}` },
      { email: `tab\t${marker}@example.org`, userId: "u1" },
      { email: `del\u007f${marker}@example.org`, userId: "u1" },
      { email: `${marker}-no-at-sign`, userId: "u1" },
      { email: "a@example.org", userId: `${marker} with spaces` },
      { email: `${"x".repeat(400)}${marker}@example.org`, userId: "u1" },
      { email: "a@example.org", userId: `${"x".repeat(200)}${marker}` },
      { email: ["a@example.org"], userId: "u1" },
      { email: "a@example.org", userId: 7 },
    ];
    const at = logs.length;
    for (const payload of payloads) {
      const response = await confirm(mail, {
        token: signedToken(
          { ...payload, iat: now, exp: now + 3600 },
          "another-secret-another-secret-another-secret",
        ),
      });
      expect(response.statusCode, JSON.stringify(payload)).toBe(400);
      expect(response.body).toBe('{"error":"confirmation_link_invalid"}');
    }
    const written = logs.slice(at);
    for (const line of written) {
      expect(line).not.toContain(marker);
      expect(line).not.toContain('"level":50');
    }
  });

  it("a token for an address that changed since refuses (the account no longer has it)", async () => {
    await signUp(mail, "moved@example.org");
    const token = mailedToken(mail, "moved@example.org");
    await mail.admin`
      update auth."user" set email = 'moved-away@example.org'
      where email = 'moved@example.org'`;
    const response = await confirm(mail, { token });
    expect(response.statusCode).toBe(400);
    expect(await isConfirmed(mail, "moved-away@example.org")).toBe(false);
  });

  it("a token older than 24 hours is refused and one of 23 hours is accepted", async () => {
    await signUp(mail, "expired@example.org");
    await signUp(mail, "fresh@example.org");
    const expired = mailedToken(mail, "expired@example.org");
    const fresh = mailedToken(mail, "fresh@example.org");
    // Faking timers too would hang the database driver and inject.
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + (VERIFICATION_TTL_SECONDS + 60) * 1000);
      const late = await confirm(mail, { token: expired });
      expect(late.statusCode).toBe(400);
      expect(late.json()).toEqual({ error: "confirmation_link_invalid" });
    } finally {
      vi.useRealTimers();
    }
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 23 * 60 * 60 * 1000);
      const inTime = await confirm(mail, { token: fresh });
      expect(inTime.statusCode).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    expect(await isConfirmed(mail, "expired@example.org")).toBe(false);
    expect(await isConfirmed(mail, "fresh@example.org")).toBe(true);
  });

  it("the answer carries Cache-Control: no-store", async () => {
    await signUp(mail, "no-store@example.org");
    const response = await confirm(mail, {
      token: mailedToken(mail, "no-store@example.org"),
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
  });
});

describe("POST /v1/email-confirmation's limit per client address", () => {
  const LIMIT = EMAIL_CONFIRMATION_RATE_LIMIT.capacity;

  /** A confirm call from `remoteAddress` (no proxy is trusted here). */
  function confirmFrom(remoteAddress: string, payload: unknown) {
    return mail.app.inject({
      method: "POST",
      url: "/v1/email-confirmation",
      remoteAddress,
      payload: payload as InjectOptions["payload"],
    });
  }

  it("below the limit it answers as before", async () => {
    await signUp(mail, "below-limit@example.org");
    const token = mailedToken(mail, "below-limit@example.org");
    for (let i = 1; i < LIMIT; i += 1) {
      const wrong = await confirmFrom("192.0.2.61", { token: `x${i}` });
      expect(wrong.statusCode).toBe(400);
      expect(wrong.body).toBe('{"error":"confirmation_link_invalid"}');
    }
    // The last request the bucket holds.
    const response = await confirmFrom("192.0.2.61", { token });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      confirmedEmail: "below-limit@example.org",
      session: "none",
    });
    expect(response.headers["retry-after"]).toBeUndefined();
    expect(await isConfirmed(mail, "below-limit@example.org")).toBe(true);
  });

  it("the token route answers 429 past its per-address limit", async () => {
    await signUp(mail, "past-limit@example.org");
    const token = mailedToken(mail, "past-limit@example.org");
    for (let i = 0; i < LIMIT; i += 1) {
      const wrong = await confirmFrom("192.0.2.62", { token: `x${i}` });
      expect(wrong.statusCode).toBe(400);
    }

    const limited = await confirmFrom("192.0.2.62", { token });
    expect(limited.statusCode).toBe(429);
    expect(limited.body).toBe('{"error":"rate_limited"}');
    expect(Number(limited.headers["retry-after"])).toBeGreaterThanOrEqual(1);
    expect(limited.headers["cache-control"]).toBe("no-store");
    expect(limited.headers["set-cookie"]).toBeUndefined();
    // Refused before the token is read: the account stays unconfirmed.
    expect(await isConfirmed(mail, "past-limit@example.org")).toBe(false);
    // A body that does not parse counts and gets the same answer.
    const raw = await mail.app.inject({
      method: "POST",
      url: "/v1/email-confirmation",
      remoteAddress: "192.0.2.62",
      headers: { "content-type": "application/json" },
      payload: "{not json",
    });
    expect(raw.statusCode).toBe(429);
    expect(raw.body).toBe('{"error":"rate_limited"}');

    // Per address: another client is not limited.
    const other = await confirmFrom("192.0.2.63", { token });
    expect(other.statusCode).toBe(200);
    expect(await isConfirmed(mail, "past-limit@example.org")).toBe(true);
  });
});

describe("accepting an invitation", () => {
  async function ownerWorkspace(inst: Instance, email: string) {
    const cookie = await signUp(inst, email);
    await confirmTestUser(inst.db, email);
    const created = await createWorkspace(inst, cookie, "Team");
    expect(created.statusCode).toBe(200);
    return {
      cookie,
      workspaceId: created.json<{ workspace: { id: string } }>().workspace.id,
    };
  }

  async function inviteToken(
    inst: Instance,
    owner: { cookie: string; workspaceId: string },
    email: string,
  ): Promise<string> {
    const invited = await call(
      inst,
      "POST",
      `/v1/workspaces/${owner.workspaceId}/invitations`,
      { cookie: owner.cookie, payload: { email, role: "viewer" } },
    );
    expect(invited.statusCode).toBe(200);
    const manual = invited.json<{ inviteUrl: string | null }>().inviteUrl;
    const url =
      manual ??
      inst.mails
        .filter((m) => m.kind === "invitation" && m.to === email)
        .at(-1)!.url;
    return new URL(url).pathname.split("/").pop()!;
  }

  it("an emailed invitation confirms an unconfirmed account", async () => {
    const owner = await ownerWorkspace(mail, "accept-owner@example.org");
    const cookie = await signUp(mail, "accept-me@example.org");
    const token = await inviteToken(mail, owner, "accept-me@example.org");
    const accepted = await call(
      mail,
      "POST",
      `/v1/invitations/${token}/accept`,
      {
        cookie,
      },
    );
    expect(accepted.statusCode).toBe(200);
    expect(await isConfirmed(mail, "accept-me@example.org")).toBe(true);
  });

  it("an emailed invitation confirms only the address it was mailed to", async () => {
    const owner = await ownerWorkspace(mail, "drift-owner@example.org");
    const cookie = await signUp(mail, "drift@example.org");
    const token = await inviteToken(mail, owner, "drift@example.org");
    // The login record's address differs from the app's user row (the row
    // the accept checks): the mailed link proves drift@, not the other.
    await mail.admin`
      update auth."user" set email = 'drift-login@example.org'
      where email = 'drift@example.org'`;
    const accepted = await call(
      mail,
      "POST",
      `/v1/invitations/${token}/accept`,
      {
        cookie,
      },
    );
    expect(accepted.statusCode).toBe(200);
    expect(await isConfirmed(mail, "drift-login@example.org")).toBe(false);
  });

  it("a link-delivered one does not", async () => {
    const owner = await ownerWorkspace(noMail, "link-owner@example.org");
    const cookie = await signUp(noMail, "link-me@example.org");
    const token = await inviteToken(noMail, owner, "link-me@example.org");
    const accepted = await call(
      noMail,
      "POST",
      `/v1/invitations/${token}/accept`,
      { cookie },
    );
    expect(accepted.statusCode).toBe(200);
    expect(await isConfirmed(noMail, "link-me@example.org")).toBe(false);
  });

  it("a failed accept (410) changes nothing", async () => {
    const owner = await ownerWorkspace(mail, "revoke-owner@example.org");
    const cookie = await signUp(mail, "revoked@example.org");
    const first = await inviteToken(mail, owner, "revoked@example.org");
    // Inviting again revokes the first invitation.
    await inviteToken(mail, owner, "revoked@example.org");
    const accepted = await call(
      mail,
      "POST",
      `/v1/invitations/${first}/accept`,
      {
        cookie,
      },
    );
    expect(accepted.statusCode).toBe(410);
    expect(await isConfirmed(mail, "revoked@example.org")).toBe(false);
    const userId = (
      await mail.admin`select id from users where email = 'revoked@example.org'`
    )[0]!.id as string;
    expect(
      await mail.admin`select 1 from memberships where user_id = ${userId}`,
    ).toHaveLength(0);
  });
});

describe("logs", () => {
  it("a request with a token in its URL logs neither the token nor any query value", async () => {
    const secret = "url-secret-c2VjcmV0LXRva2VuLWluLWEtdXJs";
    const at = logs.length;
    for (const url of [
      `/api/auth/reset-password/${secret}?callbackURL=%2Freset-password`,
      `/v1/invitations/${secret}`,
      `/v1/invitations/${secret}/accept`,
      `/health/live?token=${secret}&next=%2F`,
    ]) {
      await call(mail, "GET", url);
    }
    const lines = logs.slice(at);
    // The requests were logged, or this proves nothing.
    expect(
      lines.some((line) =>
        line.includes('"url":"/health/live?token=[redacted]&next=[redacted]"'),
      ),
    ).toBe(true);
    for (const line of lines) {
      expect(line).not.toContain(secret);
      expect(line).not.toContain(secret.slice(12, 28));
    }
  });

  it('no log line of the whole suite holds a token, the string "confirm-email?token=" or "verify-email?token="', () => {
    const tokens = instances.flatMap((inst) =>
      inst.mails
        .filter((m) => m.kind === "verification")
        .map((m) => new URL(m.url).searchParams.get("token")!),
    );
    expect(tokens.length).toBeGreaterThan(10);
    // The suite logs (requests, the library), or this proves nothing.
    expect(logs.length).toBeGreaterThan(100);
    for (const line of logs) {
      expect(line).not.toContain("confirm-email?token=");
      expect(line).not.toContain("verify-email?token=");
      for (const token of tokens) {
        // The signature alone is the secret part.
        expect(line).not.toContain(token.split(".")[2]!);
      }
    }
  });
});
