import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/*
 * Every dirty editor asks at browser Back too (packages/ui README, "Page
 * patterns", rule 2): each `useLeaveGuard(` call passes `history: true`,
 * except a guard that a history guard of the same flow covers at Back.
 */

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Guards without `history`, each with the guard that asks at Back. */
const WITHOUT_HISTORY: Record<string, string> = {
  // The wizard's drafts: its own Back guard (backDialog) asks at Back.
  "app/workspaces/[workspaceId]/connections/new/new-connection-wizard.tsx":
    "the wizard's backDialog",
  // A step's form inside the wizard: it reports to the wizard's
  // UnsavedWorkScope, whose Back guard asks.
  "app/workspaces/[workspaceId]/connections/new/apple-ads-setup.tsx":
    "the wizard's backDialog",
  // The builder's link guard: its backDialog asks where Back leaves it.
  "components/custom-api/use-builder.ts": "the builder's backDialog",
};

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Each call's argument list, as written. */
function calls(text: string): string[] {
  const found: string[] = [];
  let at = text.indexOf("useLeaveGuard(");
  while (at >= 0) {
    let depth = 0;
    let end = at + "useLeaveGuard".length;
    for (; end < text.length; end++) {
      if (text[end] === "(") depth++;
      else if (text[end] === ")" && --depth === 0) break;
    }
    found.push(text.slice(at, end + 1));
    at = text.indexOf("useLeaveGuard(", end);
  }
  return found;
}

describe("leave guard callers", () => {
  const guarded = sources(SRC)
    .filter((path) => !path.includes(`${join("lib", "leave-guard")}`))
    .map((path) => ({
      file: relative(SRC, path),
      calls: calls(readFileSync(path, "utf8")),
    }))
    .filter((entry) => entry.calls.length > 0);

  it("finds the guards it checks", () => {
    // A reader that finds nothing would pass everything.
    expect(guarded.length).toBeGreaterThan(20);
  });

  it("every guard asks at browser Back, or a Back guard of its flow does", () => {
    const missing = guarded.flatMap(({ file, calls: found }) =>
      found
        .filter((call) => !/history:\s*true/.test(call))
        .map(() => file)
        .filter((path) => !(path in WITHOUT_HISTORY)),
    );
    expect(missing).toEqual([]);
  });

  it("each exception still holds a guard without history", () => {
    for (const file of Object.keys(WITHOUT_HISTORY)) {
      const found = guarded.find((entry) => entry.file === file)?.calls ?? [];
      expect(
        found.some((call) => !/history:\s*true/.test(call)),
        file,
      ).toBe(true);
    }
  });
});
