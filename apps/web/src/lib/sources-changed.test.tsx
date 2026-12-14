// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { useSourcesChanged, type SourcesChangedNext } from "./sources-changed";

const calls: string[] = [];
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: (href: string) => calls.push(`push ${href}`),
    replace: (href: string) => calls.push(`replace ${href}`),
    refresh: () => calls.push("refresh"),
  }),
}));

let changed: ((next?: SourcesChangedNext) => void) | null = null;
function Probe() {
  changed = useSourcesChanged();
  return null;
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  calls.length = 0;
});

describe("useSourcesChanged", () => {
  it("navigates first, then renders the new page with the layout again", async () => {
    ({ unmount } = await mountI18n(<Probe />));
    changed!({ href: "/workspaces/w/sources?deleted=1" });
    changed!({
      href: "/workspaces/w/connections/new?step=done",
      replace: true,
    });
    changed!();
    expect(calls).toEqual([
      "push /workspaces/w/sources?deleted=1",
      "refresh",
      "replace /workspaces/w/connections/new?step=done",
      "refresh",
      "refresh",
    ]);
  });
});

// Every mutation of a source, in the browser's API clients (lib/api.ts,
// lib/custom-api.ts). The shell's source health is the workspace
// layout's; a page that changes a source without useSourcesChanged leaves
// the bell and the Data badge as they were.
const SOURCE_MUTATIONS = [
  "createConnection",
  "createConnections",
  "createSharedKeyConnections",
  "connectDefinition",
  "updateConnection",
  "applyConnectionUpdate",
  "toggleConnectionDataset",
  "removeConnectionDatasetData",
  "updateConnectionRetention",
  "enableAppStoreAnalytics",
  "triggerConnectionSync",
  "requestHistoryReload",
  "deleteConnection",
];
const CALL = new RegExp(`\\b(?:${SOURCE_MUTATIONS.join("|")})\\(`);

/**
 * Callers that change nothing the shell reads (a source's name, setup,
 * state or existence), each with the reason.
 */
const LEAVES_THE_SHELL: Record<string, string> = {
  "app/workspaces/[workspaceId]/connections/[connectionId]/app-store-analytics-panel.tsx":
    "stores the Admin key, an additional key: the main key and its auth state stay",
  "app/workspaces/[workspaceId]/connections/[connectionId]/app-store-reviews-panel.tsx":
    "stores or removes the reviews key, an additional key: the main key and its auth state stay",
};

const root = resolve(import.meta.dirname, "..");
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });
}

describe("source mutations", () => {
  it("every page that changes a source tells the shell through useSourcesChanged", () => {
    const callers = sourceFiles(root)
      .map((path) => relative(root, path))
      // The clients that define them.
      .filter((path) => path !== "lib/api.ts" && path !== "lib/custom-api.ts")
      .filter((path) => CALL.test(readFileSync(join(root, path), "utf8")));
    // More than the two pages the stage 2 review named.
    expect(callers.length).toBeGreaterThan(10);
    const missing = callers.filter(
      (path) =>
        !(path in LEAVES_THE_SHELL) &&
        !readFileSync(join(root, path), "utf8").includes("useSourcesChanged("),
    );
    expect(missing).toEqual([]);
    // An exception that no longer calls a mutation is dropped.
    for (const path of Object.keys(LEAVES_THE_SHELL))
      expect(callers).toContain(path);
  });
});
