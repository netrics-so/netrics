// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadDataLists } from "@/lib/data-lists";
import { mountI18n } from "@/lib/i18n/test-render";
import { projectScope } from "@/lib/project-scope";
import { dataDe } from "@/messages/data/de";
import { dataEn } from "@/messages/data/en";
import { byRole, queryByRole, allByRole, hasText } from "@/test/roles";

import { DataWorkspace } from "./data-workspace";

const getDataWorkspace = vi.hoisted(() =>
  vi.fn(async () => ({ sources: [], preparations: [], models: [] })),
);
const getDataSources = vi.hoisted(() => vi.fn(async () => []));
vi.mock("@/lib/data-api", async (original) => ({
  ...(await original<typeof import("@/lib/data-api")>()),
  getDataWorkspace,
  getDataSources,
}));

const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => router,
  useParams: () => ({ workspaceId: "workspace" }),
}));

const en = dataEn.data;
const A = "00000000-0000-4000-8000-0000000000aa";
const MODEL = "00000000-0000-4000-8000-0000000000c1";
const PAGE = "/workspaces/workspace/data";

const definition = {
  version: 1 as const,
  datasets: [],
  relationships: [],
  dimensions: [],
  measures: [],
};
const modelRow = (id: string, name: string, extra = {}) => ({
  id,
  name,
  definition,
  projectId: null,
  version: 1,
  publishedVersion: 1,
  hasUnpublishedChanges: false,
  inputsDiffer: false,
  updatedAt: "2026-11-14T00:00:00.000Z",
  ...extra,
});

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  for (const fn of Object.values(router)) fn.mockClear();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  window.history.replaceState(null, "", "/");
});

async function mount(
  query: string,
  props: Partial<Parameters<typeof DataWorkspace>[0]> = {},
  locale: "en" | "de" = "en",
) {
  window.history.replaceState(null, "", `${PAGE}${query}`);
  ({ unmount } = await mountI18n(
    <DataWorkspace
      workspaceId="workspace"
      initial={{ sources: [], preparations: [], models: [] }}
      {...props}
    />,
    locale,
  ));
}

/** The tab links, by name, as "<name> <count>". */
const tab = (name: RegExp) =>
  byRole("link", name, byRole("navigation", en.list.tabsLabel));

describe("data lists follow the active project (#573)", () => {
  it("reloads the lists with the active project and the picker scope", async () => {
    await loadDataLists(
      "workspace",
      projectScope(A, [{ id: A, archivedAt: null }]),
    );
    expect(getDataWorkspace).toHaveBeenCalledWith("workspace", undefined, {
      project: A,
    });
    expect(getDataSources).toHaveBeenCalledWith("workspace", undefined, {
      project: A,
      unassigned: "include",
    });
  });

  it("reloads everything not archived under All projects", async () => {
    getDataWorkspace.mockClear();
    getDataSources.mockClear();
    await loadDataLists("workspace", projectScope(null, []));
    expect(getDataWorkspace).toHaveBeenCalledWith("workspace", undefined, {
      project: "all",
    });
    // Navigation and pickers are the same list then: loaded once.
    expect(getDataSources).not.toHaveBeenCalled();
  });

  it("opens a linked model from another project without listing it (#573)", async () => {
    const model = modelRow(MODEL, "Revenue elsewhere", {
      projectId: "00000000-0000-4000-8000-0000000000bb",
    });
    await mount(`?section=models&model=${MODEL}`, {
      openRecord: { kind: "model", record: model },
    });
    // The editor is open on it…
    expect((byRole("textbox", en.modelName) as HTMLInputElement).value).toBe(
      "Revenue elsewhere",
    );
    // …and the models tab is current, counting the navigation list only.
    const models = tab(/^Models/);
    expect(models.getAttribute("aria-current")).toBe("page");
    expect(models.textContent).toBe("Models0");
  });

  it("names the active project in the header", async () => {
    await mount("", {
      projects: [{ id: A, name: "Alpha", archivedAt: null }],
      activeProjectId: A,
    });
    expect(hasText("In Alpha")).toBe(true);
  });
});

describe("the URL's list and editor", () => {
  it("shows the section the URL names, the tables for anything else", async () => {
    await mount("?section=preparations");
    expect(tab(/^Preparations/).getAttribute("aria-current")).toBe("page");
    expect(byRole("table", en.list.tabs.preparations)).toBeTruthy();
    await unmount!();
    await mount("?section=widgets");
    expect(tab(/^Tables/).getAttribute("aria-current")).toBe("page");
  });

  it("links each row to its editor on this page", async () => {
    const dataset = {
      id: "manual:sales",
      name: "Sales EU",
      kind: "manual" as const,
      fields: [],
      generationId: null,
      rowCount: 12,
      schemaVersion: 1,
      aggregated: false,
      expiresAt: null,
      connectionId: null,
    };
    await mount("", {
      initial: {
        sources: [dataset],
        preparations: [],
        models: [modelRow(MODEL, "Revenue")],
      },
    });
    expect(
      byRole(
        "link",
        /^Sales EU/,
        byRole("table", en.list.tabs.datasets),
      ).getAttribute("href"),
    ).toBe(`${PAGE}?preparation=new&source=manual%3Asales`);
    await unmount!();
    await mount("?section=models", {
      initial: {
        sources: [],
        preparations: [],
        models: [modelRow(MODEL, "Revenue")],
      },
    });
    expect(
      byRole(
        "link",
        /^Revenue/,
        byRole("table", en.list.tabs.models),
      ).getAttribute("href"),
    ).toBe(`${PAGE}?section=models&model=${MODEL}`);
    // The tabs go to each list's own URL.
    expect(tab(/^Tables/).getAttribute("href")).toBe(PAGE);
  });

  it("opening ?model=<deleted id> shows not found and the lists stay reachable", async () => {
    await mount(`?section=models&model=${MODEL}`, {
      initial: { sources: [], preparations: [], models: [] },
    });
    // The page's own heading stays the h1; the state is a section of it.
    expect(byRole("heading", en.title).tagName).toBe("H1");
    const state = document.querySelector('[data-slot="page-state"]')!;
    expect(state.getAttribute("data-kind")).toBe("not-found");
    expect(state.querySelector("h2")).not.toBeNull();
    // Its way back is the models list; the tabs are all there.
    expect(
      [...state.querySelectorAll("a")].map((a) => a.getAttribute("href")),
    ).toContain(`${PAGE}?section=models`);
    expect(allByRole("link", /^(Tables|Preparations|Models)/)).toHaveLength(3);
    expect(queryByRole("textbox", en.modelName)).toBeNull();
  });

  it("a new preparation from a table opens with that table", async () => {
    await mount("?preparation=new&source=manual%3Asales");
    expect(byRole("textbox", en.preparationName)).toBeTruthy();
    expect(queryByRole("table", en.list.tabs.datasets)).toBeNull();
  });
});

describe("the tables list", () => {
  it("orders tables of the same name by their source, whatever the load order", async () => {
    const table = (id: string, connectionId: string) => ({
      id,
      name: "Signups",
      kind: "observations" as const,
      fields: [],
      generationId: null,
      rowCount: null,
      schemaVersion: 1,
      aggregated: true,
      expiresAt: null,
      connectionId,
    });
    const W = "00000000-0000-4000-8000-0000000000e1";
    const Q = "00000000-0000-4000-8000-0000000000e2";
    const longer = {
      ...table("c", W),
      name: "Signups this billing period",
    };
    for (const sources of [
      [longer, table("a", W), table("b", Q)],
      [table("b", Q), longer, table("a", W)],
    ]) {
      await mount("", {
        initial: { sources, preparations: [], models: [] },
        connectionNames: { [W]: "Website analytics", [Q]: "Quarterly revenue" },
      });
      const rows = [
        ...byRole("table", en.list.tabs.datasets).querySelectorAll("tbody tr"),
      ].map((row) => row.textContent);
      expect(rows[0]).toContain("Quarterly revenue");
      expect(rows[1]).toContain("Website analytics");
      // A longer name after the shorter one it starts with.
      expect(rows[2]).toContain("Signups this billing period");
      await unmount!();
      unmount = null;
    }
  });
});

describe("reference tables are workspace-wide (#644)", () => {
  const reference = {
    id: "00000000-0000-4000-8000-0000000000d1",
    name: "App mapping",
    kind: "manual" as const,
    fields: [],
    generationId: null,
    rowCount: 2,
    schemaVersion: 1,
    aggregated: false,
    expiresAt: null,
    connectionId: null,
  };
  const render = (activeProjectId: string | null, locale: "en" | "de" = "en") =>
    mount(
      "",
      {
        initial: { sources: [reference], preparations: [], models: [] },
        projects: [{ id: A, name: "Alpha", archivedAt: null }],
        activeProjectId,
      },
      locale,
    );
  const row = () => byRole("link", /^App mapping/).textContent;

  it("marks them as shared inside a project", async () => {
    await render(A);
    expect(row()).toContain("Reference table · in all projects");
    await unmount!();
    await render(A, "de");
    expect(row()).toContain("Referenztabelle · in allen Projekten");
    await unmount!();
    await render(null);
    expect(row()).not.toContain("in all projects");
  });
});

describe("store-template updates in data settings (11E)", () => {
  const REQUEST = "00000000-0000-4000-8000-0000000000f1";
  const install = {
    requestId: REQUEST,
    name: "App portfolio",
    templateVersion: 1,
    latestVersion: 2,
    newerVersion: true,
    updateAvailable: true,
    summary: {
      measures: { added: 1, changed: 2, removed: 0 },
      steps: { added: 0, changed: 3, removed: 0 },
      widgets: { added: 0, changed: 0, removed: 1 },
      conflicts: 0,
      removals: 0,
    },
    error: null,
    dashboardIds: [],
    modelIds: [MODEL],
    preparationIds: [],
    openUpdate: null,
    lastUpdate: null,
  };
  const models = [
    modelRow(MODEL, "App downloads"),
    modelRow("00000000-0000-4000-8000-0000000000c2", "Own model"),
  ];
  const render = (locale: "en" | "de" = "en") =>
    mount(
      "?section=models",
      {
        initial: {
          sources: [],
          preparations: [],
          models,
          storeUpdates: [install],
        },
      },
      locale,
    );

  it("shows the update summary in data settings", async () => {
    await render();
    const banner = byRole("region", "Template update for App portfolio");
    expect(banner.textContent).toContain(
      "2 measures changed, 1 added · 3 steps changed · 1 widget removed",
    );
    expect(
      byRole("link", "Review the update", banner).getAttribute("href"),
    ).toBe(`/workspaces/workspace/dashboards/stores/updates/${REQUEST}`);
    // The listed model the update changes is marked; the customer's own is not.
    expect(byRole("link", /^App downloads/).textContent).toContain(
      "Template update for App portfolio",
    );
    expect(byRole("link", /^Own model/).textContent).not.toContain(
      "Template update",
    );
  });

  it("shows it in German", async () => {
    await render("de");
    const banner = byRole("region", "Vorlagen-Update für App portfolio");
    expect(banner.textContent).toContain(
      "2 Kennzahlen geändert, 1 hinzugefügt · 3 Schritte geändert · 1 Widget entfernt",
    );
  });

  it("counts the drafts an applied update still waits on", async () => {
    await mount("", {
      initial: {
        sources: [],
        preparations: [],
        models: [models[0]!],
        storeUpdates: [
          {
            ...install,
            openUpdate: {
              id: "00000000-0000-4000-8000-0000000000e1",
              requestId: REQUEST,
              fromVersion: 1,
              toVersion: 2,
              createdAt: "2026-11-14T00:00:00.000Z",
              drafts: [
                {
                  key: "model:downloads",
                  kind: "model",
                  recordId: MODEL,
                  name: "App downloads",
                  version: 2,
                  published: false,
                  stale: false,
                },
              ],
              dashboards: [],
            },
          },
        ],
      },
    });
    const banner = byRole("region", "Template update for App portfolio");
    expect(banner.textContent).toContain(
      "1 draft from the template update waits to be published.",
    );
    expect(byRole("link", "Open the update", banner)).toBeTruthy();
  });

  it("says nothing without an update", async () => {
    await mount("?section=models", {
      initial: {
        sources: [],
        preparations: [],
        models,
        storeUpdates: [{ ...install, updateAvailable: false, summary: null }],
      },
    });
    expect(queryByRole("region", /Template update/)).toBeNull();
    expect(hasText("Template update")).toBe(false);
  });
});

describe("data workspace", () => {
  it.each(["en", "de"] as const)(
    "renders an actionable empty state in %s",
    async (locale) => {
      await mount("", {}, locale);
      const t = (locale === "en" ? dataEn : dataDe).data;
      expect(hasText(t.emptyDatasets)).toBe(true);
      expect(
        byRole("link", t.list.empty.datasetsAction).getAttribute("href"),
      ).toBe("/workspaces/workspace/connections/new");
      expect(
        byRole("link", t.list.empty.referenceAction).getAttribute("href"),
      ).toBe(`${PAGE}?reference=new`);
      expect(document.body.textContent).not.toContain("undefined");
    },
  );

  it.each([
    [
      "preparations",
      "preparationsAction",
      "?section=preparations&preparation=new",
    ],
    ["models", "modelsAction", "?section=models&model=new"],
  ] as const)(
    "a list of no %s shows its empty state with its action",
    async (section, action, href) => {
      await mount(`?section=${section}`);
      expect(byRole("link", en.list.empty[action]).getAttribute("href")).toBe(
        `${PAGE}${href}`,
      );
      // No search over nothing.
      expect(queryByRole("search", en.list.toolbarLabels[section])).toBeNull();
    },
  );
});

describe("list marks for unpublished changes (#697)", () => {
  const graph = { version: 1 as const, nodes: [], outputs: [] };
  const row = (
    id: string,
    name: string,
    version: number,
    publishedVersion: number | null,
    hasUnpublishedChanges: boolean,
  ) => ({
    id: "00000000-0000-4000-8000-00000000000" + id,
    name,
    projectId: null,
    version,
    publishedVersion,
    hasUnpublishedChanges,
    inputsDiffer: false,
    updatedAt: "2026-11-14T00:00:00.000Z",
  });
  /** The table row of `name`. */
  const cell = (name: string) =>
    byRole("link", new RegExp("^" + name)).closest("tr")!.textContent!;
  it.each(["preparations", "models"] as const)(
    "follows the server, not the version, in %s, en and de",
    async (section) => {
      const rows = [
        row("1", "Saved equal", 5, 3, false),
        row("2", "Saved changed", 5, 3, true),
        row("3", "Live", 3, 3, false),
        row("4", "Never", 1, null, false),
      ];
      const initial = {
        sources: [],
        preparations:
          section === "preparations" ? rows.map((r) => ({ ...r, graph })) : [],
        models:
          section === "models" ? rows.map((r) => ({ ...r, definition })) : [],
      };
      for (const [locale, changed, published, never] of [
        ["en", "Unpublished changes", "Published v3", "Not published"],
        ["de", "Unveröffentlichte Änderungen", "v3", "Nicht veröffentlicht"],
      ] as const) {
        await mount(`?section=${section}`, { initial }, locale);
        expect(cell("Saved equal")).toContain(published);
        expect(cell("Saved equal")).not.toContain(changed);
        // Changed: the state, and the live version under the name.
        expect(cell("Saved changed")).toContain(changed);
        expect(cell("Saved changed")).toContain(published);
        expect(cell("Live")).not.toContain(changed);
        expect(cell("Never")).toContain(never);
        await unmount!();
        unmount = null;
      }
    },
  );
});
