import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

/*
 * The web app's `loading`, `error` and `not-found` files and where they
 * reach (plan "Boundary files", spec "Not found and errors outside the
 * shell"). In the App Router such a file applies to every route beneath
 * its folder, so one in the wrong place would draw an admin page state,
 * a skeleton or the site frame on a wall screen. The dashboard surfaces
 * (TV mode, the browser kiosk, the Studio) keep what they show today:
 *
 * - No boundary file at `app/` but the two named exceptions,
 *   `not-found.tsx` (an unknown URL, someone else's workspace, TV mode's
 *   unknown dashboard on purpose) and `global-error.tsx` (what nothing
 *   else catches; it has no frame and no notice bar).
 * - None at the workspace folder, none at or above
 *   `dashboards/[dashboardId]/` but the two stage 3 left at
 *   `[dashboardId]/`, none in TV mode's or the Studio's own folders.
 * - None under `app/(screen)/` (the kiosk).
 */

const APP = "apps/web/src/app";
const WS = `${APP}/workspaces/[workspaceId]`;
const DASHBOARD = `${WS}/dashboards/[dashboardId]`;
const KINDS = ["loading.tsx", "error.tsx", "not-found.tsx"] as const;

/** Every file under `folder`, as paths. */
function files(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

/**
 * The boundary file of `kind` that a page in `folder` arrives under: the
 * nearest at or above its folder, up to `app/`, or null (an error then
 * reaches `global-error.tsx`; a not-found `app/not-found.tsx`).
 */
function nearest(folder: string, kind: string): string | null {
  for (let at = folder; ; at = dirname(at)) {
    const candidate = join(at, kind);
    if (existsSync(candidate)) return relative(APP, candidate);
    if (at === APP) return null;
  }
}

describe("the app's boundary files", () => {
  it("are at app/ only not-found.tsx and global-error.tsx", () => {
    expect(existsSync(join(APP, "not-found.tsx"))).toBe(true);
    expect(existsSync(join(APP, "global-error.tsx"))).toBe(true);
    expect(existsSync(join(APP, "error.tsx"))).toBe(false);
    expect(existsSync(join(APP, "loading.tsx"))).toBe(false);
    expect(existsSync(join(APP, "global-not-found.tsx"))).toBe(false);
  });

  it.each(KINDS)("has no %s at the workspace folder", (kind) => {
    expect(existsSync(join(WS, kind))).toBe(false);
  });

  it.each(KINDS)("has no %s at or above dashboards/[dashboardId]/", (kind) => {
    expect(existsSync(join(WS, "dashboards", kind))).toBe(false);
    // `[dashboardId]/` keeps stage 3's loading and error, nothing else.
    expect(existsSync(join(DASHBOARD, kind))).toBe(kind !== "not-found.tsx");
  });

  it("puts none in TV mode's or the Studio's folders", () => {
    for (const surface of ["tv", "studio"]) {
      const found = files(join(DASHBOARD, surface)).filter((path) =>
        KINDS.some((kind) => path.endsWith(`${sep}${kind}`)),
      );
      expect(found, surface).toEqual([]);
    }
  });

  it("puts none under app/(screen)/", () => {
    const found = files(join(APP, "(screen)")).filter((path) =>
      KINDS.some((kind) => path.endsWith(`${sep}${kind}`)),
    );
    expect(found).toEqual([]);
  });

  it("gives (site) and (entry) an error.tsx of their own, no loading or not-found", () => {
    for (const group of ["(site)", "(entry)"]) {
      expect(existsSync(join(APP, group, "error.tsx")), group).toBe(true);
      expect(existsSync(join(APP, group, "loading.tsx")), group).toBe(false);
      expect(existsSync(join(APP, group, "not-found.tsx")), group).toBe(false);
    }
  });
});

/*
 * What each surface arrives under for (i) a thrown render error, (ii) a
 * not-found and (iii) a slow load: the same files as before this stage's
 * Task 19 for the error and the load; for a not-found the app's page,
 * which before was Next's bare default (TV mode and the Studio call
 * `notFound()` for an unknown dashboard; the kiosk never does).
 */
describe("the dashboard surfaces' boundaries", () => {
  const SURFACES = {
    kiosk: join(APP, "(screen)", "kiosk"),
    tv: join(DASHBOARD, "tv"),
    studio: join(DASHBOARD, "studio"),
  } as const;

  it.each(Object.entries(SURFACES))("%s has a page", (_, folder) => {
    expect(existsSync(join(folder, "page.tsx"))).toBe(true);
  });

  it("the kiosk: no error or loading file above it, and it never calls notFound()", () => {
    expect(nearest(SURFACES.kiosk, "error.tsx")).toBe(null);
    expect(nearest(SURFACES.kiosk, "loading.tsx")).toBe(null);
    expect(nearest(SURFACES.kiosk, "not-found.tsx")).toBe("not-found.tsx");
    for (const file of files(SURFACES.kiosk))
      expect(readFileSync(file, "utf8"), file).not.toMatch(/\bnotFound\(/);
  });

  it.each(["tv", "studio"] as const)(
    "%s: stage 3's error and loading at [dashboardId], the app's not-found",
    (surface) => {
      const folder = SURFACES[surface];
      const own = relative(APP, DASHBOARD);
      expect(nearest(folder, "error.tsx")).toBe(join(own, "error.tsx"));
      expect(nearest(folder, "loading.tsx")).toBe(join(own, "loading.tsx"));
      expect(nearest(folder, "not-found.tsx")).toBe("not-found.tsx");
    },
  );

  it("not-found answers a screen surface's address without the site frame", () => {
    const source = readFileSync(join(APP, "not-found.tsx"), "utf8");
    expect(source).toContain("<NotFoundByPath");
    expect(source).toContain("surface={<SurfaceNotFound />}");
  });

  it("global-error draws no frame, notice bar or watcher of the app", () => {
    const source = readFileSync(join(APP, "global-error.tsx"), "utf8");
    for (const part of [
      "SiteFrame",
      "OutsideShellNotices",
      "NotifyProvider",
      "DeployWatcher",
      "SessionNotices",
      "tv.css",
      "globals.css",
    ])
      expect(source, part).not.toContain(part);
  });
});
