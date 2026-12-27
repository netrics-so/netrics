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

// The idempotency keys migration (#1363, #1370) on data in the previous
// shape: workspaces, memberships and projects are untouched (the keys
// live in a table of their own, not in columns of theirs); afterwards the
// table is empty, under forced RLS, never updated by netrics_app,
// and its prune function is SECURITY DEFINER for the scheduler alone;
// prune_security_records is not changed. Its SQL is plain CREATE TABLE,
// POLICY and FUNCTION, not re-runnable by design: applied again it stops
// at the first statement and changes nothing; the migrator applied once
// more skips it. Found by name, not number.

const TAG_SUFFIX = "_idempotency_keys";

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

let testDb: TestDatabase;
let owner: postgres.Sql;

const coreRows = () => owner`
  select w.name as workspace, p.name as project, m.role
  from workspaces w
  left join projects p on p.workspace_id = w.id
  left join memberships m on m.workspace_id = w.id
  order by w.name, p.name`;

/** The security retention function's result, as the catalog holds it. */
const securityPruneResult = async () => {
  const [row] = await owner`
    select pg_get_function_result(p.oid) as result from pg_proc p
    where p.proname = 'prune_security_records'`;
  return row!.result as string;
};

let rowsBefore: unknown;
let securityBefore: string;

beforeAll(async () => {
  testDb = await createTestDatabase({ upTo: lastBefore() });
  owner = postgres(testDb.adminUrl, { max: 1, onnotice: () => undefined });
  const [workspace] = await owner`
    insert into workspaces (name) values ('W') returning id`;
  const [user] = await owner`
    insert into users (email, display_name)
    values ('a@example.com', 'A') returning id`;
  await owner`
    insert into memberships (workspace_id, user_id, role)
    values (${workspace!.id}, ${user!.id}, 'owner')`;
  await owner`
    insert into projects (workspace_id, name)
    values (${workspace!.id}, 'Alpha'), (${workspace!.id}, 'Beta')`;
  rowsBefore = await coreRows();
  securityBefore = await securityPruneResult();
  await testDb.migrate();
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });

afterAll(async () => {
  await owner?.end({ timeout: 5 }).catch(() => undefined);
  await testDb?.drop();
});

describe("migration, idempotency keys", () => {
  it("leaves workspaces, memberships and projects as they were and starts empty", async () => {
    expect(await coreRows()).toEqual(rowsBefore);
    const [{ n }] = (await owner`
      select count(*)::int as n from idempotency_keys`) as unknown as [
      { n: number },
    ];
    expect(n).toBe(0);
  });

  it("forces RLS and lets netrics_app insert, read and delete, never update", async () => {
    const [table] = await owner`
      select relrowsecurity, relforcerowsecurity from pg_class
      where relname = 'idempotency_keys'`;
    expect(table).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    const [grants] = await owner`
      select
        has_table_privilege('netrics_app', 'idempotency_keys', 'SELECT') as s,
        has_table_privilege('netrics_app', 'idempotency_keys', 'INSERT') as i,
        has_table_privilege('netrics_app', 'idempotency_keys', 'UPDATE') as u,
        has_table_privilege('netrics_app', 'idempotency_keys', 'DELETE') as d`;
    expect(grants).toEqual({ s: true, i: true, u: false, d: true });
    const policies = await owner`
      select policyname from pg_policies where tablename = 'idempotency_keys'
      order by policyname`;
    expect(policies.map((p) => p.policyname)).toEqual([
      "idempotency_keys_user",
      "idempotency_keys_workspace",
    ]);
  });

  it("adds prune_idempotency_keys, SECURITY DEFINER with the fixed search_path, for the scheduler role only, and leaves prune_security_records alone", async () => {
    const [fn] = await owner`
      select p.prosecdef as security_definer, p.proconfig as config,
             has_function_privilege('netrics_scheduler', p.oid, 'EXECUTE')
               as scheduler_may,
             has_function_privilege('netrics_app', p.oid, 'EXECUTE') as app_may,
             p.proacl::text[] as acl
      from pg_proc p where p.proname = 'prune_idempotency_keys'`;
    expect(fn!.security_definer).toBe(true);
    expect(fn!.config).toEqual(["search_path=public, pg_temp"]);
    expect(fn!.scheduler_may).toBe(true);
    expect(fn!.app_may).toBe(false);
    expect((fn!.acl as string[]).some((entry) => entry.startsWith("="))).toBe(
      false,
    );
    expect(await securityPruneResult()).toBe(securityBefore);
  });

  it("its SQL is not re-runnable by design: applied again it stops at the table that exists and changes nothing", async () => {
    const file = readFileSync(
      path.join(migrationsFolder, `${migrationTag()}.sql`),
      "utf8",
    );
    const statements = file
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    expect(statements.length).toBeGreaterThan(10);
    const before = await owner`
      select p.prosrc, p.proacl::text[] as acl from pg_proc p
      where p.proname = 'prune_idempotency_keys'`;
    await expect(
      owner.begin(async (tx) => {
        for (const statement of statements) await tx.unsafe(statement);
      }),
    ).rejects.toMatchObject({ code: "42P07" });
    expect(
      await owner`
        select p.prosrc, p.proacl::text[] as acl from pg_proc p
        where p.proname = 'prune_idempotency_keys'`,
    ).toEqual(before);
    expect(await coreRows()).toEqual(rowsBefore);
  });

  it("applied once more by the migrator changes nothing", async () => {
    await testDb.migrate();
    expect(await coreRows()).toEqual(rowsBefore);
    const [{ n }] = (await owner`
      select count(*)::int as n from pg_proc
      where proname = 'prune_idempotency_keys'`) as unknown as [{ n: number }];
    expect(n).toBe(1);
  });
});
