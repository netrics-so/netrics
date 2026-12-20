// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DataImpact } from "@netrics/contracts";
import type { SemanticModelDefinition } from "@netrics/domain";
import type { DataSource, ModelDraft } from "@/lib/data-api";
import { mountI18n } from "@/lib/i18n/test-render";
import { click, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  accessibleName,
  allByRole,
  byRole,
  queryByRole,
} from "@/test/roles";
import {
  modelTabProblems,
  relationshipProblems,
  unsendableRelationship,
} from "./model-checks";
import { ModelEditor } from "./model-editor";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

const source = (
  id: string,
  name: string,
  fields: DataSource["fields"],
): DataSource => ({
  id,
  name,
  kind: "source",
  fields,
  generationId: null,
  rowCount: null,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
});
const sales = source("sales", "Sales", [
  { id: "app", name: "App", type: "string", nullable: false },
  { id: "amount", name: "Amount", type: "decimal", nullable: true },
]);
const apps = source("apps", "Apps", [
  { id: "id", name: "ID", type: "string", nullable: false },
  { id: "label", name: "Label", type: "string", nullable: true },
]);

/** Two tables, a relationship, a dimension and two measures. */
const twoTables: SemanticModelDefinition = {
  version: 1,
  datasets: ["sales", "apps"],
  relationships: [
    {
      id: "r1",
      from: { datasetId: "sales", fieldId: "app" },
      to: { datasetId: "apps", fieldId: "id" },
      cardinality: "many_to_one",
    },
  ],
  dimensions: [{ id: "app", name: "App", datasetId: "apps", fieldId: "id" }],
  measures: [
    {
      id: "revenue",
      name: "Revenue",
      kind: "aggregate",
      datasetId: "sales",
      aggregate: {
        id: "revenue",
        name: "Revenue",
        op: "sum",
        fieldId: "amount",
      },
    },
    {
      id: "orders",
      name: "Orders",
      kind: "aggregate",
      datasetId: "sales",
      aggregate: { id: "orders", name: "Orders", op: "count" },
    },
  ],
};
const MODEL = "00000000-0000-4000-8000-000000000001";
const draft = (overrides: Partial<ModelDraft> = {}): ModelDraft => ({
  id: MODEL,
  name: "Sales model",
  definition: twoTables,
  projectId: null,
  version: 2,
  publishedVersion: 1,
  hasUnpublishedChanges: true,
  inputsDiffer: false,
  updatedAt: "2026-11-01T00:00:00.000Z",
  ...overrides,
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const previewResult = {
  releaseId: null,
  rows: [],
  warnings: [],
  operations: 1,
  provenance: [],
  appliedFilter: null,
  groupBy: [],
  stale: false,
};
const impact = (dashboards: string[]): DataImpact => ({
  target: { kind: "model", id: MODEL },
  preparations: [],
  models: [],
  measures: [],
  dashboards: dashboards.map((name, index) => ({
    id: `00000000-0000-4000-8000-00000000002${index}`,
    name,
    widgets: [],
    viaFilter: false,
  })),
  screens: [],
  hidden: { preparations: 0, models: 0, dashboards: 0, screens: 0 },
  changedMeasureIds: null,
});

type Call = { method: string; url: string; body: unknown };
/**
 * The API as the editor sees it: previews answer, a save returns the
 * draft one version on, a publish publishes it; `publish` and `impact`
 * replace those answers.
 */
function stubApi(
  options: {
    impact?: DataImpact;
    publish?: () => Response;
    save?: (body: { name: string }) => Response;
    /** The model as the server has it now (GET /models/:id). */
    current?: () => Response;
  } = {},
) {
  const calls: Call[] = [];
  let version = 2;
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url: String(url), body });
    const path = String(url);
    if (path.endsWith("/models/preview")) return json(200, previewResult);
    if (path.includes("/impact"))
      return json(200, options.impact ?? impact([]));
    if (path.endsWith("/publish"))
      return (
        options.publish?.() ??
        json(200, { model: draft({ version, publishedVersion: version }) })
      );
    if (path.includes("/inputs")) return json(200, { sources: [sales, apps] });
    if (method === "GET" && options.current && /\/models\/[^/]+$/.test(path))
      return options.current();
    if (method === "PUT" || method === "POST") {
      if (options.save) return options.save(body as { name: string });
      version++;
      return json(200, {
        model: draft({ version, name: (body as { name: string }).name }),
      });
    }
    return json(404, { error: "not_found" });
  });
  vi.stubGlobal("fetch", fetch);
  return calls;
}
const writes = (calls: Call[], suffix = "") =>
  calls.filter(
    (c) =>
      c.method !== "GET" &&
      !c.url.endsWith("/preview") &&
      c.url.endsWith(suffix),
  );

beforeEach(() => {
  // jsdom has no matchMedia: the panes are side by side.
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
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function open(
  initial: ModelDraft | null,
  locale: "en" | "de" = "en",
  sources: DataSource[] = [sales, apps],
) {
  mounted = await mountI18n(
    <ModelEditor
      workspaceId="workspace"
      backHref="/workspaces/workspace/data?section=models"
      sources={sources}
      initial={initial}
      onSaved={() => {}}
      onClose={() => {}}
      onDirty={() => {}}
    />,
    locale,
  );
  await settle(20);
}

/** The header's copy of a button (PageHeader renders some twice). */
const headerButton = (name: RegExp) =>
  [
    ...document
      .querySelector('[data-slot="page-header"]')!
      .querySelectorAll("button"),
  ].find((button) => name.test(button.textContent ?? ""))!;
const unavailable = (button: HTMLElement) =>
  button.hasAttribute("disabled") ||
  button.getAttribute("aria-disabled") === "true";
const tab = (name: RegExp) => byRole("tab", name);
const previewPane = () => byRole("group", "Preview");
async function previewNow() {
  await click(byRole("button", "Preview", previewPane()));
  await settle(30);
}

describe("ModelEditor on the editor frame", () => {
  it.each([
    [
      "en",
      "Tables",
      "Relationships",
      "Measures",
      "Dimensions",
      "Parts of the model",
    ],
    [
      "de",
      "Tabellen",
      "Beziehungen",
      "Kennzahlen",
      "Dimensionen",
      "Teile des Modells",
    ],
  ] as const)(
    "shows the parts in four tabs with their counts, at Measures (%s)",
    async (locale, tables, relationships, measures, dimensions, list) => {
      stubApi();
      await open(draft(), locale);
      expect(
        allByRole("tab", undefined, byRole("tablist", list)).map(
          accessibleName,
        ),
      ).toEqual([
        `${tables}2`,
        `${relationships}1`,
        `${measures}2`,
        `${dimensions}1`,
      ]);
      // A model with measures opens at them, the part edited most.
      expect(
        tab(new RegExp("^" + measures)).getAttribute("aria-selected"),
      ).toBe("true");
      expect(byRole("heading", "Sales model").tagName).toBe("H1");
    },
  );

  it("starts a new model at Tables, with the preview's reason before a table", async () => {
    stubApi();
    await open(null);
    expect(tab(/^Tables/).getAttribute("aria-selected")).toBe("true");
    expect(byRole("heading", "Untitled model").tagName).toBe("H1");
    expect(previewPane().textContent).toContain(
      "The preview appears once a table is chosen.",
    );
    expect(previewPane().querySelector("table")).toBeNull();
  });

  it("says what makes rows appear before the first preview, en and de", async () => {
    stubApi();
    await open(draft());
    expect(previewPane().textContent).toContain(
      "Choose what to preview, then Preview.",
    );
    await mounted?.unmount();
    await open(draft(), "de");
    expect(byRole("group", "Vorschau").textContent).toContain(
      "Wähle, was die Vorschau zeigen soll, dann Vorschau.",
    );
  });

  it("lists each table with its source line and refuses to remove one in use, with the reason", async () => {
    stubApi();
    await open(draft());
    await click(tab(/^Tables/));
    const rows = allByRole("listitem", undefined, byRole("list", "Tables"));
    expect(rows.map((row) => row.querySelector("h3")?.textContent)).toEqual([
      "Sales",
      "Apps",
    ]);
    // The source line (no connection: the kind).
    expect(rows[0]!.textContent).toContain("Source records");
    await click(byRole("button", "Actions for Sales"));
    const remove = byRole("menuitem", "Remove table");
    expect(unavailable(remove)).toBe(true);
    expect(accessibleDescription(remove)).toContain(
      "In use by its relationships, dimensions or measures",
    );
  });

  it("reads each relationship as a sentence and edits it in a form under its row", async () => {
    stubApi();
    await open(draft());
    await click(tab(/^Relationships/));
    const row = byRole("listitem", undefined, byRole("list", "Relationships"));
    expect(row.querySelector("h3")?.textContent).toBe("Sales.App → Apps.ID");
    expect(row.textContent).toContain("One match per source row");
    expect(queryByRole("group", "Sales.App → Apps.ID")).toBeNull();
    const edit = byRole("button", "Edit Sales.App → Apps.ID");
    expect(edit.getAttribute("aria-expanded")).toBe("false");
    await click(edit);
    const form = byRole("group", "Sales.App → Apps.ID");
    expect(byRole("combobox", "Column in this data", form).textContent).toBe(
      "App",
    );
    expect(byRole("combobox", "Expected matches", form).textContent).toBe(
      "One match per source row",
    );
  });

  it("marks the tab that holds an error and names it in Publish's reason", async () => {
    stubApi();
    await open(
      draft({
        definition: {
          ...twoTables,
          measures: [
            {
              id: "apps",
              name: "Apps",
              kind: "aggregate",
              datasetId: "sales",
              // A sum of a text column (#631).
              aggregate: {
                id: "apps",
                name: "Apps",
                op: "sum",
                fieldId: "app",
              },
            },
          ],
        },
      }),
    );
    expect(accessibleName(tab(/^Measures/))).toBe("Measures1needs attention");
    expect(accessibleName(tab(/^Tables/))).toBe("Tables2");
    await click(tab(/^Tables/));
    // Another tab shown: the mark stays, and Publish says where to look.
    expect(accessibleName(tab(/^Measures/))).toContain("needs attention");
    const publish = headerButton(/^Publish/);
    expect(unavailable(publish)).toBe(true);
    expect(accessibleDescription(publish)).toBe(
      "Fix what is marked on the Measures tab first.",
    );
  });

  it("asks on every publish, as a preparation does: nothing reads it yet, says so (#632)", async () => {
    const calls = stubApi({ impact: impact([]) });
    await open(draft());
    await previewNow();
    await click(headerButton(/^Publish/));
    await settle(30);
    const dialog = byRole("dialog", "Publish Sales model?");
    expect(dialog.textContent).toContain("Nothing uses this yet.");
    expect(writes(calls, "/publish")).toHaveLength(0);
    await click(byRole("button", "Publish", dialog));
    await settle(30);
    expect(queryByRole("dialog")).toBeNull();
    expect(writes(calls, "/publish")).toHaveLength(1);
  });

  it("Publish with breaking impact asks in a modal that lists the dashboards; Cancel publishes nothing", async () => {
    const calls = stubApi({ impact: impact(["Sales overview", "Weekly"]) });
    await open(draft());
    await previewNow();
    await click(headerButton(/^Publish/));
    await settle(30);
    const dialog = byRole("dialog", "Publish Sales model?");
    const items = allByRole("listitem", undefined, dialog).map(
      (item) => item.textContent,
    );
    expect(items).toEqual(["Sales overview", "Weekly"]);
    await click(byRole("button", "Cancel", dialog));
    await settle(30);
    expect(queryByRole("dialog")).toBeNull();
    expect(writes(calls, "/publish")).toHaveLength(0);
  });

  it("a failed publish keeps the draft and shows one banner", async () => {
    stubApi({
      impact: impact([]),
      publish: () => json(409, { error: "version_conflict" }),
    });
    await open(draft());
    await previewNow();
    await click(headerButton(/^Publish/));
    await settle(30);
    await click(byRole("button", "Publish", byRole("dialog")));
    await settle(30);
    const alerts = allByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.closest('[data-slot="banner"]')).not.toBeNull();
    // The draft stays as it was: its tab, tables and name.
    expect(tab(/^Measures/).getAttribute("aria-selected")).toBe("true");
    await click(tab(/^Tables/));
    expect(
      allByRole("listitem", undefined, byRole("list", "Tables")),
    ).toHaveLength(2);
    expect((byRole("textbox", "Model name") as HTMLInputElement).value).toBe(
      "Sales model",
    );
  });

  it("after a failed publish, Publish retries it; Save says there is nothing to save (#1213)", async () => {
    let failures = 1;
    const calls = stubApi({
      impact: impact([]),
      publish: () =>
        failures-- > 0
          ? json(503, { error: "unavailable" })
          : json(200, { model: draft({ version: 2, publishedVersion: 2 }) }),
    });
    await open(draft());
    await previewNow();
    await click(headerButton(/^Publish/));
    await settle(30);
    await click(byRole("button", "Publish", byRole("dialog")));
    await settle(30);
    expect(allByRole("alert")).toHaveLength(1);
    const publish = headerButton(/^Publish/);
    expect(unavailable(publish)).toBe(false);
    const save = headerButton(/^Save draft$/);
    expect(unavailable(save)).toBe(true);
    expect(accessibleDescription(save)).toBe("No unsaved changes.");
    await click(publish);
    await settle(30);
    await click(byRole("button", "Publish", byRole("dialog")));
    await settle(30);
    expect(writes(calls, "/publish")).toHaveLength(2);
    expect(queryByRole("alert")).toBeNull();
  });

  it("a save that meets someone else's keeps the draft and offers the choice; Save mine anyway names their version (#1207)", async () => {
    let refused = 1;
    const calls = stubApi({
      save: (body) =>
        refused-- > 0
          ? json(409, { error: "version_conflict" })
          : json(200, { model: draft({ version: 10, name: body.name }) }),
      current: () =>
        json(200, { model: draft({ version: 9, name: "Theirs" }) }),
    });
    await open(draft());
    await typeInto(byRole("textbox", "Model name"), "Mine");
    await click(headerButton(/^Save draft$/));
    await settle(30);
    expect(allByRole("alert")).toHaveLength(1);
    const banner = byRole("alert", /Someone else saved this meanwhile/);
    expect((byRole("textbox", "Model name") as HTMLInputElement).value).toBe(
      "Mine",
    );
    await click(byRole("button", "Save mine anyway", banner));
    await settle(30);
    const puts = writes(calls).filter((c) => c.method === "PUT");
    expect(puts).toHaveLength(2);
    expect(puts[1]!.body).toMatchObject({ name: "Mine", version: 9 });
    expect(queryByRole("alert", /Someone else saved/)).toBeNull();
  });

  it("sends one save for two clicks before the busy state renders", async () => {
    const calls = stubApi();
    await open(draft());
    await typeInto(byRole("textbox", "Model name"), "Sales model 2");
    const save = headerButton(/^Save draft$/);
    await act(async () => {
      save.click();
      save.click();
    });
    await settle(30);
    expect(writes(calls).filter((c) => c.method === "PUT")).toHaveLength(1);
  });

  it("titles a spaces-only name with the default name", async () => {
    stubApi();
    await open(draft());
    await typeInto(byRole("textbox", "Model name"), "   ");
    expect(byRole("heading", "Untitled model").tagName).toBe("H1");
    const save = headerButton(/^Save draft$/);
    expect(accessibleDescription(save)).toBe("Enter a name first.");
  });

  it("adopting the latest inputs saves the name without spaces around it", async () => {
    const calls = stubApi();
    await open(draft({ name: "  Sales model  ", restoredFromVersion: 1 }));
    await settle(30);
    await click(byRole("button", "Use latest published inputs"));
    await settle(30);
    const save = writes(calls).find((c) => c.method === "PUT")!;
    expect(save.body).toMatchObject({
      name: "Sales model",
      adoptLatestInputs: true,
    });
  });

  it.each(["Save draft", "Preview"] as const)(
    "%s stops at a collapsed incomplete relationship: its form opens, the empty key marked and focused, nothing sent",
    async (action) => {
      const calls = stubApi();
      await open(draft());
      await click(tab(/^Relationships/));
      await click(byRole("button", "Add relationship"));
      // Its form opened; Done closes it, incomplete.
      await click(byRole("button", /^Done editing/));
      expect(queryByRole("group", /→ Apps\.…$/)).toBeNull();
      await click(tab(/^Tables/));
      const sent = calls.length;
      await click(
        action === "Save draft"
          ? headerButton(/^Save draft$/)
          : byRole("button", "Preview", previewPane()),
      );
      await settle(30);
      expect(calls.slice(sent).filter((c) => c.method !== "GET")).toEqual([]);
      expect(tab(/^Relationships/).getAttribute("aria-selected")).toBe("true");
      const form = byRole("group", "Sales.… → Apps.…");
      const key = byRole("combobox", "Column in this data", form);
      expect(key.getAttribute("aria-invalid")).toBe("true");
      expect(accessibleDescription(key)).toBe("Choose a column.");
      expect(document.activeElement).toBe(key);
    },
  );

  it("below 1020 px, Preview at a collapsed incomplete relationship brings the model's pane forward, its key focused", async () => {
    // Stacked: the panes are tabs (Model, Preview).
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    const calls = stubApi();
    await open(draft());
    await click(tab(/^Relationships/));
    await click(byRole("button", "Add relationship"));
    await click(byRole("button", /^Done editing/));
    // The user looks at the preview and asks for one.
    await click(byRole("tab", "Preview"));
    const model = byRole("tab", "Model");
    expect(model.getAttribute("aria-selected")).toBe("false");
    const sent = calls.length;
    const previewPanel = document.getElementById(
      byRole("tab", "Preview").getAttribute("aria-controls")!,
    )!;
    await click(byRole("button", "Preview", previewPanel));
    await settle(30);
    expect(calls.slice(sent).filter((c) => c.method !== "GET")).toEqual([]);
    // The model's pane is in front, at the relationship, its key focused.
    expect(model.getAttribute("aria-selected")).toBe("true");
    const panel = document.getElementById(
      model.getAttribute("aria-controls")!,
    )!;
    expect(panel.hasAttribute("inert")).toBe(false);
    const key = byRole(
      "combobox",
      "Column in this data",
      byRole("group", "Sales.… → Apps.…"),
    );
    expect(accessibleDescription(key)).toBe("Choose a column.");
    expect(document.activeElement).toBe(key);
  });

  it("saves a draft whose keys no longer share a type, as the server does; Preview stops at it, explained", async () => {
    const calls = stubApi();
    await open(
      draft({
        definition: {
          ...twoTables,
          relationships: [
            {
              ...twoTables.relationships[0]!,
              // Sales.Amount (a decimal) to Apps.ID (text).
              from: { datasetId: "sales", fieldId: "amount" },
            },
          ],
        },
      }),
    );
    await typeInto(byRole("textbox", "Model name"), "Sales model 2");
    await click(headerButton(/^Save draft$/));
    await settle(30);
    expect(writes(calls).filter((c) => c.method === "PUT")).toHaveLength(1);
    // The tab stays marked; a preview stops at the row and says why.
    expect(accessibleName(tab(/^Relationships/))).toContain("needs attention");
    const sent = calls.length;
    await click(byRole("button", "Preview", previewPane()));
    await settle(30);
    expect(calls.slice(sent).filter((c) => c.method !== "GET")).toEqual([]);
    const key = byRole(
      "combobox",
      "Matching column",
      byRole("group", "Sales.Amount → Apps.ID"),
    );
    expect(accessibleDescription(key)).toBe(
      "Choose a column of the same type as Amount.",
    );
  });

  it("names the Edit toggle by its visible word: Edit, then Done", async () => {
    stubApi();
    await open(draft());
    await click(tab(/^Relationships/));
    const toggle = byRole("button", "Edit Sales.App → Apps.ID");
    expect(toggle.textContent).toBe("Edit");
    await click(toggle);
    const done = byRole("button", "Done editing Sales.App → Apps.ID");
    expect(done.textContent).toBe("Done");
    expect(done.getAttribute("aria-expanded")).toBe("true");
  });

  it("says why Undo, Redo and a full Add table are disabled", async () => {
    stubApi();
    await open(draft());
    expect(accessibleDescription(byRole("button", "Undo"))).toBe(
      "Nothing to undo.",
    );
    expect(accessibleDescription(byRole("button", "Redo"))).toBe(
      "Nothing to redo.",
    );
    // Both tables are in the model: the picker says so.
    await click(tab(/^Tables/));
    const add = byRole("combobox", "Add table");
    expect(
      add.hasAttribute("disabled") || add.dataset.disabled !== undefined,
    ).toBe(true);
    expect(accessibleDescription(add)).toBe("Every table is in the model.");
  });

  it("opens History from `&history=1` once and takes it out of the URL", async () => {
    stubApi();
    window.history.replaceState(
      null,
      "",
      "/workspaces/workspace/data?model=m&history=1",
    );
    await open(draft());
    expect(byRole("dialog", "Version history")).toBeTruthy();
    expect(window.location.search).toBe("?model=m");
    window.history.replaceState(null, "", "/");
  });

  it("offers History only after the first save, and says so", async () => {
    stubApi();
    await open(null);
    // The header's copy (the pinned bar has one too).
    await click(allByRole("button", "More actions")[0]!);
    const history = byRole("menuitem", "Version history");
    expect(unavailable(history)).toBe(true);
    expect(accessibleDescription(history)).toBe(
      "Save the draft first: versions start with it.",
    );
  });
});

describe("model checks", () => {
  const fieldsFor = (id: string) =>
    [sales, apps].find((s) => s.id === id)?.fields ?? [];
  const known = new Set(["sales", "apps"]);
  it("finds nothing to fix in a complete model", () => {
    expect([...modelTabProblems(twoTables, known, fieldsFor)]).toEqual([]);
  });
  it("marks each tab by what it holds", () => {
    const broken: SemanticModelDefinition = {
      ...twoTables,
      datasets: ["sales", "apps", "gone"],
      relationships: [
        {
          ...twoTables.relationships[0]!,
          to: { datasetId: "apps", fieldId: "" },
        },
      ],
      dimensions: [{ ...twoTables.dimensions[0]!, name: " " }],
      measures: [{ ...twoTables.measures[1]!, name: "" }],
    };
    expect([...modelTabProblems(broken, known, fieldsFor)].sort()).toEqual([
      "dimensions",
      "measures",
      "relationships",
      "tables",
    ]);
  });
  it("lets a draft with every key chosen save; a preview needs complete keys", () => {
    const empty = {
      ...twoTables,
      relationships: [
        {
          ...twoTables.relationships[0]!,
          to: { datasetId: "apps", fieldId: "" },
        },
      ],
    };
    const gone = {
      ...twoTables,
      relationships: [
        {
          ...twoTables.relationships[0]!,
          to: { datasetId: "apps", fieldId: "removed" },
        },
      ],
    };
    expect(unsendableRelationship(empty, fieldsFor, "save")?.id).toBe("r1");
    expect(unsendableRelationship(gone, fieldsFor, "save")).toBeUndefined();
    expect(unsendableRelationship(gone, fieldsFor, "query")?.id).toBe("r1");
    expect(
      unsendableRelationship(twoTables, fieldsFor, "query"),
    ).toBeUndefined();
  });
  it("marks a relationship whose matching column has another type", () => {
    const mismatch: SemanticModelDefinition = {
      ...twoTables,
      relationships: [
        {
          ...twoTables.relationships[0]!,
          // Sales.Amount (a decimal) to Apps.ID (text).
          from: { datasetId: "sales", fieldId: "amount" },
        },
      ],
    };
    expect([...modelTabProblems(mismatch, known, fieldsFor)]).toEqual([
      "relationships",
    ]);
    expect(
      relationshipProblems(mismatch, fieldsFor, mismatch.relationships[0]!),
    ).toEqual({ to: "type" });
  });
});
