import { format } from "node:util";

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
import { createAuthService } from "./auth/index.js";
import { loadConfig } from "./env.js";
import type { Mailer } from "./mail/mailer.js";
import { confirmTestUser } from "./test-helpers.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Resend and change of an unconfirmed address, under one budget for mails
// to unproven addresses (milestone 18). Review Focus 1, 3 and 5.
//
// The budget has no off switch and no test path: every request carries a
// client address of its own (nextClientAddress()), so cases never share
// one; the cases about one client address pass one on purpose.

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
  /** While true, confirmation mails fail to deliver. */
  failing: { verification: boolean };
}

const logs: string[] = [];
const instances: Instance[] = [];

async function createInstance(opts: { delivers: boolean }): Promise<Instance> {
  const testDb = await createTestDatabase();
  const config = loadConfig({
    DATABASE_URL: testDb.appUrl,
    LOG_LEVEL: "info",
    BETTER_AUTH_URL: API_ORIGIN,
    WEB_ORIGIN,
    NETRICS_SIGNUP: "open",
  });
  const db = createDatabase(testDb.appUrl);
  const logger = pino(
    { level: "trace" },
    { write: (line: string) => logs.push(line) },
  );
  const mails: Mail[] = [];
  const failing = { verification: false };
  const mailer: Mailer = {
    delivers: opts.delivers,
    async sendVerificationEmail({ to, url }) {
      if (failing.verification) {
        // As a transport's error is: it names the recipient.
        throw Object.assign(new Error(`SMTP refused ${to}`), {
          rejected: [to],
        });
      }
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
  const instance: Instance = {
    app,
    db,
    admin: createRawSqlClient(testDb.adminUrl, { max: 1 }),
    mails,
    failing,
  };
  instances.push(instance);
  return instance;
}

const consoleMethods = ["log", "info", "warn", "error", "debug"] as const;

beforeAll(() => {
  for (const method of consoleMethods) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      // As the console prints them: an error with its whole cause chain.
      logs.push(format(...args));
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

let clientCounter = 0;
/** A client address no other case uses: 198.51.100.1, .2, … */
function nextClientAddress(): string {
  clientCounter += 1;
  return `198.51.${100 + Math.floor((clientCounter - 1) / 250)}.${((clientCounter - 1) % 250) + 1}`;
}

let addressCounter = 0;
/** An account address no other case uses. */
function nextEmail(label: string): string {
  addressCounter += 1;
  return `${label}-${addressCounter}@example.org`;
}

function call(
  inst: Instance,
  method: InjectOptions["method"],
  url: string,
  options: {
    remoteAddress: string;
    cookie?: string | null;
    payload?: unknown;
    headers?: Record<string, string>;
  },
): Promise<InjectResponse> {
  return inst.app.inject({
    method,
    url,
    remoteAddress: options.remoteAddress,
    headers: {
      // A string payload is sent as JSON that may not parse.
      ...(typeof options.payload === "string"
        ? { "content-type": "application/json" }
        : {}),
      ...options.headers,
      ...(options.cookie ? { cookie: options.cookie } : {}),
    },
    ...(options.payload !== undefined
      ? { payload: options.payload as InjectOptions["payload"] }
      : {}),
  });
}

function sessionCookie(response: InjectResponse): string {
  const header = response.headers["set-cookie"];
  return (Array.isArray(header) ? header : [header])
    .find((c) => c?.startsWith("better-auth.session_token="))!
    .split(";")[0]!;
}

async function signUp(
  inst: Instance,
  email: string,
  remoteAddress: string,
): Promise<string> {
  const response = await call(inst, "POST", "/api/auth/sign-up/email", {
    remoteAddress,
    payload: { name: email.split("@")[0], email, password: PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  return sessionCookie(response);
}

function resend(
  inst: Instance,
  cookie: string | null,
  remoteAddress: string,
  payload?: unknown,
) {
  return call(inst, "POST", "/v1/me/email-confirmation", {
    cookie,
    remoteAddress,
    payload,
  });
}

function change(
  inst: Instance,
  cookie: string | null,
  remoteAddress: string,
  payload: unknown,
) {
  return call(inst, "PATCH", "/v1/me/email", {
    cookie,
    remoteAddress,
    payload,
  });
}

function verificationMails(inst: Instance, to?: string): Mail[] {
  return inst.mails.filter(
    (m) => m.kind === "verification" && (to === undefined || m.to === to),
  );
}

function tokenOf(mail: Mail): string {
  return new URL(mail.url).searchParams.get("token")!;
}

interface Rows {
  auth: string | undefined;
  users: string | undefined;
  sends: number;
  events: number;
}

/** Both address rows, the budget's rows and the change events of `email`'s account. */
async function rowsOf(inst: Instance, authUserId: string): Promise<Rows> {
  const [login] = await inst.admin`
    select email from auth."user" where id = ${authUserId}`;
  const [domain] = await inst.admin`
    select id, email from users where auth_user_id = ${authUserId}`;
  const [sends] = await inst.admin`
    select count(*)::int as n from email_confirmation_sends
    where user_id = ${domain!.id as string}`;
  const [events] = await inst.admin`
    select count(*)::int as n from audit_events
    where action = 'auth.email_changed' and target = ${domain!.id as string}`;
  return {
    auth: login?.email as string | undefined,
    users: domain?.email as string | undefined,
    sends: sends!.n as number,
    events: events!.n as number,
  };
}

async function authUserIdOf(inst: Instance, email: string): Promise<string> {
  const [row] = await inst.admin`
    select id from auth."user" where email = ${email}`;
  return row!.id as string;
}

async function isConfirmed(inst: Instance, authUserId: string) {
  const [row] = await inst.admin`
    select email_verified from auth."user" where id = ${authUserId}`;
  return row!.email_verified as boolean;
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

/** A fresh unconfirmed account on `inst`, signed up from its own address. */
async function newAccount(inst: Instance, label: string) {
  const email = nextEmail(label);
  const cookie = await signUp(inst, email, nextClientAddress());
  return { email, cookie, authUserId: await authUserIdOf(inst, email) };
}

describe("POST /v1/me/email-confirmation", () => {
  it("signed out: 401, one body whatever is sent, no mail", async () => {
    const victim = await newAccount(mail, "resend-victim");
    const before = mail.mails.length;
    const answers = [
      await resend(mail, null, nextClientAddress()),
      await resend(mail, null, nextClientAddress(), { email: victim.email }),
      await resend(
        mail,
        "better-auth.session_token=forged",
        nextClientAddress(),
        {
          email: victim.email,
        },
      ),
    ];
    for (const answer of answers) {
      expect(answer.statusCode).toBe(401);
      expect(answer.body).toBe('{"error":"unauthorized"}');
    }
    expect(mail.mails.length).toBe(before);
  });

  it("signed in: one mail to the session's address", async () => {
    const account = await newAccount(mail, "resend-one");
    const before = mail.mails.length;
    const answer = await resend(mail, account.cookie, nextClientAddress());
    expect(answer.statusCode).toBe(204);
    expect(answer.body).toBe("");
    const sent = mail.mails.slice(before);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ kind: "verification", to: account.email });
    expect(new URL(sent[0]!.url).origin).toBe(WEB_ORIGIN);
  });

  it("a body that names another address is ignored: the mail goes to the session's address and to no other", async () => {
    const account = await newAccount(mail, "resend-self");
    const other = await newAccount(mail, "resend-other");
    const before = mail.mails.length;
    for (const payload of [
      { email: other.email },
      { email: "stranger@example.org" },
      { email: other.email, callbackURL: "https://evil.example/" },
    ]) {
      const answer = await resend(
        mail,
        account.cookie,
        nextClientAddress(),
        payload,
      );
      expect(answer.statusCode).toBe(204);
    }
    const sent = mail.mails.slice(before);
    expect(sent.map((m) => m.to)).toEqual([
      account.email,
      account.email,
      account.email,
    ]);
    for (const m of sent) {
      expect(m.url.startsWith(`${WEB_ORIGIN}/confirm-email?token=`)).toBe(true);
    }
  });

  it("a confirmed account gets the same 204 and no mail", async () => {
    const account = await newAccount(mail, "resend-confirmed");
    await confirmTestUser(mail.db, account.email);
    const before = await rowsOf(mail, account.authUserId);
    const mails = mail.mails.length;
    const answer = await resend(mail, account.cookie, nextClientAddress());
    expect(answer.statusCode).toBe(204);
    expect(answer.body).toBe("");
    expect(mail.mails.length).toBe(mails);
    expect(await rowsOf(mail, account.authUserId)).toEqual(before);
  });

  it("with the gate off: 204 and no mail", async () => {
    const account = await newAccount(noMail, "resend-off");
    const answer = await resend(noMail, account.cookie, nextClientAddress());
    expect(answer.statusCode).toBe(204);
    expect(noMail.mails).toEqual([]);
    expect((await rowsOf(noMail, account.authUserId)).sends).toBe(0);
  });

  it("an account that never had a send recorded can resend", async () => {
    // As accounts made on the old API after migration 0113: unconfirmed,
    // mailed nothing, no row in the budget.
    const account = await newAccount(mail, "resend-unrecorded");
    await mail.admin`
      delete from email_confirmation_sends
      where user_id = (select id from users where auth_user_id = ${account.authUserId})`;
    const before = mail.mails.length;
    const answer = await resend(mail, account.cookie, nextClientAddress());
    expect(answer.statusCode).toBe(204);
    expect(mail.mails.slice(before).map((m) => m.to)).toEqual([account.email]);
  });

  it("the sixth send in 15 minutes is 429 email_send_limit and sends nothing", async () => {
    const account = await newAccount(mail, "resend-sixth");
    // Sign-up's mail was the first; four more from four client addresses.
    for (let i = 0; i < 4; i += 1) {
      expect(
        (await resend(mail, account.cookie, nextClientAddress())).statusCode,
      ).toBe(204);
    }
    const before = mail.mails.length;
    const sixth = await resend(mail, account.cookie, nextClientAddress());
    expect(sixth.statusCode).toBe(429);
    expect(sixth.json()).toEqual({ error: "email_send_limit" });
    expect(mail.mails.length).toBe(before);
    expect((await rowsOf(mail, account.authUserId)).sends).toBe(5);
  });

  it("sign-up's own mail counts: four resends pass, the fifth is 429", async () => {
    const client = nextClientAddress();
    const email = nextEmail("resend-signup-counts");
    const cookie = await signUp(mail, email, client);
    for (let i = 0; i < 4; i += 1) {
      expect((await resend(mail, cookie, client)).statusCode).toBe(204);
    }
    const fifth = await resend(mail, cookie, client);
    expect(fifth.statusCode).toBe(429);
    expect(fifth.json()).toEqual({ error: "email_send_limit" });
    expect(verificationMails(mail, email)).toHaveLength(5);
  });

  it("one client address: a second account is refused once the address sent five", async () => {
    const client = nextClientAddress();
    const first = nextEmail("resend-client-a");
    const firstCookie = await signUp(mail, first, client);
    for (let i = 0; i < 4; i += 1) {
      expect((await resend(mail, firstCookie, client)).statusCode).toBe(204);
    }
    // Sign-up itself is not refused (it is the library's, with its own
    // limits); the second account's resend from the same address is.
    const second = nextEmail("resend-client-b");
    const secondCookie = await signUp(mail, second, client);
    const refused = await resend(mail, secondCookie, client);
    expect(refused.statusCode).toBe(429);
    expect(refused.json()).toEqual({ error: "email_send_limit" });
    expect(verificationMails(mail, second)).toHaveLength(1);
  });

  it("two resends at the same instant with one send left: one 204, one 429", async () => {
    const account = await newAccount(mail, "resend-race");
    for (let i = 0; i < 3; i += 1) {
      expect(
        (await resend(mail, account.cookie, nextClientAddress())).statusCode,
      ).toBe(204);
    }
    const answers = await Promise.all([
      resend(mail, account.cookie, nextClientAddress()),
      resend(mail, account.cookie, nextClientAddress()),
    ]);
    expect(answers.map((a) => a.statusCode).sort()).toEqual([204, 429]);
    expect(verificationMails(mail, account.email)).toHaveLength(5);
  });

  it("a mailer that throws answers 502 email_delivery_failed", async () => {
    const account = await newAccount(mail, "resend-fails");
    const before = await rowsOf(mail, account.authUserId);
    mail.failing.verification = true;
    let answer: InjectResponse;
    try {
      answer = await resend(mail, account.cookie, nextClientAddress());
    } finally {
      mail.failing.verification = false;
    }
    expect(answer.statusCode).toBe(502);
    expect(answer.json()).toEqual({ error: "email_delivery_failed" });
    // The send still counts.
    expect((await rowsOf(mail, account.authUserId)).sends).toBe(
      before.sends + 1,
    );
  });
});

describe("PATCH /v1/me/email", () => {
  it("signed out: 401", async () => {
    const answer = await change(mail, null, nextClientAddress(), {
      email: nextEmail("change-signed-out"),
    });
    expect(answer.statusCode).toBe(401);
    expect(answer.json()).toEqual({ error: "unauthorized" });
  });

  it("gate off: 403 email_confirmation_off and nothing is written", async () => {
    const account = await newAccount(noMail, "change-off");
    const before = await rowsOf(noMail, account.authUserId);
    for (const payload of [{ email: nextEmail("change-off-to") }, {}, "{x"]) {
      const answer = await change(
        noMail,
        account.cookie,
        nextClientAddress(),
        payload,
      );
      expect(answer.statusCode).toBe(403);
      expect(answer.json()).toEqual({ error: "email_confirmation_off" });
    }
    expect(await rowsOf(noMail, account.authUserId)).toEqual(before);
    expect(noMail.mails).toEqual([]);
  });

  it("a confirmed account: 403 email_already_confirmed, both rows unchanged, no send row written", async () => {
    const account = await newAccount(mail, "change-confirmed");
    await confirmTestUser(mail.db, account.email);
    const before = await rowsOf(mail, account.authUserId);
    const mails = mail.mails.length;
    for (const payload of [
      { email: nextEmail("change-confirmed-to") },
      { email: "not-an-address" },
      {},
    ]) {
      const answer = await change(
        mail,
        account.cookie,
        nextClientAddress(),
        payload,
      );
      expect(answer.statusCode).toBe(403);
      expect(answer.json()).toEqual({ error: "email_already_confirmed" });
    }
    expect(await rowsOf(mail, account.authUserId)).toEqual(before);
    expect(mail.mails.length).toBe(mails);
  });

  it("an unconfirmed account: 200 with the new address, both rows hold it, one mail to the new address and none to the old, the audit event exists with from and to", async () => {
    const account = await newAccount(mail, "change-me");
    const to = nextEmail("change-me-to");
    const before = mail.mails.length;
    const answer = await change(mail, account.cookie, nextClientAddress(), {
      email: `  ${to.toUpperCase()} `,
    });
    expect(answer.statusCode).toBe(200);
    const body = answer.json<{
      user: { email: string; emailConfirmed: boolean };
      memberships: unknown[];
    }>();
    expect(body.user.email).toBe(to);
    expect(body.user.emailConfirmed).toBe(false);
    const rows = await rowsOf(mail, account.authUserId);
    expect(rows.auth).toBe(to);
    expect(rows.users).toBe(to);
    const sent = mail.mails.slice(before);
    expect(sent.map((m) => [m.kind, m.to])).toEqual([["verification", to]]);
    const [event] = await mail.admin`
      select metadata, workspace_id from audit_events
      where action = 'auth.email_changed'
        and target = (select id::text from users where auth_user_id = ${account.authUserId})`;
    expect(event).toMatchObject({
      metadata: { from: account.email, to },
      workspace_id: null,
    });
    const me = await call(mail, "GET", "/v1/me", {
      cookie: account.cookie,
      remoteAddress: nextClientAddress(),
    });
    expect(me.json<{ user: { email: string } }>().user.email).toBe(to);
  });

  it('"not-an-address", "", the account\'s own address and another account\'s address all answer 400 email_unusable with the same body and change nothing', async () => {
    const account = await newAccount(mail, "change-unusable");
    const other = await newAccount(mail, "change-unusable-other");
    const before = await rowsOf(mail, account.authUserId);
    const mails = mail.mails.length;
    const logsAt = logs.length;
    const payloads: unknown[] = [
      { email: "not-an-address" },
      { email: "" },
      { email: account.email },
      { email: account.email.toUpperCase() },
      { email: other.email },
      { email: `nul\u0000@example.org` },
      { email: `${"a".repeat(250)}@example.org` },
      { email: "two@@example.org" },
      { email: "space in@example.org" },
      { email: 42 },
      { email: "x".repeat(400) },
      {},
      "{not json",
    ];
    const bodies = new Set<string>();
    for (const payload of payloads) {
      const answer = await change(
        mail,
        account.cookie,
        nextClientAddress(),
        payload,
      );
      expect(answer.statusCode, JSON.stringify(payload)).toBe(400);
      bodies.add(answer.body);
    }
    expect([...bodies]).toEqual(['{"error":"email_unusable"}']);
    const after = await rowsOf(mail, account.authUserId);
    expect(after.auth).toBe(before.auth);
    expect(after.users).toBe(before.users);
    expect(after.events).toBe(0);
    // Only the attempt at a taken address reached the budget.
    expect(after.sends).toBe(before.sends + 1);
    expect(mail.mails.length).toBe(mails);
    // Nothing reached an error path (a NUL in a query makes PostgreSQL
    // throw), and no address was logged.
    for (const line of logs.slice(logsAt)) {
      expect(line).not.toContain('"level":50');
      expect(line).not.toContain("example.org");
    }
  });

  it("an attempt refused as taken still counts: after three of them a valid change is 429 email_change_limit", async () => {
    const account = await newAccount(mail, "change-taken");
    const taken = await newAccount(mail, "change-taken-other");
    for (let i = 0; i < 3; i += 1) {
      const answer = await change(mail, account.cookie, nextClientAddress(), {
        email: taken.email,
      });
      expect(answer.statusCode).toBe(400);
      expect(answer.json()).toEqual({ error: "email_unusable" });
    }
    const before = await rowsOf(mail, account.authUserId);
    const answer = await change(mail, account.cookie, nextClientAddress(), {
      email: nextEmail("change-taken-free"),
    });
    expect(answer.statusCode).toBe(429);
    expect(answer.json()).toEqual({ error: "email_change_limit" });
    expect(await rowsOf(mail, account.authUserId)).toEqual(before);
  });

  it("a change draws on the send budget", async () => {
    const account = await newAccount(mail, "change-budget");
    // Sign-up's mail and four resends: five sends.
    for (let i = 0; i < 4; i += 1) {
      expect(
        (await resend(mail, account.cookie, nextClientAddress())).statusCode,
      ).toBe(204);
    }
    const before = await rowsOf(mail, account.authUserId);
    const answer = await change(mail, account.cookie, nextClientAddress(), {
      email: nextEmail("change-budget-to"),
    });
    expect(answer.statusCode).toBe(429);
    expect(answer.json()).toEqual({ error: "email_send_limit" });
    expect(await rowsOf(mail, account.authUserId)).toEqual(before);

    // And the other way: a change takes one of the five.
    const second = await newAccount(mail, "change-budget-second");
    expect(
      (
        await change(mail, second.cookie, nextClientAddress(), {
          email: nextEmail("change-budget-second-to"),
        })
      ).statusCode,
    ).toBe(200);
    for (let i = 0; i < 3; i += 1) {
      expect(
        (await resend(mail, second.cookie, nextClientAddress())).statusCode,
      ).toBe(204);
    }
    expect(
      (await resend(mail, second.cookie, nextClientAddress())).statusCode,
    ).toBe(429);
  });

  it("an invitation for the new address matches the session afterwards", async () => {
    const owner = await newAccount(mail, "change-inviter");
    await confirmTestUser(mail.db, owner.email);
    const created = await call(mail, "POST", "/v1/workspaces", {
      cookie: owner.cookie,
      remoteAddress: nextClientAddress(),
      payload: { name: "Team" },
    });
    expect(created.statusCode).toBe(200);
    const { workspace } = created.json<{ workspace: { id: string } }>();

    const account = await newAccount(mail, "change-invitee");
    const to = nextEmail("change-invitee-to");
    expect(
      (await change(mail, account.cookie, nextClientAddress(), { email: to }))
        .statusCode,
    ).toBe(200);
    const invited = await call(
      mail,
      "POST",
      `/v1/workspaces/${workspace.id}/invitations`,
      {
        cookie: owner.cookie,
        remoteAddress: nextClientAddress(),
        payload: { email: to, role: "viewer" },
      },
    );
    expect(invited.statusCode).toBe(200);
    const invitation = mail.mails.find(
      (m) => m.kind === "invitation" && m.to === to,
    )!;
    const token = new URL(invitation.url).pathname.split("/").pop()!;
    const accepted = await call(
      mail,
      "POST",
      `/v1/invitations/${token}/accept`,
      {
        cookie: account.cookie,
        remoteAddress: nextClientAddress(),
      },
    );
    expect(accepted.statusCode).toBe(200);
    // The emailed link proved the new address: the login record holds it
    // too, so the accept confirms it.
    expect(await isConfirmed(mail, account.authUserId)).toBe(true);
  });

  it("the old address's link no longer confirms anything after the change", async () => {
    const account = await newAccount(mail, "change-old-link");
    const [oldMail] = verificationMails(mail, account.email);
    const to = nextEmail("change-old-link-to");
    expect(
      (await change(mail, account.cookie, nextClientAddress(), { email: to }))
        .statusCode,
    ).toBe(200);
    const old = await call(mail, "POST", "/v1/email-confirmation", {
      remoteAddress: nextClientAddress(),
      payload: { token: tokenOf(oldMail!) },
    });
    expect(old.statusCode).toBe(400);
    expect(old.json()).toEqual({ error: "confirmation_link_invalid" });
    expect(await isConfirmed(mail, account.authUserId)).toBe(false);

    const [newMail] = verificationMails(mail, to);
    const fresh = await call(mail, "POST", "/v1/email-confirmation", {
      cookie: account.cookie,
      remoteAddress: nextClientAddress(),
      payload: { token: tokenOf(newMail!) },
    });
    expect(fresh.statusCode).toBe(200);
    expect(fresh.json()).toEqual({ confirmedEmail: to, session: "same" });
    expect(await isConfirmed(mail, account.authUserId)).toBe(true);
  });

  it("a reset link mailed to the old address is dead after the change; one asked for afterwards works", async () => {
    const account = await newAccount(mail, "change-reset");
    const requestReset = (email: string) =>
      call(mail, "POST", "/api/auth/request-password-reset", {
        remoteAddress: nextClientAddress(),
        headers: { origin: WEB_ORIGIN },
        payload: { email, redirectTo: `${WEB_ORIGIN}/reset-password` },
      });
    const resetMail = async (to: string) =>
      vi.waitFor(() => {
        const found = mail.mails.find(
          (m) => m.kind === "password-reset" && m.to === to,
        );
        if (!found) throw new Error(`no reset mail to ${to} yet`);
        return found;
      });
    const resetToken = (m: Mail) => new URL(m.url).pathname.split("/").pop()!;
    const resetPassword = (token: string, newPassword: string) =>
      call(mail, "POST", "/api/auth/reset-password", {
        remoteAddress: nextClientAddress(),
        headers: { origin: WEB_ORIGIN },
        payload: { token, newPassword },
      });

    expect((await requestReset(account.email)).statusCode).toBe(200);
    const oldToken = resetToken(await resetMail(account.email));

    const to = nextEmail("change-reset-to");
    expect(
      (await change(mail, account.cookie, nextClientAddress(), { email: to }))
        .statusCode,
    ).toBe(200);

    const dead = await resetPassword(oldToken, "stranger-password-1");
    expect(dead.statusCode).toBe(400);
    expect(dead.json()).toMatchObject({ code: "INVALID_TOKEN" });

    expect((await requestReset(to)).statusCode).toBe(200);
    const fresh = await resetPassword(
      resetToken(await resetMail(to)),
      "owner-password-2",
    );
    expect(fresh.statusCode).toBe(200);
  });

  it("a change after the account was confirmed in between writes nothing", async () => {
    const account = await newAccount(mail, "change-between");
    const [signupMail] = verificationMails(mail, account.email);
    const confirmed = await call(mail, "POST", "/v1/email-confirmation", {
      cookie: account.cookie,
      remoteAddress: nextClientAddress(),
      payload: { token: tokenOf(signupMail!) },
    });
    expect(confirmed.statusCode).toBe(200);
    const before = await rowsOf(mail, account.authUserId);
    const mails = mail.mails.length;
    const answer = await change(mail, account.cookie, nextClientAddress(), {
      email: nextEmail("change-between-to"),
    });
    expect(answer.statusCode).toBe(403);
    expect(answer.json()).toEqual({ error: "email_already_confirmed" });
    expect(await rowsOf(mail, account.authUserId)).toEqual(before);
    expect(mail.mails.length).toBe(mails);
  });

  it("a mail to the new address that fails answers 502 email_delivery_failed and the address is changed", async () => {
    const account = await newAccount(mail, "change-fails");
    const to = nextEmail("change-fails-to");
    mail.failing.verification = true;
    let answer: InjectResponse;
    try {
      answer = await change(mail, account.cookie, nextClientAddress(), {
        email: to,
      });
    } finally {
      mail.failing.verification = false;
    }
    expect(answer.statusCode).toBe(502);
    expect(answer.json()).toEqual({ error: "email_delivery_failed" });
    const rows = await rowsOf(mail, account.authUserId);
    expect([rows.auth, rows.users, rows.events]).toEqual([to, to, 1]);
    // A resend then mails the new address.
    expect(
      (await resend(mail, account.cookie, nextClientAddress())).statusCode,
    ).toBe(204);
    expect(verificationMails(mail, to)).toHaveLength(1);
  });
});

describe("a sign-up whose confirmation mail fails", () => {
  it("logs no line that names the recipient", async () => {
    const email = nextEmail("signup-fails");
    const before = logs.length;
    mail.failing.verification = true;
    try {
      const response = await call(mail, "POST", "/api/auth/sign-up/email", {
        remoteAddress: nextClientAddress(),
        payload: { name: "signup", email, password: PASSWORD },
      });
      expect(response.statusCode).toBeLessThan(500);
      // The library runs the hook in the background: wait for its line.
      await vi.waitFor(() => {
        expect(
          logs
            .slice(before)
            .some((line) => line.includes("EmailDeliveryError")),
        ).toBe(true);
      });
    } finally {
      mail.failing.verification = false;
    }
    for (const line of logs.slice(before)) expect(line).not.toContain(email);
  });
});

describe("the session identity's repair", () => {
  it("a login record and a domain user that disagree are logged by id, without an address, and the domain user's address is answered", async () => {
    const account = await newAccount(mail, "repair");
    const drifted = nextEmail("repair-drifted");
    await mail.admin`
      update auth."user" set email = ${drifted} where id = ${account.authUserId}`;
    const at = logs.length;
    const me = await call(mail, "GET", "/v1/me", {
      cookie: account.cookie,
      remoteAddress: nextClientAddress(),
    });
    expect(me.statusCode).toBe(200);
    expect(me.json<{ user: { email: string } }>().user.email).toBe(
      account.email,
    );
    const warnings = logs
      .slice(at)
      .filter((line) => line.includes("different addresses"));
    expect(warnings).toHaveLength(1);
    const warning = JSON.parse(warnings[0]!) as Record<string, unknown>;
    expect(warning.level).toBe(40);
    expect(warning.authUserId).toBe(account.authUserId);
    expect(typeof warning.domainUserId).toBe("string");
    expect(warnings[0]).not.toContain(account.email);
    expect(warnings[0]).not.toContain(drifted);
    expect(warnings[0]).not.toContain("@");
  });
});

describe("the budget across the suite", () => {
  it("twelve accounts signed up from twelve addresses can each resend once", async () => {
    for (let i = 0; i < 12; i += 1) {
      const client = nextClientAddress();
      const email = nextEmail("twelve");
      const cookie = await signUp(mail, email, client);
      expect((await resend(mail, cookie, client)).statusCode).toBe(204);
      expect(verificationMails(mail, email)).toHaveLength(2);
    }
  });
});

describe("logs", () => {
  it('no log line of the whole suite holds a token or "confirm-email?token="', () => {
    const tokens = verificationMails(mail).map(tokenOf);
    expect(tokens.length).toBeGreaterThan(20);
    for (const line of logs) {
      expect(line).not.toContain("confirm-email?token=");
      expect(line).not.toContain("verify-email?token=");
      for (const token of tokens) {
        expect(line).not.toContain(token.split(".")[2]!);
      }
    }
  });
});
