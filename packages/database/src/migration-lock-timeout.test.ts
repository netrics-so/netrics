import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { migrationsFolder } from "./index.js";

// connections and connection_state are read and written by every request
// path and every sync (0107): a migration that alters one of them sets
// `lock_timeout` to 5 s first, so a lock not granted fails the migration
// (to be re-run) instead of queueing every workspace page and sync behind
// a long-running transaction. Required since 0081, the first to do it.

const FIRST = 81;
/** Applied before the rule was checked; migrations never change. */
const APPLIED_WITHOUT: ReadonlySet<string> = new Set(["0099_cursor_mid_run"]);
const ALTERS = /ALTER TABLE "(connections|connection_state)"/;
const TIMEOUT = "SET LOCAL lock_timeout = '5s';";

const migrations = readdirSync(migrationsFolder)
  .filter((file) => /^\d{4}_.+\.sql$/.test(file))
  .filter((file) => Number(file.slice(0, 4)) >= FIRST)
  .map((file) => ({
    tag: file.replace(/\.sql$/, ""),
    sql: readFileSync(path.join(migrationsFolder, file), "utf8"),
  }))
  .filter(({ sql }) => ALTERS.test(sql));

describe("migrations that alter connections or connection_state", () => {
  it("are found (0107 is one)", () => {
    expect(migrations.map(({ tag }) => tag)).toContain(
      "0107_connection_disabled_datasets",
    );
  });

  it.each(migrations.filter(({ tag }) => !APPLIED_WITHOUT.has(tag)))(
    "$tag sets a 5 s lock timeout before it alters them",
    ({ sql }) => {
      const timeout = sql.indexOf(TIMEOUT);
      expect(timeout).toBeGreaterThanOrEqual(0);
      expect(timeout).toBeLessThan(sql.search(ALTERS));
    },
  );
});
