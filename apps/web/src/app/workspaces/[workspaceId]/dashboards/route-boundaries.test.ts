import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/*
 * Which boundaries the pages under Dashboards arrive with. No `loading`,
 * `error` or `not-found` file sits at or above `[dashboardId]`: TV mode
 * and the Studio would show it while they load (a Dashboards list
 * skeleton on a wall screen). The list's own are in its route group
 * `(list)`; the template pages (the two install wizards, an installed App
 * Portfolio, the products page and the updates) each have a neutral
 * boundary of their own, beside `[dashboardId]`.
 *
 * This file checks its own folders. The whole path from `app/` down to TV
 * mode, the Studio and the kiosk (`app/workspaces/` included) is owned by
 * the root's `app-boundaries.test.ts`, which walks every ancestor.
 */

const HERE = dirname(fileURLToPath(import.meta.url));

function pages(folder: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) found.push(...pages(path));
    else if (name === "page.tsx") found.push(path);
  }
  return found;
}

/** The nearest `loading.tsx` at or above a page's folder, up to here. */
function nearestLoading(page: string): string | null {
  let folder = dirname(page);
  for (;;) {
    const candidate = join(folder, "loading.tsx");
    if (existsSync(candidate)) return relative(HERE, candidate);
    if (folder === HERE) return null;
    folder = dirname(folder);
  }
}

describe("the Dashboards area's loading boundaries", () => {
  const templatePages = [
    ...pages(join(HERE, "stores")),
    ...pages(join(HERE, "developer")),
  ];

  it("finds the template pages", () => {
    expect(templatePages.length).toBeGreaterThanOrEqual(5);
  });

  it.each(templatePages.map((page) => [relative(HERE, page)]))(
    "%s does not arrive under the Dashboards list's skeleton",
    (page) => {
      const loading = nearestLoading(join(HERE, page));
      expect(loading).not.toBeNull();
      expect(loading).not.toContain("(list)");
    },
  );

  it.each(["loading.tsx", "error.tsx", "not-found.tsx"])(
    "has no %s at or above [dashboardId]",
    (file) => {
      expect(existsSync(join(HERE, file))).toBe(false);
      expect(existsSync(join(HERE, "..", file))).toBe(false);
    },
  );

  it("the list's own boundaries are in its route group", () => {
    expect(existsSync(join(HERE, "(list)", "page.tsx"))).toBe(true);
    expect(existsSync(join(HERE, "(list)", "loading.tsx"))).toBe(true);
    expect(existsSync(join(HERE, "(list)", "error.tsx"))).toBe(true);
  });

  it("puts no boundary file inside [dashboardId] but its own", () => {
    // None at `[dashboardId]/` itself since stage 5: TV mode's moved to
    // `tv/`, the Studio has its own in `studio/` (both owned by the root's
    // app-boundaries.test.ts), the dashboard page's are in `(page)/`.
    for (const file of ["loading.tsx", "error.tsx", "not-found.tsx"])
      expect(existsSync(join(HERE, "[dashboardId]", file)), file).toBe(false);
  });
});
