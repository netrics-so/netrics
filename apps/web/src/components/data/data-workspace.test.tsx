// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadDataLists } from "@/lib/data-lists";
import { mountI18n } from "@/lib/i18n/test-render";
import { projectScope } from "@/lib/project-scope";
import { dataDe } from "@/messages/data/de";
import { dataEn } from "@/messages/data/en";
import { byRole, queryByRole, allByRole, hasText } from "@/test/roles";

import { DataWorkspace } from "./data-workspace";
import { DATA_PAGE } from "./use-list-return";

const getDataWorkspace = vi.hoisted(() =>
  vi.fn(async () => ({ sources: [], preparations: [], models: [] })),
);
const getDataSources = vi.hoisted(() => vi.fn(async () => []));
const previewData = vi.hoisted(() =>
  vi.fn(async () => ({
    fields: [{ id: "country", name: "Country", type: "string" }],
    rows: [{ country: "DE" }, { country: "AT" }],
    warnings: [],
  })),
);
vi.mock("@/lib/data-api", async (original) => ({
  ...(await original<typeof import("@/lib/data-api")>()),
  getDataWorkspace,
  getDataSources,
  previewData,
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
  // jsdom has no matchMedia (the preparation editor's SplitPane asks it).
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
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
      projects={[]}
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
    // The editor is open on it, as the page (no list tabs), and closes
    // onto the Models list.
    expect((byRole("textbox", en.modelName) as HTMLInputElement).value).toBe(
      "Revenue elsewhere",
    );
    expect(queryByRole("link", /^Models/)).toBeNull();
    expect(byRole("link", en.back).getAttribute("href")).toMatch(
      /section=models$/,
    );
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
    // The list and its tabs sit in the page's own marker (DATA_PAGE),
    // where the way back looks for rows and tabs.
    expect(
      document
        .querySelector(`[${DATA_PAGE}]`)
        ?.querySelector("[data-data-tabs] a[aria-current='page']"),
    ).toBeTruthy();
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
    ).toBe(`${PAGE}?table=manual%3Asales`);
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
    ).toBe(`${PAGE}?model=${MODEL}`);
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

const salesTable = {
  id: "manual:sales",
  name: "Sales EU",
  kind: "manual" as const,
  fields: [
    {
      id: "country",
      name: "Country",
      type: "string" as const,
      nullable: false,
    },
  ],
  generationId: null,
  rowCount: 2,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
};

describe("deep links and their list", () => {
  it("?model=<id> without a section shows the Models tab current", async () => {
    await mount(`?model=${MODEL}`, {
      initial: {
        sources: [],
        preparations: [],
        models: [modelRow(MODEL, "Revenue")],
      },
    });
    // The editor is the page: its name is the one h1; it closes onto
    // Models.
    expect(byRole("heading", "Revenue").tagName).toBe("H1");
    expect((byRole("textbox", en.modelName) as HTMLInputElement).value).toBe(
      "Revenue",
    );
    expect(byRole("link", en.back).getAttribute("href")).toMatch(
      /section=models$/,
    );
  });

  it("?preparation=<id> (a template update's link) opens the editor, which closes onto Preparations", async () => {
    const PREP = "00000000-0000-4000-8000-0000000000d9";
    await mount(`?preparation=${PREP}`, {
      initial: {
        sources: [],
        models: [],
        preparations: [
          {
            ...modelRow(PREP, "Cleaned"),
            graph: { version: 1 as const, nodes: [], outputs: [] },
          },
        ],
      },
    });
    // The editor is the page: its name is the one h1, without the tabs.
    expect(byRole("heading", "Cleaned").tagName).toBe("H1");
    expect(queryByRole("link", /^Preparations/)).toBeNull();
    expect(byRole("link", en.back).getAttribute("href")).toMatch(
      /section=preparations$/,
    );
  });

  it("two editors at once: the model wins, on its list", async () => {
    await mount(`?preparation=new&model=${MODEL}`, {
      initial: {
        sources: [],
        preparations: [],
        models: [modelRow(MODEL, "Revenue")],
      },
    });
    expect(byRole("textbox", en.modelName)).toBeTruthy();
    expect(queryByRole("textbox", en.preparationName)).toBeNull();
    expect(byRole("link", en.back).getAttribute("href")).toMatch(
      /section=models$/,
    );
  });

  it("?reference=<unknown> shows not found", async () => {
    await mount("?reference=manual%3Anothing");
    expect(
      document
        .querySelector('[data-slot="page-state"]')
        ?.getAttribute("data-kind"),
    ).toBe("not-found");
  });

  it("a failed read of the linked item keeps the page and offers Try again", async () => {
    await mount(`?model=${MODEL}`, {
      openRecord: { kind: "model", id: MODEL, failed: true },
    });
    const alert = byRole("alert");
    expect(alert.textContent).toContain(en.list.recordFailed);
    expect(byRole("button", en.retry, alert)).toBeTruthy();
    expect(allByRole("link", /^(Tables|Preparations|Models)/)).toHaveLength(3);
  });
});

describe("a table's preview (?table=)", () => {
  it("shows its rows read-only, with an explicit new preparation", async () => {
    await mount("?table=manual%3Asales", {
      initial: { sources: [salesTable], preparations: [], models: [] },
    });
    for (let i = 0; i < 20 && !hasText("AT"); i++)
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    expect(byRole("heading", "Sales EU").tagName).toBe("H2");
    expect(hasText("AT")).toBe(true);
    // No draft: no editor's name field.
    expect(queryByRole("textbox", en.preparationName)).toBeNull();
    expect(byRole("link", en.list.preview.prepare).getAttribute("href")).toBe(
      `${PAGE}?section=datasets&preparation=new&source=manual%3Asales`,
    );
    expect(
      byRole("link", en.list.preview.editReference).getAttribute("href"),
    ).toBe(`${PAGE}?reference=manual%3Asales`);
    expect(tab(/^Tables/).getAttribute("aria-current")).toBe("page");
  });

  it("an unknown table is not found", async () => {
    await mount("?table=nope");
    expect(
      document
        .querySelector('[data-slot="page-state"]')
        ?.getAttribute("data-kind"),
    ).toBe("not-found");
  });
});

describe("long lists", () => {
  const many = Array.from({ length: 500 }, (_, i) =>
    modelRow(
      `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      `Model ${String(i + 1).padStart(3, "0")}`,
    ),
  );
  const rows = () =>
    byRole("table", en.list.tabs.models).querySelectorAll("tbody tr").length;
  it.each([
    ["", "1–50 of 500", "Model 001"],
    ["&page=3", "101–150 of 500", "Model 101"],
    ["&page=99", "451–500 of 500", "Model 451"],
    ["&page=0", "1–50 of 500", "Model 001"],
    ["&page=abc", "1–50 of 500", "Model 001"],
  ])("500 models%s: pages of 50 (%s)", async (page, range, first) => {
    await mount(`?section=models${page}`, {
      initial: { sources: [], preparations: [], models: many },
    });
    expect(rows()).toBe(50);
    expect(byRole("navigation", en.list.pagesLabel).textContent).toContain(
      range,
    );
    expect(
      byRole("table", en.list.tabs.models).querySelector("tbody tr")
        ?.textContent,
    ).toContain(first);
  });

  it("one model: one row and no pages", async () => {
    await mount("?section=models", {
      initial: { sources: [], preparations: [], models: [many[0]!] },
    });
    expect(rows()).toBe(1);
    expect(queryByRole("navigation", en.list.pagesLabel)).toBeNull();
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
    ["preparations", "preparationsAction", "?preparation=new"],
    ["models", "modelsAction", "?model=new"],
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
