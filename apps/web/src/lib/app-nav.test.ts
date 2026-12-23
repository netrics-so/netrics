import { describe, expect, it } from "vitest";

import { connectionHealthSchema } from "@netrics/contracts";

import { shellDe } from "../messages/shell/de";
import { shellEn } from "../messages/shell/en";

import {
  ONLINE_WINDOW_MS,
  activeNav,
  failingSources,
  groupAreas,
  isScreenOnline,
  needsAttention,
  shellVariant,
  sourcesNeedingAttention,
  workspaceAreas,
  type AreaKey,
  type NavGroupKey,
  type NavKey,
} from "./app-nav";
import { isWallScreen, screenSurface } from "./screen-surface";

const W = "11111111-2222-3333-4444-555555555555";
const ALL = { viewDevices: true, createConnections: true };

describe("needsAttention", () => {
  // The one rule (#1191): the Data badge, the bell, the Connected list's
  // "Needs attention" tile and its rows all count by it.
  it.each([
    ["ok", false, false],
    ["pending", false, false],
    ["auth_failed", false, true],
    ["needs_reauthorization", false, true],
    ["outage", false, true],
    ["ok", true, true],
    ["pending", true, true],
    ["auth_failed", true, true],
    ["outage", true, true],
  ] as const)(
    "health %s, setup unfinished %s: %s",
    (health, setupPending, expected) => {
      expect(needsAttention({ setupPending, state: { health } })).toBe(
        expected,
      );
    },
  );

  it("every health has its answer", () => {
    expect(
      connectionHealthSchema.options.map((health) => [
        health,
        needsAttention({ state: { health } }),
      ]),
    ).toEqual([
      ["ok", false],
      ["auth_failed", true],
      ["needs_reauthorization", true],
      ["outage", true],
      ["pending", false],
    ]);
  });

  it("one failed sync needs attention, as does an outage (#1193)", () => {
    for (const failedSyncs of [1, 2, undefined])
      expect(needsAttention({ state: { health: "outage", failedSyncs } })).toBe(
        true,
      );
    expect(needsAttention({ state: { health: "sync_failed" } })).toBe(true);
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

describe("failingSources", () => {
  it("lists what sourcesNeedingAttention counts, with the reason", () => {
    const of = (id: string, health: string, setupPending = false) =>
      ({ id, name: `Source ${id}`, setupPending, state: { health } }) as never;
    const connections = [
      of("a", "ok"),
      of("b", "auth_failed"),
      of("c", "pending"),
      of("d", "needs_reauthorization"),
      of("e", "outage"),
      of("f", "pending", true),
      of("g", "auth_failed", true),
    ];
    // The bell says what the chip says: one failed sync (#1193).
    expect(
      failingSources([
        {
          id: "h",
          name: "Source h",
          state: { health: "outage", failedSyncs: 1 },
        },
      ]),
    ).toEqual([{ id: "h", name: "Source h", health: "sync_failed" }]);
    const failing = failingSources(connections);
    expect(failing).toEqual([
      { id: "b", name: "Source b", health: "auth_failed" },
      { id: "d", name: "Source d", health: "needs_reauthorization" },
      { id: "e", name: "Source e", health: "outage" },
      { id: "f", name: "Source f", health: "setup" },
      { id: "g", name: "Source g", health: "setup" },
    ]);
    expect(failing).toHaveLength(sourcesNeedingAttention(connections));
    expect(failingSources([of("a", "ok"), of("c", "pending")])).toEqual([]);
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

  it("gives items their routes, with Templates at its own index", () => {
    const items = workspaceAreas(W, FULL).flatMap((area) =>
      area.groups.flatMap((group) => group.items),
    );
    expect(items.map((item) => [item.key, item.href])).toEqual([
      ["overview", at()],
      ["dashboards", at("/dashboards")],
      ["templates", at("/templates")],
      ["goals", at("/goals")],
      ["themes", at("/settings/themes")],
      ["screens", at("/screens")],
      ["sources", at("/sources")],
      ["addSource", at("/connections/new")],
      ["customApis", at("/custom-apis")],
      ["data", at("/data")],
      ["syncHealth", at("/sync")],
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
    ["/dashboards/x", "build", "dashboards"],
    ["/dashboards/d1/studio", "build", "dashboards"],
    ["/templates", "build", "templates"],
    ["/templates/", "build", "templates"],
    ["/dashboards/stores", "build", "templates"],
    ["/dashboards/stores/updates/u1", "build", "templates"],
    ["/dashboards/developer/updates/u1", "build", "templates"],
    ["/dashboards/developer/products/x", "build", "templates"],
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
    ["/sync", "data", "syncHealth"],
    ["/sync/", "data", "syncHealth"],
    ["/team", "admin", "team"],
    ["/settings/projects", "admin", "projects"],
    ["/settings", "admin", "settings"],
    ["/settings/", "admin", "settings"],
  ])("%s marks %s / %s", (rest, area, item) => {
    expect(activeNav(at(rest), W)).toEqual({ area, item });
  });

  it("marks Sync health on its own page, and Connected on the sources page", () => {
    expect(activeNav(at("/sync"), W)).toEqual({
      area: "data",
      item: "syncHealth",
    });
    expect(activeNav(at("/sources"), W)?.item).toBe("sources");
    // Every item's href marks that item.
    for (const area of workspaceAreas(W, FULL)) {
      for (const group of area.groups) {
        for (const item of group.items) {
          expect(activeNav(item.href, W)?.item).toBe(item.key);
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

  it("agrees with the one rule for screen surfaces", () => {
    for (const path of [
      at(),
      at("/dashboards/d1"),
      at("/dashboards/d1/tv"),
      at("/dashboards/d1/tv/"),
      at("/dashboards/d1/studio"),
      at("/dashboards/d1/tvx"),
      at("/dashboards/tv"),
    ]) {
      const surface = screenSurface(path);
      expect(shellVariant(path), path).toBe(
        surface === "tv"
          ? "none"
          : surface === "studio"
            ? "forced-minimized"
            : "full",
      );
      // TV mode, the one wall screen under the shell, gets no chrome.
      expect(shellVariant(path) === "none", path).toBe(isWallScreen(path));
    }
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

  it("labels the menu in English exactly as the spec's table, in menu order", () => {
    const en = shellEn.shell;
    expect(
      areas.map((area) => ({
        area: en.areas[area.key],
        groups: area.groups.map((group) => ({
          group: group.key ? en.groups[group.key] : null,
          items: group.items.map((item) => en.items[item.key]),
        })),
      })),
    ).toEqual([
      {
        area: "Build",
        groups: [
          {
            group: null,
            items: ["Overview", "Dashboards", "Templates", "Goals", "Themes"],
          },
          { group: "Display", items: ["Screens"] },
        ],
      },
      {
        area: "Data",
        groups: [
          {
            group: "Sources",
            items: ["Connected", "Add source", "Custom APIs"],
          },
          { group: "Processing", items: ["Data & measures", "Sync health"] },
        ],
      },
      {
        area: "Admin",
        groups: [
          { group: "Workspace", items: ["Team", "Projects", "Settings"] },
        ],
      },
    ]);
  });

  it("has distinct German labels within each menu", () => {
    for (const area of areas) {
      const labels = area.groups.flatMap((group) =>
        group.items.map((item) => shellDe.shell.items[item.key]),
      );
      expect(new Set(labels).size).toBe(labels.length);
      for (const label of labels) expect(label.trim()).toBe(label);
    }
  });

  it("names Dashboards and Screens as the spec does", () => {
    expect(shellEn.shell.items.dashboards).toBe("Dashboards");
    expect(shellEn.shell.items.screens).toBe("Screens");
    expect(shellDe.shell.items.dashboards).toBe("Dashboards");
    expect(shellDe.shell.items.screens).toBe("Bildschirme");
  });
});
