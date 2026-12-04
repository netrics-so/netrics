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

// Sibling refresh tokens (#992) on data in the previous shape: devices
// whose tokens were rotated, and retried, by the earlier rule keep working,
// and their pairs are linked so the new rule revokes the right ones.
// Found by its name, not its number.

const TAG_SUFFIX = "_device_sibling_refresh_tokens";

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
let deviceId: string;
let tiedId: string;

/** Hashes stand in for tokens: the function only ever sees hashes. */
function rotate(refresh: string, next: string, sql: postgres.Sql = owner) {
  return sql<{ status: string }[]>`
    select status from rotate_device_refresh_token(
      ${`refresh-${refresh}`}, ${`access-${next}`}, now() + interval '1 hour',
      ${`refresh-${next}`}, now() + interval '90 days',
      make_interval(secs => 300))`.then((rows) => rows[0]!.status);
}

async function live(hash: string): Promise<boolean> {
  const [row] = await owner<{ revoked_at: Date | null }[]>`
    select revoked_at from principal_tokens where token_hash = ${hash}`;
  return row !== undefined && row.revoked_at === null;
}

beforeAll(async () => {
  testDb = await createTestDatabase({ upTo: lastBefore() });
  owner = postgres(testDb.adminUrl, { max: 1, onnotice: () => undefined });
  const [workspace] = await owner`
    insert into workspaces (name) values ('W') returning id`;
  const [device] = await owner`
    insert into devices (workspace_id, name)
    values (${workspace!.id}, 'Lobby') returning id`;
  deviceId = device!.id as string;
  // The pairing's pair, then a rotation and a retry by the earlier rule:
  // the retry revoked the first successor (b) and issued c.
  await owner`
    insert into principal_tokens
      (kind, name, token_hash, scopes, workspace_id, device_id, expires_at)
    values
      ('device', 'Lobby', 'access-a', array['device:read'], ${workspace!.id},
        ${deviceId}, now() + interval '1 hour'),
      ('device', 'Lobby', 'refresh-a', array['device:refresh'],
        ${workspace!.id}, ${deviceId}, now() + interval '90 days')`;
  expect(await rotate("a", "b")).toBe("rotated");
  expect(await rotate("a", "c")).toBe("rotated");
  expect(await live("refresh-b")).toBe(false);

  // A second device whose rotation and retry share one created_at (the
  // transaction's start time): its pairs cannot be told apart by time.
  const [tied] = await owner`
    insert into devices (workspace_id, name)
    values (${workspace!.id}, 'Tied') returning id`;
  tiedId = tied!.id as string;
  await owner`
    insert into principal_tokens
      (kind, name, token_hash, scopes, workspace_id, device_id, expires_at)
    values
      ('device', 'Tied', 'access-ta', array['device:read'], ${workspace!.id},
        ${tiedId}, now() + interval '1 hour'),
      ('device', 'Tied', 'refresh-ta', array['device:refresh'],
        ${workspace!.id}, ${tiedId}, now() + interval '90 days')`;
  await owner.begin(async (tx) => {
    const sql = tx as unknown as postgres.Sql;
    expect(await rotate("ta", "tb", sql)).toBe("rotated");
    expect(await rotate("ta", "tc", sql)).toBe("rotated");
  });
  const [tie] = await owner<{ ties: number }[]>`
    select count(distinct created_at)::int as ties from principal_tokens
    where device_id = ${tiedId} and parent_id is not null`;
  expect(tie!.ties).toBe(1);
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });

afterAll(async () => {
  await owner?.end({ timeout: 5 }).catch(() => undefined);
  await testDb?.drop();
});

describe("the sibling refresh token migration", () => {
  // One ordered test: the device's tokens are migrated once, then used.
  it("links the pairs of earlier rotations, revokes nothing, and keeps the device working", async () => {
    await testDb.migrate();
    const rows = await owner<
      { token_hash: string; refresh: string | null; revoked: boolean }[]
    >`
      select a.token_hash, r.token_hash as refresh,
        a.revoked_at is not null as revoked
      from principal_tokens a
      left join principal_tokens r on r.id = a.refresh_id
      where a.device_id = ${deviceId} and 'device:read' = any (a.scopes)
      order by a.token_hash`;
    expect(rows).toEqual([
      // The pairing's own pair has no parent and needs no link.
      { token_hash: "access-a", refresh: null, revoked: false },
      { token_hash: "access-b", refresh: "refresh-b", revoked: true },
      { token_hash: "access-c", refresh: "refresh-c", revoked: false },
    ]);
    expect(await live("refresh-c")).toBe(true);

    // By the new rule: a retry of `a`, still within the window: a sibling of c.
    expect(await rotate("a", "d")).toBe("rotated");
    expect(await live("refresh-c")).toBe(true);
    expect(await live("refresh-d")).toBe(true);
    // c continues: d's pair ends, c's own access token stays.
    expect(await rotate("c", "e")).toBe("rotated");
    expect(await live("refresh-d")).toBe(false);
    expect(await live("access-d")).toBe(false);
    expect(await live("access-c")).toBe(true);
    expect(await live("refresh-e")).toBe(true);
    // And `a` again is reuse now: c was rotated.
    expect(await rotate("a", "f")).toBe("reused");
    expect(await live("refresh-e")).toBe(false);

    // The tied device: its live access token is linked to the one live
    // refresh token (the earlier rule left one successor pair live), so
    // rotating that refresh token keeps its own access token valid.
    const [link] = await owner<{ refresh: string | null }[]>`
      select r.token_hash as refresh
      from principal_tokens a
      left join principal_tokens r on r.id = a.refresh_id
      where a.token_hash = 'access-tc'`;
    expect(link).toEqual({ refresh: "refresh-tc" });
    expect(await rotate("tc", "td")).toBe("rotated");
    expect(await live("access-tc")).toBe(true);
    expect(await live("refresh-td")).toBe(true);
  });
});
