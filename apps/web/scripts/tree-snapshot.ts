/**
 * Which files in the repository were written while the development-mode
 * journeys ran (#1260). next dev (Turbopack) watches the whole workspace
 * root, so a file written there during the journeys is a candidate for
 * the recompiles that reload every page. A snapshot is every file's
 * modification time and size, without `node_modules` and `.git` (too
 * large to walk, and not what a run writes); the diff of two snapshots
 * names what was added, changed or removed in between.
 */
import { readdirSync, statSync } from "node:fs";
import path from "node:path";

/** Path relative to the root (with `/`) → modification time and size. */
export type Snapshot = Map<string, { mtimeMs: number; size: number }>;

const SKIPPED = new Set(["node_modules", ".git"]);

export function snapshot(root: string): Snapshot {
  const files: Snapshot = new Map();
  const walk = (dir: string) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return; // Removed while walking.
    }
    for (const entry of entries) {
      if (SKIPPED.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile())
        try {
          const { mtimeMs, size } = statSync(full);
          files.set(path.relative(root, full).split(path.sep).join("/"), {
            mtimeMs,
            size,
          });
        } catch {
          // Removed while walking.
        }
    }
  };
  walk(root);
  return files;
}

export type Change = {
  path: string;
  kind: "added" | "changed" | "removed";
  /** When it was written (added, changed); undefined when removed. */
  mtimeMs?: number;
};

/** What differs between `before` and `after`, sorted by write time. */
export function diffSnapshots(before: Snapshot, after: Snapshot): Change[] {
  const changes: Change[] = [];
  for (const [file, now] of after) {
    const was = before.get(file);
    if (!was) changes.push({ path: file, kind: "added", mtimeMs: now.mtimeMs });
    else if (was.mtimeMs !== now.mtimeMs || was.size !== now.size)
      changes.push({ path: file, kind: "changed", mtimeMs: now.mtimeMs });
  }
  for (const file of before.keys())
    if (!after.has(file)) changes.push({ path: file, kind: "removed" });
  return changes.sort(
    (a, b) =>
      (a.mtimeMs ?? Infinity) - (b.mtimeMs ?? Infinity) ||
      a.path.localeCompare(b.path),
  );
}

/**
 * The changes grouped by their first `depth` path segments, with counts,
 * most first: `apps/web/.next/dev` 412 changed, 3 added.
 */
export function groupChanges(changes: Change[], depth = 4): string[] {
  const groups = new Map<string, Record<Change["kind"], number>>();
  for (const change of changes) {
    const segments = change.path.split("/");
    const key =
      segments.length > depth
        ? `${segments.slice(0, depth).join("/")}/…`
        : change.path;
    const counts = groups.get(key) ?? { added: 0, changed: 0, removed: 0 };
    counts[change.kind] += 1;
    groups.set(key, counts);
  }
  const total = (c: Record<Change["kind"], number>) =>
    c.added + c.changed + c.removed;
  return [...groups]
    .sort((a, b) => total(b[1]) - total(a[1]) || a[0].localeCompare(b[0]))
    .map(
      ([key, c]) =>
        `${key}: ${(["changed", "added", "removed"] as const)
          .filter((kind) => c[kind] > 0)
          .map((kind) => `${c[kind]} ${kind}`)
          .join(", ")}`,
    );
}
