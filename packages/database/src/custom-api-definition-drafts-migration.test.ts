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

// Drafts of custom API definitions (#1188) on data in the previous shape:
// existing definitions, archived ones included, become 'ready' with no
// draft; the state check holds; the app role may delete drafts of its own
// workspace only, never a definition with versions. Found by its name.

const TAG_SUFFIX = "_custom_api_definition_drafts";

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
let workspaceId: string;
let otherWorkspaceId: string;
const existing: string[] = [];

function asApp<T>(
  workspace: string,
  run: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  return app.begin(async (tx) => {
    await tx`select set_config('app.workspace_id', ${workspace}, true)`;
    return run(tx);
  }) as Promise<T>;
}

beforeAll(async () => {
  testDb = await createTestDatabase({ upTo: lastBefore() });
  owner = postgres(testDb.adminUrl, { max: 1, onnotice: () => undefined });
  const [workspace, other] = await owner`
    insert into workspaces (name) values ('W'), ('Other') returning id`;
  workspaceId = workspace!.id as string;
  otherWorkspaceId = other!.id as string;
  for (const [name, archived] of [
    ["Shop", false],
    ["Old shop", true],
  ] as const) {
    const [row] = await owner`
      insert into custom_api_definitions
        (workspace_id, name, current_version, archived_at)
      values (${workspaceId}, ${name}, 2, ${archived ? new Date() : null})
      returning id`;
    existing.push(row!.id as string);
  }
  await testDb.migrate();
  app = postgres(testDb.appUrl, { max: 1, onnotice: () => undefined });
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });

afterAll(async () => {
  await app?.end({ timeout: 5 }).catch(() => undefined);
  await owner?.end({ timeout: 5 }).catch(() => undefined);
  await testDb?.drop();
});

describe("the custom API definition drafts migration", () => {
  it("makes every existing definition ready, with no draft", async () => {
    const rows = await owner`
      select name, status, draft, current_version from custom_api_definitions
      order by name`;
    expect(rows).toEqual([
      { name: "Old shop", status: "ready", draft: null, current_version: 2 },
      { name: "Shop", status: "ready", draft: null, current_version: 2 },
    ]);
  });

  it("holds the state's shape", async () => {
    for (const [status, version, draft, archived] of [
      ["draft", 1, { step: "basics", state: {} }, false],
      ["draft", 0, null, false],
      ["draft", 0, { step: "basics", state: {} }, true],
      ["ready", 0, null, false],
      ["ready", 1, { step: "basics", state: {} }, false],
      ["gone", 1, null, false],
    ] as const) {
      await expect(
        owner`
          insert into custom_api_definitions
            (workspace_id, name, status, current_version, draft, archived_at)
          values (${workspaceId}, 'Bad', ${status}, ${version},
            ${draft ? owner.json(draft) : null},
            ${archived ? new Date() : null})`,
      ).rejects.toMatchObject({ code: "23514" });
    }
  });

  it("lets the app role delete its own drafts only", async () => {
    const draftOf = async (workspace: string) =>
      (
        await owner`
          insert into custom_api_definitions
            (workspace_id, name, status, current_version, draft)
          values (${workspace}, 'Draft', 'draft', 0,
            ${owner.json({ step: "basics", state: {} })})
          returning id`
      )[0]!.id as string;
    const ours = await draftOf(workspaceId);
    const theirs = await draftOf(otherWorkspaceId);
    const deleted = await asApp(
      workspaceId,
      (tx) => tx`
        delete from custom_api_definitions
        where id in ${tx([ours, theirs, ...existing])}
        returning id`,
    );
    expect(deleted.map((row) => row.id)).toEqual([ours]);
    const left = await owner`
      select id from custom_api_definitions where id in ${owner([
        theirs,
        ...existing,
      ])}`;
    expect(left).toHaveLength(3);
  });
});
