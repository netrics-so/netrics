import { readFileSync } from "node:fs";
import path from "node:path";

import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { migrationsFolder } from "./index.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Address confirmation (migration 0113) on data in the previous shape:
// every account that exists when it runs counts as confirmed (nobody who
// has an account asked to be stopped), sessions are untouched, and the
// table of confirmation sends starts empty, installation-level, with no
// UPDATE for the app role. Found by its name, not its number.

const TAG_SUFFIX = "_email_confirmation";

function journalTags(): string[] {
  const journal = JSON.parse(
    readFileSync(path.join(migrationsFolder, "meta", "_journal.json"), "utf8"),
  ) as { entries: Array<{ tag: string }> };
  return journal.entries.map((entry) => entry.tag);
}

function migrationTag(): string {
  const tag = journalTags().find((t) => t.endsWith(TAG_SUFFIX));
  expect(tag).toBeDefined();
  return tag!;
}

function lastBefore(): string {
  const journal = JSON.parse(
    readFileSync(path.join(migrationsFolder, "meta", "_journal.json"), "utf8"),
  ) as { entries: Array<{ tag: string }> };
  const at = journal.entries.findIndex((entry) =>
    entry.tag.endsWith(TAG_SUFFIX),
  );
  expect(at).toBeGreaterThan(0);
  return journal.entries[at - 1]!.tag;
}

let testDb: TestDatabase;
let owner: postgres.Sql;
let app: postgres.Sql;
const domainUsers: Record<string, string> = {};
let sessionBefore: Record<string, unknown>;

beforeAll(async () => {
  testDb = await createTestDatabase({ upTo: lastBefore() });
  owner = postgres(testDb.adminUrl, { max: 1, onnotice: () => undefined });

  const accounts = [
    { id: "auth-a", email: "a@example.org", verified: false },
    { id: "auth-b", email: "b@example.org", verified: false },
    { id: "auth-c", email: "c@example.org", verified: true },
  ];
  for (const account of accounts) {
    await owner`
      insert into auth."user" (id, name, email, email_verified)
      values (${account.id}, ${account.id}, ${account.email}, ${account.verified})`;
    const [row] = await owner`
      insert into users (auth_user_id, email, display_name)
      values (${account.id}, ${account.email}, ${account.id})
      returning id`;
    domainUsers[account.id] = row!.id as string;
  }
  await owner`
    insert into auth.session (id, expires_at, token, created_at, updated_at,
      ip_address, user_agent, user_id)
    values ('session-a', '2027-01-01T00:00:00Z', 'session-token-a',
      '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z', '192.0.2.1', 'UA',
      'auth-a')`;
  [sessionBefore] = (await owner`
    select * from auth.session where id = 'session-a'`) as unknown as [
    Record<string, unknown>,
  ];

  await testDb.migrate();
  app = postgres(testDb.appUrl, { max: 1, onnotice: () => undefined });
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await app?.end({ timeout: 5 });
  await owner?.end({ timeout: 5 });
  await testDb?.drop();
});

vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });

describe("migration 0113, address confirmation", () => {
  it("requests every lock on users and auth.user under the 5 s lock_timeout", () => {
    const file = readFileSync(
      path.join(migrationsFolder, `${migrationTag()}.sql`),
      "utf8",
    );
    const timeout = file.indexOf("SET LOCAL lock_timeout = '5s';");
    const reset = file.indexOf("SET LOCAL lock_timeout TO DEFAULT;");
    const locks = [
      file.indexOf('REFERENCES "public"."users"'),
      file.indexOf('UPDATE auth."user"'),
    ];
    expect(timeout).toBeGreaterThanOrEqual(0);
    for (const lock of locks) {
      expect(lock).toBeGreaterThan(timeout);
      expect(lock).toBeLessThan(reset);
    }
  });

  it("every auth user is confirmed", async () => {
    const rows = await owner`
      select id, email_verified from auth."user" order by id`;
    expect(rows.map((row) => [row.id, row.email_verified])).toEqual([
      ["auth-a", true],
      ["auth-b", true],
      ["auth-c", true],
    ]);
  });

  it("the session row is unchanged", async () => {
    const [after] = await owner`
      select * from auth.session where id = 'session-a'`;
    expect(after).toEqual(sessionBefore);
  });

  it("email_confirmation_sends exists, is empty, and netrics_app can insert, select and delete a row but not update one", async () => {
    expect(await owner`select * from email_confirmation_sends`).toHaveLength(0);
    const [inserted] = await app`
      insert into email_confirmation_sends (user_id, kind, client_address)
      values (${domainUsers["auth-a"]!}, 'send', '192.0.2.1')
      returning id, kind, created_at`;
    expect(inserted!.kind).toBe("send");
    expect(inserted!.created_at).toBeInstanceOf(Date);
    expect(await app`select id from email_confirmation_sends`).toHaveLength(1);
    await expect(
      app`update email_confirmation_sends set kind = 'change'`,
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      app`
        insert into email_confirmation_sends (user_id, kind, client_address)
        values (${domainUsers["auth-a"]!}, 'other', '192.0.2.1')`,
    ).rejects.toMatchObject({ code: "23514" });
    await app`delete from email_confirmation_sends where id = ${inserted!.id}`;
    expect(await app`select id from email_confirmation_sends`).toHaveLength(0);
  });

  it("deleting the users row deletes its sends", async () => {
    await owner`
      insert into email_confirmation_sends (user_id, kind, client_address)
      values (${domainUsers["auth-b"]!}, 'change', '192.0.2.2'),
             (${domainUsers["auth-c"]!}, 'send', '192.0.2.3')`;
    await owner`delete from users where id = ${domainUsers["auth-b"]!}`;
    const rows = await owner`select user_id from email_confirmation_sends`;
    expect(rows.map((row) => row.user_id)).toEqual([domainUsers["auth-c"]]);
  });
});
