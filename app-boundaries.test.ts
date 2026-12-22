import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

import {
  SCREEN_SURFACE_FOLDERS,
  screenSurface,
} from "./apps/web/src/lib/screen-surface";

/*
 * The one owner of the web app's boundary files on the way to a screen
 * surface (plan "Boundary files", spec "Not found and errors outside the
 * shell"). In the App Router a `loading`, `error`, `not-found`,
 * `template`, `default`, `forbidden` or `unauthorized` file applies to
 * every route beneath its folder, in any of the page extensions (`.tsx`,
 * `.ts`, `.jsx`, `.js`), so one in the wrong place would draw an admin
 * page state, a skeleton, a wrapper or the site frame on a wall screen.
 * The surfaces (TV mode, the browser kiosk, the Studio) are the folders
 * of SCREEN_SURFACE_FOLDERS in lib/screen-surface.ts, the same rule that
 * reads their addresses; a test below fails when a page folder appears
 * beside them that the rule does not name, or when the rule reads one
 * of their addresses as another surface.
 *
 * The walk covers every folder from `app/` down to each surface and every
 * folder below it, so a route group inserted on the path later is covered
 * too. On that path only the named files may exist:
 *
 * - at `app/`: `not-found.tsx` (an unknown URL, someone else's workspace,
 *   TV mode's unknown dashboard on purpose; it answers a surface's address
 *   without the site frame) and `global-error.tsx` (what nothing else
 *   catches; no frame, no notice bar);
 * - at `dashboards/[dashboardId]/`: the `loading.tsx` and `error.tsx`
 *   stage 3 left there (TV mode's error is one bare line);
 * - nothing else: none at the workspace folder, none in TV mode's, the
 *   Studio's or the kiosk's own folders, none under `app/(screen)/`.
 */

const APP = "apps/web/src/app";
const WS = `${APP}/workspaces/[workspaceId]`;
const DASHBOARD = `${WS}/dashboards/[dashboardId]`;

/** Every file name Next reads as a boundary or wrapper of a segment. */
const BOUNDARY =
  /^(loading|error|not-found|template|default|forbidden|unauthorized|global-error|global-not-found)\.(tsx|ts|jsx|js)$/;

/** The boundary files directly in `folder`, as paths under `app/`. */
function boundaryFiles(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => BOUNDARY.test(name))
    .filter((name) => statSync(join(folder, name)).isFile())
    .map((name) => relative(APP, join(folder, name)))
    .sort();
}

const SURFACES = Object.fromEntries(
  Object.entries(SCREEN_SURFACE_FOLDERS).map(([surface, folder]) => [
    surface,
    join(APP, folder),
  ]),
) as Record<keyof typeof SCREEN_SURFACE_FOLDERS, string>;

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

/** The boundary files a screen surface may arrive under: the named ones. */
const ALLOWED_ON_SURFACE_PATHS = new Set([
  "not-found.tsx",
  "global-error.tsx",
  join(relative(APP, DASHBOARD), "loading.tsx"),
  join(relative(APP, DASHBOARD), "error.tsx"),
]);

/** Every folder from `app/` down to `folder`, both included. */
function chain(folder: string): string[] {
  const folders: string[] = [];
  for (let at = folder; ; at = dirname(at)) {
    folders.unshift(at);
    if (at === APP) return folders;
  }
}

/** Every folder under `folder`, itself included. */
function subtree(folder: string): string[] {
  return [
    folder,
    ...readdirSync(folder).flatMap((name) => {
      const path = join(folder, name);
      return statSync(path).isDirectory() ? subtree(path) : [];
    }),
  ];
}

describe("the app's boundary files", () => {
  // The one owner of the whole path (stage 3's route-boundaries.test.ts
  // checks its own folders): every folder from app/ down to TV mode, the
  // Studio and the kiosk, and every folder below them, holds no loading,
  // error or not-found file but the named ones. Walking each ancestor,
  // instead of listing folders, also covers `app/workspaces/` and a route
  // group inserted on the path later.
  it.each(Object.entries(SURFACES))(
    "on the path to %s, no boundary file but the named ones",
    (_, surface) => {
      const found = [...chain(dirname(surface)), ...subtree(surface)].flatMap(
        (folder) => boundaryFiles(folder),
      );
      expect(
        found.filter((path) => !ALLOWED_ON_SURFACE_PATHS.has(path)),
      ).toEqual([]);
      // The named ones are there (so the walk did reach them).
      expect(found.sort()).toEqual(
        [...ALLOWED_ON_SURFACE_PATHS]
          .filter((path) =>
            surface.includes("(screen)") ? !path.includes(sep) : true,
          )
          .sort(),
      );
    },
  );

  it("are at app/ only not-found.tsx and global-error.tsx", () => {
    expect(boundaryFiles(APP)).toEqual(["global-error.tsx", "not-found.tsx"]);
  });

  it("has none at the workspace folder", () => {
    expect(boundaryFiles(WS)).toEqual([]);
  });

  it("has none at or above dashboards/[dashboardId]/ but stage 3's two", () => {
    expect(boundaryFiles(join(WS, "dashboards"))).toEqual([]);
    expect(boundaryFiles(DASHBOARD)).toEqual(
      [
        join(relative(APP, DASHBOARD), "error.tsx"),
        join(relative(APP, DASHBOARD), "loading.tsx"),
      ].sort(),
    );
  });

  it("puts none in TV mode's, the Studio's or the kiosk's folders, nor under app/(screen)/", () => {
    for (const folder of [
      SURFACES.tv,
      SURFACES.studio,
      join(APP, "(screen)"),
    ]) {
      const found = subtree(folder).flatMap((at) => boundaryFiles(at));
      expect(found, folder).toEqual([]);
    }
  });

  it("the walk's pattern knows every spelling and kind", () => {
    for (const name of [
      "error.js",
      "loading.jsx",
      "not-found.ts",
      "template.tsx",
      "default.tsx",
      "forbidden.ts",
      "unauthorized.jsx",
    ])
      expect(BOUNDARY.test(name), name).toBe(true);
    for (const name of [
      "page.tsx",
      "layout.tsx",
      "error.test.tsx",
      "errors.tsx",
    ])
      expect(BOUNDARY.test(name), name).toBe(false);
  });

  it("gives (site) and (entry) an error.tsx of their own and nothing else", () => {
    for (const group of ["(site)", "(entry)"]) {
      expect(boundaryFiles(join(APP, group)), group).toEqual([
        join(group, "error.tsx"),
      ]);
    }
  });
});

/*
 * The surfaces' folders and the address rule are one source: every page
 * folder beside a surface is either a surface or a page named here, and
 * every surface's address reads as that surface.
 */
describe("the screen surfaces' folders", () => {
  /** Folders whose pages are not a screen surface, beside the surfaces. */
  const NOT_SURFACES: Record<string, string[]> = {
    [DASHBOARD]: ["(page)"],
    [join(APP, "(screen)")]: [],
  };

  /** Whether `folder` or a folder below it holds a page. */
  function hasPage(folder: string): boolean {
    return subtree(folder).some((at) =>
      readdirSync(at).some((name) => /^page\.(tsx|ts|jsx|js)$/.test(name)),
    );
  }

  it.each(Object.entries(NOT_SURFACES))(
    "every page folder in %s is a surface or named as none",
    (parent, others) => {
      const surfaces = Object.values(SURFACES)
        .filter((folder) => dirname(folder) === parent)
        .map((folder) => basename(folder));
      const pageFolders = readdirSync(parent)
        .filter((name) => statSync(join(parent, name)).isDirectory())
        .filter((name) => hasPage(join(parent, name)))
        .sort();
      expect(pageFolders).toEqual([...surfaces, ...others].sort());
    },
  );

  it.each(Object.entries(SURFACES))(
    "%s's address reads as that surface",
    (surface, folder) => {
      expect(hasPage(folder)).toBe(true);
      const address = `/${relative(APP, folder)
        .split(sep)
        .filter((part) => !/^\(.*\)$/.test(part))
        .map((part) => part.replace(/^\[(.*)\]$/, "$1-1"))
        .join("/")}`;
      expect(screenSurface(address), address).toBe(surface);
    },
  );
});

/*
 * What each surface arrives under for (i) a thrown render error, (ii) a
 * not-found and (iii) a slow load: the same files as before this stage's
 * Task 19 for the error and the load; for a not-found the app's page,
 * which before was Next's bare default (TV mode and the Studio call
 * `notFound()` for an unknown dashboard; the kiosk never does).
 */
describe("the dashboard surfaces' boundaries", () => {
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
