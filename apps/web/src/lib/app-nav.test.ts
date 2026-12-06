import { describe, expect, it } from "vitest";

import { shellDe } from "../messages/shell/de";
import { shellEn } from "../messages/shell/en";

import {
  ONLINE_WINDOW_MS,
  activeNav,
  activeNavKey,
  groupAreas,
  isScreenOnline,
  legacyShellVariant,
  shellVariant,
  sourcesNeedingAttention,
  workspaceAreas,
  workspaceNav,
  type AreaKey,
  type NavGroupKey,
  type NavKey,
} from "./app-nav";

const W = "11111111-2222-3333-4444-555555555555";
const ALL = { viewDevices: true, createConnections: true };

describe("workspaceNav (#302)", () => {
  it("lists only the areas that exist, at their routes", () => {
    expect(workspaceNav(W, ALL).map((item) => [item.key, item.href])).toEqual([
      ["home", `/workspaces/${W}`],
      ["dashboards", `/workspaces/${W}/dashboards`],
      ["goals", `/workspaces/${W}/goals`],
      ["themes", `/workspaces/${W}/settings/themes`],
      ["sources", `/workspaces/${W}/sources`],
      ["addSource", `/workspaces/${W}/connections/new`],
      ["screens", `/workspaces/${W}/screens`],
      ["team", `/workspaces/${W}/team`],
      ["settings", `/workspaces/${W}/settings`],
    ]);
  });

  it("leaves out what the role cannot open", () => {
    const keys = workspaceNav(W, {
      viewDevices: false,
      createConnections: false,
    }).map((item) => item.key);
    expect(keys).not.toContain("screens");
    expect(keys).not.toContain("addSource");
    expect(keys).toContain("sources");
    expect(keys).not.toContain("data");
  });
  it("offers data authoring only to members who can edit it", () => {
    expect(workspaceNav(W, { ...ALL, editData: true })).toContainEqual({
      key: "data",
      href: `/workspaces/${W}/data`,
      section: "sources",
    });
    expect(activeNavKey(`/workspaces/${W}/data`, W)).toBe("data");
  });
});

describe("activeNavKey", () => {
  it.each([
    ["", "home"],
    ["/", "home"],
    ["/dashboards", "dashboards"],
    ["/dashboards/d1", "dashboards"],
    ["/dashboards/d1/studio", "dashboards"],
    ["/goals", "goals"],
    ["/settings/themes", "themes"],
    ["/settings/themes/t1", "themes"],
    ["/settings", "settings"],
    ["/sources", "sources"],
    ["/connections/c1", "sources"],
    ["/connections/new", "addSource"],
    ["/screens", "screens"],
    ["/team", "team"],
  ])("%s marks %s", (rest, key) => {
    expect(activeNavKey(`/workspaces/${W}${rest}`, W)).toBe(key);
  });

  it("marks nothing in another workspace or outside", () => {
    expect(activeNavKey(`/workspaces/other/dashboards`, W)).toBeNull();
    expect(activeNavKey(`/workspaces/${W}x`, W)).toBeNull();
    expect(activeNavKey("/settings/account", W)).toBeNull();
  });
});

describe("legacy shellVariant wrapper", () => {
  it("frames pages with the sidebar, the Studio with the rail, TV mode not at all", () => {
    expect(legacyShellVariant(`/workspaces/${W}`)).toBe("full");
    expect(legacyShellVariant(`/workspaces/${W}/dashboards/d1`)).toBe("full");
    expect(legacyShellVariant(`/workspaces/${W}/dashboards/d1/studio`)).toBe(
      "rail",
    );
    expect(legacyShellVariant(`/workspaces/${W}/dashboards/d1/tv`)).toBe(
      "none",
    );
    expect(legacyShellVariant(`/workspaces/${W}/dashboards/d1/tv/`)).toBe(
      "none",
    );
  });
});

describe("sourcesNeedingAttention", () => {
  it("counts failing and unfinished connections, not new ones", () => {
    const of = (health: string, setupPending = false) =>
      ({ setupPending, state: { health } }) as never;
    expect(sourcesNeedingAttention([])).toBe(0);
    expect(sourcesNeedingAttention([of("ok"), of("pending")])).toBe(0);
    expect(
      sourcesNeedingAttention([
        of("ok"),
        of("auth_failed"),
        of("needs_reauthorization"),
        of("outage"),
        of("pending", true),
      ]),
    ).toBe(4);
  });
});

describe("isScreenOnline", () => {
  const now = Date.parse("2026-10-04T12:00:00Z");
  const seen = (ms: number) => new Date(now - ms).toISOString();

  it("is online when seen within the window and not revoked", () => {
    expect(
      isScreenOnline({ lastSeenAt: seen(60_000), revokedAt: null }, now),
    ).toBe(true);
    expect(
      isScreenOnline(
        { lastSeenAt: seen(ONLINE_WINDOW_MS + 1), revokedAt: null },
        now,
      ),
    ).toBe(false);
    expect(isScreenOnline({ lastSeenAt: null, revokedAt: null }, now)).toBe(
      false,
    );
    expect(
      isScreenOnline({ lastSeenAt: seen(1), revokedAt: seen(0) }, now),
    ).toBe(false);
  });
});

const at = (rest = "") => `/workspaces/${W}${rest}`;
const FULL = { ...ALL, editData: true };

const shape = (areas: ReturnType<typeof workspaceAreas>) =>
  areas.map((area) => [
    area.key,
    area.groups.map((group) => [
      group.key,
      group.items.map((item) => item.key),
    ]),
  ]);

describe("workspaceAreas (web UI redesign)", () => {
  it("lists three areas with the groups and items of the spec table", () => {
    expect(shape(workspaceAreas(W, FULL))).toEqual([
      [
        "build",
        [
          [null, ["overview", "dashboards", "templates", "goals", "themes"]],
          ["display", ["screens"]],
        ],
      ],
      [
        "data",
        [
          ["sources", ["sources", "addSource", "customApis"]],
          ["processing", ["data", "syncHealth"]],
        ],
      ],
      ["admin", [["workspace", ["team", "projects", "settings"]]]],
    ]);
  });

  it("gives items their routes, with Templates at the stores page", () => {
    const items = workspaceAreas(W, FULL).flatMap((area) =>
      area.groups.flatMap((group) => group.items),
    );
    expect(items.map((item) => [item.key, item.href])).toEqual([
      ["overview", at()],
      ["dashboards", at("/dashboards")],
      ["templates", at("/dashboards/stores")],
      ["goals", at("/goals")],
      ["themes", at("/settings/themes")],
      ["screens", at("/screens")],
      ["sources", at("/sources")],
      ["addSource", at("/connections/new")],
      ["customApis", at("/custom-apis")],
      ["data", at("/data")],
      ["syncHealth", at("/sources#sync")],
      ["team", at("/team")],
      ["projects", at("/settings/projects")],
      ["settings", at("/settings")],
    ]);
    for (const item of items) {
      expect(item.icon).toBeTruthy();
    }
  });

  it("tags every item with its area and group", () => {
    for (const area of workspaceAreas(W, FULL)) {
      for (const group of area.groups) {
        for (const item of group.items) {
          expect(item.area).toBe(area.key);
          expect(item.group).toBe(group.key);
        }
      }
    }
  });

  it("leaves out the data item without editData", () => {
    const keys = workspaceAreas(W, ALL)
      .flatMap((area) => area.groups.flatMap((group) => group.items))
      .map((item) => item.key);
    expect(keys).not.toContain("data");
    expect(keys).toContain("syncHealth");
  });

  it("leaves out add source without createConnections", () => {
    const keys = workspaceAreas(W, { ...FULL, createConnections: false })
      .flatMap((area) => area.groups.flatMap((group) => group.items))
      .map((item) => item.key);
    expect(keys).not.toContain("addSource");
    expect(keys).toContain("customApis");
  });

  it("leaves out screens and the display group without viewDevices", () => {
    const areas = workspaceAreas(W, { ...FULL, viewDevices: false });
    const groups = areas.flatMap((area) => area.groups.map((g) => g.key));
    const keys = areas
      .flatMap((area) => area.groups.flatMap((group) => group.items))
      .map((item) => item.key);
    expect(keys).not.toContain("screens");
    expect(groups).not.toContain("display");
    expect(areas.map((area) => area.key)).toEqual(["build", "data", "admin"]);
  });

  it("points each area at its first item", () => {
    for (const permissions of [FULL, ALL, { ...ALL, viewDevices: false }]) {
      for (const area of workspaceAreas(W, permissions)) {
        expect(area.href).toBe(area.groups[0]?.items[0]?.href);
      }
    }
    expect(workspaceAreas(W, FULL).map((area) => area.href)).toEqual([
      at(),
      at("/sources"),
      at("/team"),
    ]);
  });

  it("omits an area, and a group, that has no items", () => {
    const items = workspaceAreas(W, FULL)
      .flatMap((area) => area.groups.flatMap((group) => group.items))
      .filter((item) => item.area !== "data");
    expect(groupAreas(items).map((area) => area.key)).toEqual([
      "build",
      "admin",
    ]);
    expect(groupAreas([])).toEqual([]);
  });
});

describe("activeNav (web UI redesign)", () => {
  it.each<[string, AreaKey, NavKey]>([
    ["", "build", "overview"],
    ["/", "build", "overview"],
    ["/dashboards", "build", "dashboards"],
    ["/dashboards/", "build", "dashboards"],
    ["/dashboards/d1", "build", "dashboards"],
    ["/dashboards/d1/studio", "build", "dashboards"],
    ["/dashboards/stores", "build", "templates"],
    ["/dashboards/stores/p1", "build", "templates"],
    ["/dashboards/developer", "build", "templates"],
    ["/dashboards/developer/products/p1", "build", "templates"],
    ["/goals", "build", "goals"],
    ["/settings/themes", "build", "themes"],
    ["/settings/themes/t1", "build", "themes"],
    ["/screens", "build", "screens"],
    ["/sources", "data", "sources"],
    ["/sources/", "data", "sources"],
    ["/connections/c1", "data", "sources"],
    ["/connections/new", "data", "addSource"],
    ["/connections/new/", "data", "addSource"],
    ["/custom-apis", "data", "customApis"],
    ["/custom-apis/new", "data", "customApis"],
    ["/custom-apis/d1", "data", "customApis"],
    ["/data", "data", "data"],
    ["/team", "admin", "team"],
    ["/settings/projects", "admin", "projects"],
    ["/settings", "admin", "settings"],
    ["/settings/", "admin", "settings"],
  ])("%s marks %s / %s", (rest, area, item) => {
    expect(activeNav(at(rest), W)).toEqual({ area, item });
  });

  it("never yields sync health: its href resolves to the sources page", () => {
    expect(activeNav(at("/sources"), W)?.item).toBe("sources");
    for (const area of workspaceAreas(W, FULL)) {
      for (const group of area.groups) {
        for (const item of group.items) {
          const path = item.href.split("#")[0] ?? "";
          expect(activeNav(path, W)?.item).not.toBe("syncHealth");
        }
      }
    }
  });

  it("marks nothing in another workspace, outside, or at an unknown page", () => {
    expect(activeNav("/workspaces/other/dashboards", W)).toBeNull();
    expect(activeNav(`/workspaces/${W}x`, W)).toBeNull();
    expect(activeNav("/settings/account", W)).toBeNull();
    expect(activeNav(at("/nowhere"), W)).toBeNull();
  });
});

describe("shellVariant (web UI redesign)", () => {
  it("forces the menu minimized in the Studio and hides it in TV mode", () => {
    expect(shellVariant(at())).toBe("full");
    expect(shellVariant(at("/dashboards/d1"))).toBe("full");
    expect(shellVariant(at("/dashboards/d1/studio"))).toBe("forced-minimized");
    expect(shellVariant(at("/dashboards/d1/studio/"))).toBe("forced-minimized");
    expect(shellVariant(at("/dashboards/d1/tv"))).toBe("none");
  });
});

describe("navigation labels", () => {
  const areas = workspaceAreas(W, FULL);
  const AREAS: AreaKey[] = areas.map((area) => area.key);
  const GROUPS = [
    ...new Set(
      areas.flatMap((area) =>
        area.groups.flatMap((group) => (group.key ? [group.key] : [])),
      ),
    ),
  ] satisfies NavGroupKey[];
  const ITEM_KEYS: NavKey[] = areas.flatMap((area) =>
    area.groups.flatMap((group) => group.items.map((item) => item.key)),
  );

  it.each([
    ["en", shellEn],
    ["de", shellDe],
  ] as const)("has a label for every area, group and item in %s", (_, c) => {
    for (const key of AREAS) {
      expect(c.shell.areas[key]).toBeTruthy();
    }
    for (const key of GROUPS) {
      expect(c.shell.groups[key]).toBeTruthy();
    }
    expect(AREAS).toHaveLength(3);
    expect(GROUPS).toHaveLength(4);
    expect(ITEM_KEYS).toHaveLength(14);
    for (const key of ITEM_KEYS) {
      expect(c.shell.items[key]).toBeTruthy();
    }
  });

  it("names Dashboards and Screens as the spec does, and keeps the old labels apart", () => {
    expect(shellEn.shell.items.dashboards).toBe("Dashboards");
    expect(shellEn.shell.items.screens).toBe("Screens");
    expect(shellDe.shell.items.dashboards).toBe("Dashboards");
    expect(shellDe.shell.items.screens).toBe("Bildschirme");
    expect(shellEn.shell.legacyItems.dashboards).toBe("All dashboards");
    expect(shellEn.shell.legacyItems.screens).toBe("All screens");
  });
});
