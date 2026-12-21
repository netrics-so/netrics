import { randomBytes } from "node:crypto";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as auth from "./auth-schema.js";
import type { Db } from "./context.js";
import {
  changeUnconfirmedEmail,
  recordEmailSend,
  takeEmailSend,
} from "./email-confirmation.js";
import * as schema from "./schema.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// The one budget for mails to unproven addresses and the change of a
// mistyped address (milestone 18, Review Focus 3).

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const SEND = { max: 5, windowMs: 15 * MINUTE };
const CHANGE = { max: 3, windowMs: 24 * HOUR };
const KEEP = 24 * HOUR;
const T0 = new Date("2026-12-21T10:00:00Z");

let test: TestDatabase;
let admin: postgres.Sql;
let clients: postgres.Sql[];
let db: Db;
/** Separate pools, so parallel takers really run on separate sessions. */
let pools: Db[];

function appDb() {
  const client = postgres(test.appUrl, { max: 2 });
  clients.push(client);
  return drizzle(client, { schema: { ...schema, ...auth } });
}

beforeAll(async () => {
  test = await createTestDatabase();
  admin = postgres(test.adminUrl, { max: 1, onnotice: () => undefined });
  clients = [];
  db = appDb();
  pools = [appDb(), appDb(), appDb(), appDb()];
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  for (const client of clients) {
    await client.end({ timeout: 5 }).catch(() => undefined);
  }
  await admin?.end({ timeout: 5 }).catch(() => undefined);
});

let addressCounter = 0;
/** A client address no other case uses. */
function nextClientAddress(): string {
  addressCounter += 1;
  return `198.51.100.${addressCounter}`;
}

interface Account {
  userId: string;
  authUserId: string;
  email: string;
}

/** A login record and its domain user, unconfirmed unless said otherwise. */
async function account(
  options: { confirmed?: boolean; email?: string } = {},
): Promise<Account> {
  const authUserId = randomBytes(16).toString("hex");
  const email = options.email ?? `${authUserId.slice(0, 10)}@example.org`;
  await admin`
    insert into auth."user" (id, name, email, email_verified)
    values (${authUserId}, 'Person', ${email}, ${options.confirmed ?? false})`;
  const [row] = await admin`
    insert into users (auth_user_id, email, display_name)
    values (${authUserId}, ${email}, 'Person') returning id`;
  return { userId: row!.id as string, authUserId, email };
}

function take(
  user: Account,
  clientAddress: string,
  now: Date,
  kind: "send" | "change" = "send",
  on: Db = db,
) {
  return takeEmailSend(on, {
    userId: user.userId,
    kind,
    clientAddress,
    now,
    sendLimit: SEND,
    changeLimit: CHANGE,
    keepMs: KEEP,
  });
}

const at = (ms: number) => new Date(T0.getTime() + ms);

async function rows(table: "auth" | "users", id: string) {
  const [row] =
    table === "auth"
      ? await admin`select email from auth."user" where id = ${id}`
      : await admin`select email from users where id = ${id}`;
  return row?.email as string | undefined;
}

async function changeEvents(userId: string) {
  return admin`
    select metadata, actor_user_id, target, workspace_id from audit_events
    where action = 'auth.email_changed' and target = ${userId}`;
}

describe("takeEmailSend", () => {
  it("five sends pass and the sixth is email_send_limit", async () => {
    const user = await account();
    const client = nextClientAddress();
    for (let i = 0; i < 5; i += 1) {
      expect(await take(user, client, at(i * MINUTE))).toBeNull();
    }
    expect(await take(user, client, at(5 * MINUTE))).toBe("email_send_limit");
    const [{ n }] = (await admin`
      select count(*)::int as n from email_confirmation_sends
      where user_id = ${user.userId}`) as unknown as [{ n: number }];
    expect(n).toBe(5);
  });

  it("the sixth is refused for the same account from a new client address, and for a new account from the same client address", async () => {
    const user = await account();
    const client = nextClientAddress();
    for (let i = 0; i < 5; i += 1) {
      expect(await take(user, client, at(i))).toBeNull();
    }
    expect(await take(user, nextClientAddress(), at(10))).toBe(
      "email_send_limit",
    );
    expect(await take(await account(), client, at(10))).toBe(
      "email_send_limit",
    );
  });

  it("a send 15 minutes and one second after the first passes", async () => {
    const user = await account();
    const client = nextClientAddress();
    for (let i = 0; i < 5; i += 1) {
      expect(await take(user, client, at(i * 1000))).toBeNull();
    }
    expect(await take(user, client, at(15 * MINUTE))).toBe("email_send_limit");
    expect(await take(user, client, at(15 * MINUTE + 1000))).toBeNull();
  });

  it("the fourth change in 24 hours is email_change_limit, checked before the send limit", async () => {
    const user = await account();
    const client = nextClientAddress();
    for (let i = 0; i < 3; i += 1) {
      expect(await take(user, client, at(i * HOUR), "change")).toBeNull();
    }
    // The send budget is spent too: the change limit is named first.
    for (let i = 0; i < 2; i += 1) {
      expect(await take(user, client, at(3 * HOUR + i))).toBeNull();
    }
    for (let i = 0; i < 3; i += 1) {
      expect(await take(user, client, at(3 * HOUR + 10 + i))).toBeNull();
    }
    expect(await take(user, client, at(3 * HOUR + 20))).toBe(
      "email_send_limit",
    );
    expect(await take(user, client, at(3 * HOUR + 20), "change")).toBe(
      "email_change_limit",
    );
    // A day after the first change, the first no longer counts.
    expect(await take(user, client, at(24 * HOUR + 1), "change")).toBeNull();
  });

  it("a change counts against the send limit", async () => {
    const user = await account();
    const client = nextClientAddress();
    expect(await take(user, client, at(0), "change")).toBeNull();
    for (let i = 1; i < 5; i += 1) {
      expect(await take(user, client, at(i))).toBeNull();
    }
    expect(await take(user, client, at(10))).toBe("email_send_limit");
  });

  it("sign-up's recorded mail counts as the first send", async () => {
    const user = await account();
    const client = nextClientAddress();
    await recordEmailSend(db, {
      userId: user.userId,
      clientAddress: client,
      now: at(0),
      keepMs: KEEP,
    });
    for (let i = 1; i < 5; i += 1) {
      expect(await take(user, client, at(i))).toBeNull();
    }
    expect(await take(user, nextClientAddress(), at(10))).toBe(
      "email_send_limit",
    );
  });

  it("an account that never had a send recorded can send", async () => {
    expect(await take(await account(), nextClientAddress(), at(0))).toBeNull();
  });

  it("rows older than 24 hours are deleted on the next write", async () => {
    const user = await account();
    const client = nextClientAddress();
    expect(await take(user, client, at(0))).toBeNull();
    expect(await take(user, client, at(KEEP - 1))).toBeNull();
    const before = await admin`
      select count(*)::int as n from email_confirmation_sends
      where user_id = ${user.userId}`;
    expect(before[0]!.n).toBe(2);
    expect(
      await take(await account(), nextClientAddress(), at(KEEP + 1)),
    ).toBeNull();
    const after = await admin`
      select created_at from email_confirmation_sends
      where user_id = ${user.userId}`;
    expect(after.map((r) => (r.created_at as Date).getTime())).toEqual([
      at(KEEP - 1).getTime(),
    ]);
  });

  it("two takeEmailSend calls at the same instant with one send left: one passes, one is refused", async () => {
    const user = await account();
    const client = nextClientAddress();
    for (let i = 0; i < 4; i += 1) {
      expect(await take(user, client, at(i))).toBeNull();
    }
    // Two at the same instant, and two more on their own sessions to make
    // the race likelier to show without the lock.
    const results = await Promise.all(
      pools.map((pool) => take(user, client, at(100), "send", pool)),
    );
    expect(results.filter((r) => r === null)).toHaveLength(1);
    expect(results.filter((r) => r === "email_send_limit")).toHaveLength(3);
    const [{ n }] = (await admin`
      select count(*)::int as n from email_confirmation_sends
      where user_id = ${user.userId}`) as unknown as [{ n: number }];
    expect(n).toBe(5);
  });

  it("two accounts at the same instant from one client address with one send left: one passes", async () => {
    const client = nextClientAddress();
    const first = await account();
    for (let i = 0; i < 4; i += 1) {
      expect(await take(first, client, at(i))).toBeNull();
    }
    const others = await Promise.all(pools.map(() => account()));
    const results = await Promise.all(
      pools.map((pool, i) => take(others[i]!, client, at(100), "send", pool)),
    );
    expect(results.filter((r) => r === null)).toHaveLength(1);
  });
});

describe("changeUnconfirmedEmail", () => {
  it("changeUnconfirmedEmail writes both rows and the audit event", async () => {
    const user = await account();
    const to = `moved-${randomBytes(4).toString("hex")}@example.org`;
    expect(
      await changeUnconfirmedEmail(db, {
        userId: user.userId,
        authUserId: user.authUserId,
        email: to,
      }),
    ).toBe("changed");
    expect(await rows("auth", user.authUserId)).toBe(to);
    expect(await rows("users", user.userId)).toBe(to);
    const events = await changeEvents(user.userId);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      metadata: { from: user.email, to },
      actor_user_id: user.userId,
      target: user.userId,
      workspace_id: null,
    });
  });

  it("a refused second write leaves both rows on the old address and writes no event", async () => {
    const user = await account();
    // A domain user holds the target address, but no login record does:
    // the login record's write succeeds and the domain user's violates.
    const taken = `orphan-${randomBytes(4).toString("hex")}@example.org`;
    await admin`
      insert into users (email, display_name) values (${taken}, 'Orphan')`;
    expect(
      await changeUnconfirmedEmail(db, {
        userId: user.userId,
        authUserId: user.authUserId,
        email: taken,
      }),
    ).toBe("unusable");
    expect(await rows("auth", user.authUserId)).toBe(user.email);
    expect(await rows("users", user.userId)).toBe(user.email);
    expect(await changeEvents(user.userId)).toHaveLength(0);
  });

  it('an address that another login record holds is "unusable" and nothing changes', async () => {
    const user = await account();
    const other = await account();
    expect(
      await changeUnconfirmedEmail(db, {
        userId: user.userId,
        authUserId: user.authUserId,
        email: other.email,
      }),
    ).toBe("unusable");
    expect(await rows("auth", user.authUserId)).toBe(user.email);
    expect(await rows("users", user.userId)).toBe(user.email);
    expect(await changeEvents(user.userId)).toHaveLength(0);
  });

  it('a confirmed account is "confirmed" and nothing changes', async () => {
    const user = await account({ confirmed: true });
    const to = `moved-${randomBytes(4).toString("hex")}@example.org`;
    expect(
      await changeUnconfirmedEmail(db, {
        userId: user.userId,
        authUserId: user.authUserId,
        email: to,
      }),
    ).toBe("confirmed");
    expect(await rows("auth", user.authUserId)).toBe(user.email);
    expect(await rows("users", user.userId)).toBe(user.email);
    expect(await changeEvents(user.userId)).toHaveLength(0);
  });

  it("another account's ids change nothing", async () => {
    const user = await account();
    const other = await account();
    const to = `moved-${randomBytes(4).toString("hex")}@example.org`;
    await expect(
      changeUnconfirmedEmail(db, {
        userId: user.userId,
        authUserId: other.authUserId,
        email: to,
      }),
    ).rejects.toThrow();
    expect(await rows("auth", other.authUserId)).toBe(other.email);
    expect(await rows("users", user.userId)).toBe(user.email);
  });
});
