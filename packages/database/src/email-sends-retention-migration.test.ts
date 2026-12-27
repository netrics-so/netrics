import { readFileSync } from "node:fs";
import path from "node:path";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { migrationsFolder } from "./index.js";
import { pruneSecurityRecords } from "./security-retention.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// Records of confirmation mails and address changes (email_confirmation_sends,
// which keep the client's IP address) come under the security retention job:
// prune_security_records gains a result column, email_sends_deleted. The
// migration runs on a database at the migration before it, with rows of both
// ages; then the prune; then the migration's statements once more. Found by
// its name, not its number.

const TAG_SUFFIX = "_prune_email_sends";
const NOW = new Date("2031-03-15T12:00:00.000Z");
const HOUR = 60 * 60 * 1000;

/** The five result columns the function had before, in their order. */
const OLD_COLUMNS = [
  "audit_events_deleted",
  "sessions_deleted",
  "session_addresses_cleared",
  "rate_limits_deleted",
  "device_pairings_deleted",
];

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
  const tags = journalTags();
  const at = tags.indexOf(migrationTag());
  expect(at).toBeGreaterThan(0);
  return tags[at - 1]!;
}

function roleUrl(base: string, role: string): string {
  const url = new URL(base);
  url.username = role;
  url.password = role;
  return url.toString();
}

let testDb: TestDatabase;
let owner: postgres.Sql;
let scheduler: postgres.Sql;
let app: postgres.Sql;
let oldSend: string;
let youngSend: string;

beforeAll(async () => {
  testDb = await createTestDatabase({ upTo: lastBefore() });
  owner = postgres(testDb.adminUrl, { max: 1, onnotice: () => undefined });

  await owner`
    insert into auth."user" (id, name, email, email_verified)
    values ('auth-a', 'A', 'a@example.org', true)`;
  const [user] = await owner`
    insert into users (auth_user_id, email, display_name)
    values ('auth-a', 'a@example.org', 'A')
    returning id`;
  const userId = user!.id as string;
  const [old] = await owner`
    insert into email_confirmation_sends
      (user_id, kind, client_address, created_at)
    values (${userId}, 'send', '192.0.2.1',
            ${new Date(NOW.getTime() - 25 * HOUR).toISOString()}::timestamptz)
    returning id`;
  const [young] = await owner`
    insert into email_confirmation_sends
      (user_id, kind, client_address, created_at)
    values (${userId}, 'change', '192.0.2.2',
            ${new Date(NOW.getTime() - 23 * HOUR).toISOString()}::timestamptz)
    returning id`;
  oldSend = old!.id as string;
  youngSend = young!.id as string;

  await testDb.migrate();
  scheduler = postgres(roleUrl(testDb.adminUrl, "netrics_scheduler"), {
    max: 1,
    onnotice: () => undefined,
  });
  app = postgres(testDb.appUrl, { max: 1, onnotice: () => undefined });
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await app?.end({ timeout: 5 });
  await scheduler?.end({ timeout: 5 });
  await owner?.end({ timeout: 5 });
  await testDb?.drop();
});

vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });

async function sendIds(): Promise<string[]> {
  const rows = await owner`
    select id from email_confirmation_sends order by created_at`;
  return rows.map((row) => row.id as string);
}

/** The function's properties as the catalog holds them. */
async function functionFacts() {
  const [row] = await owner`
    select p.prosecdef as security_definer,
           p.proconfig as config,
           pg_get_function_result(p.oid) as result,
           has_function_privilege('netrics_scheduler', p.oid, 'EXECUTE')
             as scheduler_may,
           has_function_privilege('netrics_app', p.oid, 'EXECUTE') as app_may,
           p.proacl::text[] as acl
    from pg_proc p
    where p.proname = 'prune_security_records'`;
  return row!;
}

describe("migration, email sends under the security retention job", () => {
  it("leaves the rows in place; the next prune deletes those older than 24 hours and counts them", async () => {
    expect(await sendIds()).toEqual([oldSend, youngSend]);

    const result = await pruneSecurityRecords(drizzle(scheduler), NOW);

    expect(result.emailSendsDeleted).toBe(1);
    expect(await sendIds()).toEqual([youngSend]);
  });

  it("is one function, SECURITY DEFINER with the fixed search_path, executable by the scheduler role and not by the app role or PUBLIC", async () => {
    const [{ n }] = (await owner`
      select count(*)::int as n from pg_proc
      where proname = 'prune_security_records'`) as unknown as [{ n: number }];
    expect(n).toBe(1);
    const facts = await functionFacts();
    expect(facts.security_definer).toBe(true);
    expect(facts.config).toEqual(["search_path=public, pg_temp"]);
    expect(facts.scheduler_may).toBe(true);
    expect(facts.app_may).toBe(false);
    // No entry for PUBLIC ("=X/owner").
    expect((facts.acl as string[]).some((entry) => entry.startsWith("="))).toBe(
      false,
    );
    await expect(
      app`select * from prune_security_records(now(), '1 day', '1 day', 1)`,
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("keeps the five earlier columns by name and in order, so a scheduler built before it still reads them", async () => {
    const facts = await functionFacts();
    expect(facts.result).toBe(
      `TABLE(${[...OLD_COLUMNS, "email_sends_deleted"]
        .map((column) => `${column} integer`)
        .join(", ")})`,
    );
    // What the earlier code runs: select * and read the five names.
    const [row] = await scheduler`
      select * from prune_security_records(
        ${NOW.toISOString()}::timestamptz,
        make_interval(months => 12),
        make_interval(hours => 24),
        10000)`;
    expect(Object.keys(row!)).toEqual([...OLD_COLUMNS, "email_sends_deleted"]);
    for (const column of OLD_COLUMNS) {
      expect(typeof row![column]).toBe("number");
    }
  });

  it("its statements run again on the migrated database and leave the same function", async () => {
    const before = await functionFacts();
    const file = readFileSync(
      path.join(migrationsFolder, `${migrationTag()}.sql`),
      "utf8",
    );
    const statements = file
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    expect(statements.length).toBeGreaterThanOrEqual(4);
    await owner.begin(async (tx) => {
      for (const statement of statements) {
        await tx.unsafe(statement);
      }
    });
    expect(await functionFacts()).toEqual(before);

    const result = await pruneSecurityRecords(drizzle(scheduler), NOW);
    expect(result.emailSendsDeleted).toBe(0);
    expect(await sendIds()).toEqual([youngSend]);
  });
});
