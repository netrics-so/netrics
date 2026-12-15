import {
  mkdirSync,
  symlinkSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { diffSnapshots, groupChanges, snapshot } from "./tree-snapshot.ts";

/* What the dev-journeys runner reports as written during the journeys (#1260). */

const root = mkdtempSync(path.join(tmpdir(), "tree-snapshot-test-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function write(file: string, text: string, mtime: number) {
  const full = path.join(root, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, text);
  utimesSync(full, mtime, mtime);
}

describe("tree snapshots", () => {
  it("name what was added, changed and removed, without node_modules and .git", () => {
    write("apps/web/next-env.d.ts", "a", 1_000);
    write("apps/web/src/page.tsx", "a", 1_000);
    write("gone.txt", "a", 1_000);
    write("node_modules/pkg/index.js", "a", 1_000);
    write(".git/index", "a", 1_000);
    const before = snapshot(root);
    expect([...before.keys()].sort()).toEqual([
      "apps/web/next-env.d.ts",
      "apps/web/src/page.tsx",
      "gone.txt",
    ]);

    write("apps/web/next-env.d.ts", "ab", 3_000);
    write("apps/web/.next/dev/logs/next-development.log", "x", 2_000);
    write("node_modules/pkg/index.js", "b", 2_000);
    write(".git/index", "b", 2_000);
    rmSync(path.join(root, "gone.txt"));
    const changes = diffSnapshots(before, snapshot(root));

    expect(changes).toEqual([
      {
        path: "apps/web/.next/dev/logs/next-development.log",
        kind: "added",
        mtimeMs: 2_000_000,
      },
      { path: "apps/web/next-env.d.ts", kind: "changed", mtimeMs: 3_000_000 },
      { path: "gone.txt", kind: "removed" },
    ]);
    expect(groupChanges(changes)).toEqual([
      "apps/web/.next/dev/…: 1 added",
      "apps/web/next-env.d.ts: 1 changed",
      "gone.txt: 1 removed",
    ]);
  });

  it("a file rewritten with the same size counts by its time", () => {
    write("same.txt", "a", 1_000);
    const before = snapshot(root);
    write("same.txt", "b", 5_000);
    expect(diffSnapshots(before, snapshot(root))).toContainEqual({
      path: "same.txt",
      kind: "changed",
      mtimeMs: 5_000_000,
    });
  });

  it("does not follow or list symbolic links (no loops)", () => {
    write("linked/real.txt", "a", 1_000);
    symlinkSync(root, path.join(root, "linked/loop"));
    symlinkSync(
      path.join(root, "linked/real.txt"),
      path.join(root, "linked/alias.txt"),
    );
    const files = [...snapshot(root).keys()].filter((file) =>
      file.startsWith("linked/"),
    );
    expect(files).toEqual(["linked/real.txt"]);
  });
});
