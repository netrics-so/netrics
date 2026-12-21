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

// Terms acceptance (migration 0114) on data in the previous shape: the
// accounts that exist keep their login records and domain users untouched
// and carry no acceptance (three null columns on each, no backfill), and
// the app role can write the columns of a new account. Found by its name,
// not its number.

const TAG_SUFFIX = "_terms_acceptance";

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
  const at = tags.findIndex((tag) => tag.endsWith(TAG_SUFFIX));
  expect(at).toBeGreaterThan(0);
  return tags[at - 1]!;
}

let testDb: TestDatabase;
let owner: postgres.Sql;
let app: postgres.Sql;
let usersBefore: Array<Record<string, unknown>>;
let authUsersBefore: Array<Record<string, unknown>>;

beforeAll(async () => {
  testDb = await createTestDatabase({ upTo: lastBefore() });
  owner = postgres(testDb.adminUrl, { max: 1, onnotice: () => undefined });

  for (const id of ["auth-a", "auth-b"]) {
    await owner`
      insert into auth."user" (id, name, email, email_verified)
      values (${id}, ${id}, ${`${id}@example.org`}, true)`;
    await owner`
      insert into users (auth_user_id, email, display_name, locale)
      values (${id}, ${`${id}@example.org`}, ${id}, 'de')`;
  }
  usersBefore = await owner`select * from users order by email`;
  authUsersBefore = await owner`select * from auth."user" order by email`;

  await testDb.migrate();
  app = postgres(testDb.appUrl, { max: 1, onnotice: () => undefined });
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await app?.end({ timeout: 5 });
  await owner?.end({ timeout: 5 });
  await testDb?.drop();
});

vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });

describe("migration 0114, terms acceptance", () => {
  it("sets the 5 s lock_timeout as its first statement and alters auth.user and users only under it", () => {
    const file = readFileSync(
      path.join(migrationsFolder, `${migrationTag()}.sql`),
      "utf8",
    );
    const statements = file
      .split("--> statement-breakpoint")
      .map((statement) =>
        statement
          .split("\n")
          .filter((line) => !line.trimStart().startsWith("--"))
          .join("\n")
          .trim(),
      )
      .filter((statement) => statement.length > 0);
    expect(statements[0]).toBe("SET LOCAL lock_timeout = '5s';");
    expect(statements.at(-1)).toBe("SET LOCAL lock_timeout TO DEFAULT;");
    const altered = statements.slice(1, -1).map((statement) => {
      // Nullable columns without a default: no rewrite, no backfill.
      expect(statement).not.toMatch(/NOT NULL|DEFAULT|UPDATE/i);
      return /^ALTER TABLE ("auth"\."user"|"users")\s/.exec(statement)?.[1];
    });
    expect(altered).toEqual(['"auth"."user"', '"users"']);
  });

  it("existing users keep their rows and the three columns are null", async () => {
    for (const [rows, before] of [
      [await owner`select * from users order by email`, usersBefore],
      [await owner`select * from auth."user" order by email`, authUsersBefore],
    ] as const) {
      expect(rows).toHaveLength(before.length);
      rows.forEach((row, index) => {
        const {
          terms_accepted_at: acceptedAt,
          terms_url: termsUrl,
          privacy_url: privacyUrl,
          ...rest
        } = row;
        expect(rest).toEqual(before[index]);
        expect([acceptedAt, termsUrl, privacyUrl]).toEqual([null, null, null]);
      });
    }
  });

  it("the app role writes and reads the three columns", async () => {
    const acceptedAt = new Date("2026-12-01T10:00:00Z");
    await owner`insert into auth."user" (id, name, email, email_verified)
      values ('auth-c', 'auth-c', 'auth-c@example.org', false)`;
    const [row] = await app`
      insert into users (auth_user_id, email, display_name, terms_accepted_at,
        terms_url, privacy_url)
      values ('auth-c', 'auth-c@example.org', 'auth-c', ${acceptedAt},
        'https://example.org/terms', 'https://example.org/privacy')
      returning terms_accepted_at, terms_url, privacy_url`;
    expect(row).toEqual({
      terms_accepted_at: acceptedAt,
      terms_url: "https://example.org/terms",
      privacy_url: "https://example.org/privacy",
    });
  });
});
