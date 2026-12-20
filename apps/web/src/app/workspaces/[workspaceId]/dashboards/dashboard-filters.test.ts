import { describe, expect, it } from "vitest";

import {
  dashboardCounts,
  dashboardItems,
  dashboardQueryParams,
  filterDashboards,
  parseDashboardQuery,
  type DashboardItem,
} from "./dashboard-filters";
import type { StoreInstall } from "@/lib/store-updates";

const NOW = Date.parse("2026-12-14T12:00:00.000Z");
const MINUTE = 60_000;

function item(
  name: string,
  overrides: Partial<DashboardItem> & { minutesAgo?: number } = {},
): DashboardItem {
  const { minutesAgo = 10, ...rest } = overrides;
  return {
    id: `id-${name}`,
    name,
    projectId: null,
    version: 1,
    tileCount: 1,
    slideCount: 1,
    widgetCount: 1,
    updatedAt: new Date(NOW - minutesAgo * MINUTE).toISOString(),
    archivedAt: null,
    theme: { builtin: "netrics_dark", id: null, name: "netrics Dark" },
    accent: "#e5572f",
    primaryFormat: "16x9",
    screenCount: 0,
    preview: {
      background: "#000",
      surface: "#111",
      border: "#222",
      widgets: [],
    },
    update: null,
    updateAction: null,
    updateHref: null,
    archivedAs: null,
    ...rest,
  };
}

const ITEMS = [
  item("Lobby", { screenCount: 2, minutesAgo: 5 }),
  item("Sales", { minutesAgo: 120 }),
  item("Brand", { screenCount: 1, minutesAgo: 3 * 24 * 60 }),
  item("App portfolio", { update: "available", updateHref: "/u/1" }),
  item("Games (archived 2026-12-14)", {
    archivedAt: "2026-12-14T10:00:00.000Z",
    archivedAs: "original",
    updateHref: "/u/2",
  }),
];

const names = (items: DashboardItem[]) => items.map((entry) => entry.name);

describe("parseDashboardQuery (Review Focus 4)", () => {
  it("reads nothing as All, Last changed, no search", () => {
    expect(parseDashboardQuery({})).toEqual({
      show: "all",
      sort: "changed",
      q: "",
    });
  });

  it("reads unknown values as the defaults", () => {
    expect(parseDashboardQuery({ show: "nope" }).show).toBe("all");
    expect(parseDashboardQuery({ sort: "nope" }).sort).toBe("changed");
    expect(parseDashboardQuery({ show: "", sort: "" })).toEqual({
      show: "all",
      sort: "changed",
      q: "",
    });
  });

  it("reads a repeated parameter as the default, never as one of its values", () => {
    expect(
      parseDashboardQuery({
        show: ["onscreens", "archived"],
        sort: ["name", "screens"],
        q: ["a", "b"],
      }),
    ).toEqual({ show: "all", sort: "changed", q: "" });
  });

  it("reads every known value", () => {
    for (const show of [
      "all",
      "onscreens",
      "notshown",
      "update",
      "archived",
    ] as const)
      expect(parseDashboardQuery({ show }).show).toBe(show);
    for (const sort of ["changed", "name", "screens"] as const)
      expect(parseDashboardQuery({ sort }).sort).toBe(sort);
    expect(parseDashboardQuery({ q: "lobby" }).q).toBe("lobby");
  });

  it("keeps at most 200 characters of a search", () => {
    expect(parseDashboardQuery({ q: "x".repeat(500) }).q).toHaveLength(200);
  });

  it("leaves the defaults out of the URL", () => {
    expect(
      dashboardQueryParams({ show: "all", sort: "changed", q: "" }),
    ).toEqual({ show: null, sort: null, q: null });
    expect(
      dashboardQueryParams({ show: "onscreens", sort: "name", q: "lob" }),
    ).toEqual({ show: "onscreens", sort: "name", q: "lob" });
  });
});

describe("filterDashboards", () => {
  it("splits On screens and Not shown by screenCount", () => {
    expect(
      names(filterDashboards(ITEMS, "onscreens", "", "name", "en")),
    ).toEqual(["Brand", "Lobby"]);
    expect(
      names(filterDashboards(ITEMS, "notshown", "", "name", "en")),
    ).toEqual(["App portfolio", "Sales"]);
  });

  it("shows every archived dashboard only under Archived; every other filter hides them", () => {
    const items = [
      ...ITEMS,
      item("Games", {
        archivedAt: "2026-12-14T10:00:00.000Z",
        archivedAs: "copy",
      }),
      item("Old original", {
        archivedAt: "2026-11-01T10:00:00.000Z",
        archivedAs: "other",
      }),
    ];
    const archived = ["Games", "Games (archived 2026-12-14)", "Old original"];
    expect(
      names(filterDashboards(items, "archived", "", "name", "en")),
    ).toEqual(archived);
    for (const show of ["all", "onscreens", "notshown", "update"] as const)
      for (const name of archived)
        expect(
          names(filterDashboards(items, show, "", "name", "en")),
        ).not.toContain(name);
  });

  it("shows the dashboards with an update under Update available", () => {
    expect(names(filterDashboards(ITEMS, "update", "", "name", "en"))).toEqual([
      "App portfolio",
    ]);
  });

  it("searches the name, folding case and accents", () => {
    const items = [item("Café wall"), item("Lobby"), item("STRASSE")];
    expect(names(filterDashboards(items, "all", "cafe", "name", "en"))).toEqual(
      ["Café wall"],
    );
    expect(
      names(filterDashboards(items, "all", "straße", "name", "en")),
    ).toEqual(["STRASSE"]);
    expect(filterDashboards(items, "all", "zzz", "name", "en")).toEqual([]);
  });

  it("sorts by the last change, newest first", () => {
    expect(names(filterDashboards(ITEMS, "all", "", "changed", "en"))).toEqual([
      "Lobby",
      "App portfolio",
      "Sales",
      "Brand",
    ]);
  });

  it("sorts by name with numbers in order", () => {
    const items = [item("Board 10"), item("Board 9"), item("board 1")];
    expect(names(filterDashboards(items, "all", "", "name", "en"))).toEqual([
      "board 1",
      "Board 9",
      "Board 10",
    ]);
  });

  it("sorts umlauts where German readers look for them", () => {
    const items = [item("Zahlen"), item("Übersicht"), item("Umsatz")];
    expect(names(filterDashboards(items, "all", "", "name", "de"))).toEqual([
      "Übersicht",
      "Umsatz",
      "Zahlen",
    ]);
  });

  it("sorts by screens, most first, then by name", () => {
    const items = [
      item("Sales"),
      item("Lobby", { screenCount: 2 }),
      item("Brand", { screenCount: 1 }),
      item("Atlas"),
    ];
    expect(names(filterDashboards(items, "all", "", "screens", "en"))).toEqual([
      "Lobby",
      "Brand",
      "Atlas",
      "Sales",
    ]);
  });

  it("200 items filter and sort in one pass", () => {
    const many = Array.from({ length: 200 }, (_, index) =>
      item(`Board ${index + 1}`, {
        screenCount: index % 3,
        minutesAgo: (index * 7) % 200,
      }),
    );
    const started = performance.now();
    const shown = filterDashboards(many, "onscreens", "board 1", "name", "en");
    const took = performance.now() - started;
    // "Board 1", "Board 10"–"Board 19", "Board 100"–"Board 199": those on a
    // screen (index % 3 !== 0), in number order.
    const expected = many
      .filter(
        (entry) => entry.screenCount > 0 && entry.name.startsWith("Board 1"),
      )
      .map((entry) => entry.name)
      .sort((a, b) => Number(a.slice(6)) - Number(b.slice(6)));
    expect(names(shown)).toEqual(expected);
    expect(took).toBeLessThan(100);
    // The input is left as it was.
    expect(many[0]!.name).toBe("Board 1");
    expect(many[1]!.name).toBe("Board 2");
  });
});

describe("dashboardCounts", () => {
  it("counts each tile over the whole list", () => {
    expect(dashboardCounts(ITEMS)).toEqual({
      all: 4,
      onscreens: 2,
      notshown: 2,
      update: 1,
      archived: 1,
    });
    expect(dashboardCounts([])).toEqual({
      all: 0,
      onscreens: 0,
      notshown: 0,
      update: 0,
      archived: 0,
    });
  });
});

describe("dashboardItems", () => {
  const WS = "ws-1";
  const install = (overrides: Partial<StoreInstall>): StoreInstall =>
    ({
      requestId: "req-1",
      updateAvailable: false,
      error: null,
      dashboardIds: [],
      openUpdate: null,
      lastUpdate: null,
      ...overrides,
    }) as StoreInstall;

  it("marks a dashboard whose template has an update, with the review's URL", () => {
    const [entry] = dashboardItems(
      [item("App portfolio", { id: "d1" })],
      [install({ updateAvailable: true, dashboardIds: ["d1"] })],
      WS,
    );
    expect(entry).toMatchObject({
      update: "available",
      updateAction: "review",
      updateHref: "/workspaces/ws-1/dashboards/stores/updates/req-1",
    });
  });

  it("calls an update under way progress, not available (one rule with the Templates index)", () => {
    const [entry] = dashboardItems(
      [item("App portfolio", { id: "d1" })],
      [
        install({
          updateAvailable: true,
          dashboardIds: ["d1"],
          openUpdate: {
            dashboards: [],
            drafts: [],
          } as unknown as StoreInstall["openUpdate"],
        }),
      ],
      WS,
    );
    expect(entry).toMatchObject({
      update: "progress",
      updateAction: "continue",
      updateHref: "/workspaces/ws-1/dashboards/stores/updates/req-1",
    });
    // Under the Update available tile, as before.
    expect(
      filterDashboards([entry!], "update", "", "changed", "en"),
    ).toHaveLength(1);
  });

  const archivedAt = "2026-12-14T10:00:00.000Z";
  const entry = (
    originalId: string,
    copyId: string,
    swappedAt: string | null,
    swappedBackAt: string | null,
  ) =>
    ({
      dashboards: [{ originalId, copyId, swappedAt, swappedBackAt }],
    }) as unknown as StoreInstall["openUpdate"];

  it("marks an update's copy and leads an archived original to its update", () => {
    const items = dashboardItems(
      [
        item("Copy", { id: "copy" }),
        item("Original", { id: "orig", archivedAt }),
      ],
      [
        install({
          openUpdate: entry("orig", "copy", null, null),
          template: "developer",
        }),
      ],
      WS,
    );
    const href = "/workspaces/ws-1/dashboards/developer/updates/req-1";
    expect(
      items.map((entry) => [
        entry.name,
        entry.update,
        entry.updateHref,
        entry.archivedAs,
      ]),
    ).toEqual([
      ["Copy", "copy", href, null],
      ["Original", null, href, "original"],
    ]);
  });

  it("an update's copy calls for Continue while the update is open, and for nothing once it is closed (lastUpdate)", () => {
    const [open] = dashboardItems(
      [item("Copy", { id: "copy" })],
      [install({ openUpdate: entry("orig", "copy", null, null) })],
      WS,
    );
    expect(open).toMatchObject({ update: "copy", updateAction: "continue" });
    const [closed] = dashboardItems(
      [item("Copy", { id: "copy" })],
      [install({ lastUpdate: entry("orig", "copy", null, null) })],
      WS,
    );
    expect(closed).toMatchObject({ update: "copy", updateAction: null });
  });

  it("keeps the archived copy after switching back, with the way to its update", () => {
    const [copy] = dashboardItems(
      [item("Games", { id: "copy", archivedAt })],
      [
        install({
          lastUpdate: entry("orig", "copy", archivedAt, archivedAt),
        }),
      ],
      WS,
    );
    expect(copy).toMatchObject({
      name: "Games",
      archivedAs: "copy",
      update: null,
      updateHref: "/workspaces/ws-1/dashboards/stores/updates/req-1",
    });
  });

  it("keeps an original of an older update that the install no longer names", () => {
    const [old] = dashboardItems(
      [item("Games (archived 2026-11-01)", { id: "older", archivedAt })],
      [install({ lastUpdate: entry("orig", "copy", archivedAt, null) })],
      WS,
    );
    expect(old).toMatchObject({
      archivedAs: "other",
      update: null,
      updateHref: null,
    });
  });

  it("keeps every archived dashboard when the install list could not be read", () => {
    const items = dashboardItems(
      [
        item("Lobby"),
        item("Original", { id: "orig", archivedAt }),
        item("Copy", { id: "copy", archivedAt }),
      ],
      [],
      WS,
    );
    expect(items.map((entry) => [entry.name, entry.archivedAs])).toEqual([
      ["Lobby", null],
      ["Original", "other"],
      ["Copy", "other"],
    ]);
  });

  it("marks nothing without installs", () => {
    expect(dashboardItems([item("Lobby")], [], WS)).toEqual([item("Lobby")]);
  });
});
