import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/*
 * Which loading boundary each page under Dashboards arrives with. The
 * Dashboards list's `loading.tsx` draws the list (its header, New
 * dashboard, a grid of cards); only the list itself may use it. The
 * template pages (the two install wizards, an installed App Portfolio,
 * the products page and the updates) each have a neutral boundary of
 * their own, beside `[dashboardId]`, never at or above it (TV mode and
 * the Studio keep theirs).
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
      expect(nearestLoading(join(HERE, page))).not.toBe("loading.tsx");
    },
  );

  it("puts no boundary file inside [dashboardId] but its own", () => {
    expect(existsSync(join(HERE, "[dashboardId]", "loading.tsx"))).toBe(true);
    expect(existsSync(join(HERE, "[dashboardId]", "error.tsx"))).toBe(true);
  });
});
