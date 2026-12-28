// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";
import {
  parseDataFormula,
  probeModelMeasures,
  type DataField,
  type SemanticModelDefinition,
} from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { measureIsNumeric } from "@/lib/model-measures";
import { tableCatalogModel, tableValueType } from "@/lib/studio-tables";
import { studioEn } from "@/messages/studio/en";
import { queryByRole } from "@/test/roles";

import { slideTargetId, widgetTargetId } from "../../shared/studio-targets";
import {
  ID,
  allByRole,
  byRole,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  testLoad,
  type,
  undoAll,
} from "../test-studio";
import type { StudioLoad } from "../../context/studio-load";
import {
  currencyBoxId,
  identityOf,
  MeasureFormats,
  valueIndex,
} from "./measure-formats";
import { widgetFilterId } from "./widget-filter";

/*
 * A measure widget's number formats (#959, ADR 0032 §8; web UI redesign,
 * stage 5). Moved from measure-format-fields.test.tsx (numbers
 * only, cases unchanged), and a partial currency code as an unfinished
 * text of the Studio.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubStudioBrowser());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

// Number formats are offered for numeric results only (#1019): a
// table value by its aggregation's result type, a model measure by the
// model's type probe.
const fields: DataField[] = [
  { id: "id", name: "ID", type: "string", nullable: false },
  { id: "amount", name: "Amount", type: "decimal", nullable: false },
  { id: "day", name: "Day", type: "date", nullable: false },
];

describe("a table value's identity", () => {
  it("is its object's; no value (a place past the values) has none, and reading it throws nothing", () => {
    const value = { op: "count" };
    expect(identityOf(value)).toBe(identityOf(value));
    expect(identityOf({ op: "count" })).not.toBe(identityOf(value));
    expect(identityOf(undefined)).toBe("");
    expect(identityOf(null)).toBe("");
    expect(valueIndex([value], "")).toBe(-1);
  });
});

describe("number formats for numbers only", () => {
  it("types a table value by its aggregation", () => {
    expect(tableValueType("count", undefined)).toBe("integer");
    expect(tableValueType("distinct_count", "string")).toBe("integer");
    expect(tableValueType("sum", "decimal")).toBe("decimal");
    // As the engine: a sum of integers is a decimal, of numbers a number.
    expect(tableValueType("sum", "integer")).toBe("decimal");
    expect(tableValueType("sum", "number")).toBe("number");
    expect(tableValueType("avg", "number")).toBe("number");
    expect(tableValueType("avg", "integer")).toBe("decimal");
    expect(tableValueType("max", "date")).toBe("date");
    expect(tableValueType("min", "string")).toBe("string");
  });

  it("offers a format to a sum and a count, none to the latest day", async () => {
    const model = tableCatalogModel(
      { id: "t", name: "Orders", fields },
      {
        values: [
          { op: "sum", fieldId: "amount" },
          { op: "max", fieldId: "day" },
          { op: "count" },
        ],
      },
    );
    const mounted = await mountI18n(
      <MeasureFormats
        widgetId="w"
        slideId={null}
        options={{ view: "table", limit: 20 }}
        measures={model.measures}
        dispatch={() => {}}
      />,
    );
    const section = byRole("group", "Number formats");
    expect(queryByRole("combobox", "Amount", section)).not.toBeNull();
    expect(queryByRole("combobox", "Orders", section)).not.toBeNull();
    expect(queryByRole("combobox", "Day", section)).toBeNull();
    await mounted.unmount();
    // Nothing numeric: no section at all.
    const none = await mountI18n(
      <MeasureFormats
        widgetId="w"
        slideId={null}
        options={{ view: "table", limit: 20 }}
        measures={[model.measures[1]!]}
        dispatch={() => {}}
      />,
    );
    expect(queryByRole("group", "Number formats")).toBeNull();
    await none.unmount();
  });

  it("types a model measure by the model's probe", () => {
    const definition: SemanticModelDefinition = {
      version: 1,
      datasets: ["orders"],
      relationships: [],
      dimensions: [],
      measures: [
        {
          id: "revenue",
          name: "Revenue",
          kind: "aggregate",
          datasetId: "orders",
          aggregate: {
            id: "revenue",
            name: "Revenue",
            op: "sum",
            fieldId: "amount",
          },
        },
        {
          id: "latest",
          name: "Latest",
          kind: "aggregate",
          datasetId: "orders",
          aggregate: {
            id: "latest",
            name: "Latest",
            op: "max",
            fieldId: "day",
          },
        },
      ],
    };
    const probed = probeModelMeasures(
      definition,
      new Map([["orders", { fields }]]),
    );
    expect(measureIsNumeric(probed, "revenue")).toBe(true);
    expect(measureIsNumeric(probed, "latest")).toBe(false);
    expect(measureIsNumeric(probed, "missing")).toBe(false);
  });
});

describe("a partial currency code in the Studio (spec call 24)", () => {
  const MODEL = ID(30);
  const measure = {
    type: "measure",
    id: ID(11),
    x: 0,
    y: 0,
    w: 4,
    h: 3,
    title: "Revenue",
    binding: {
      modelId: MODEL,
      measureIds: ["revenue"],
      groupBy: [],
      exclusions: [],
    },
    options: {
      view: "value",
      limit: 20,
      formats: { revenue: { kind: "currency", currency: "USD" } },
    },
  } as DashboardWidget;

  /** The Studio reads the published models in the browser. */
  function stubModels() {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("/dashboards/published-models")
          ? new Response(
              JSON.stringify({
                models: [
                  {
                    modelId: MODEL,
                    modelName: "Sales",
                    measures: [
                      { id: "revenue", name: "Revenue", type: "decimal" },
                    ],
                    dimensions: [
                      { id: "store", name: "Store", type: "string" },
                    ],
                  },
                ],
              }),
              { status: 200, headers: { "content-type": "application/json" } },
            )
          : new Response("{}", { status: 503 }),
      ),
    );
  }
  const bar = () =>
    document.querySelector<HTMLElement>('[data-testid="studio-bar"]')!;
  const held = (label: string) =>
    document.body.textContent?.includes(`Finish or clear “${label}”.`) ?? false;
  /** The Studio on `widget`, selected, on its `tab`. */
  async function open(widget: DashboardWidget, tab: "Data" | "Style") {
    stubModels();
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [widget] }]),
    ));
    await settle(20);
    await click(document.getElementById(widgetTargetId(widget.id))!);
    await click(byRole("tab", tab, inspector()));
  }
  const box = () =>
    document.getElementById(
      currencyBoxId(measure.id, "revenue"),
    ) as HTMLInputElement | null;

  it("a partial currency code is an unfinished text and Save refuses with its IssueList item that focuses the field", async () => {
    stubModels();
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [measure] }]),
    ));
    await settle(20);
    await click(document.getElementById(widgetTargetId(measure.id))!);
    await click(byRole("tab", "Style", inspector()));
    const box = document.getElementById(
      currencyBoxId(measure.id, "revenue"),
    ) as HTMLInputElement;
    expect(box.value).toBe("USD");
    // Its fieldset is named by the measure: its parts are told apart.
    expect(box.closest('fieldset[aria-label="Revenue"]')).not.toBeNull();
    await type(box, "eu");
    expect(box.value).toBe("EU");
    // Unfinished, the Style tab is marked; the stored code stays USD.
    expect(
      byRole(
        "tab",
        `${studioEn.studio.inspector.style}${studioEn.studio.inspector.tabProblem}`,
        inspector(),
      ),
    ).toBeDefined();
    await click(byRole("tab", "Data", inspector()));
    // Save refuses and lists it; its item leads to the box.
    const bar = document.querySelector<HTMLElement>(
      '[data-testid="studio-bar"]',
    )!;
    await click(byRole("button", "Save", bar));
    await settle();
    const item = byRole("link", "Finish or clear “Revenue: currency code”.");
    await click(item);
    await settle(50);
    expect(document.activeElement).toBe(
      document.getElementById(currencyBoxId(measure.id, "revenue")),
    );
    expect((document.activeElement as HTMLInputElement).value).toBe("EU");
    // A whole code takes it: nothing is unfinished, the link goes.
    await type(document.activeElement as HTMLInputElement, "EUR");
    expect(
      document.body.textContent?.includes(
        "Finish or clear “Revenue: currency code”.",
      ),
    ).toBe(false);
  });

  it("a held code whose box is not drawn (the catalog no longer lists its model) holds Save up no more and lists no link to nothing", async () => {
    // The models are read for the active project; once the projects are
    // read and that project is archived, every model is read again, and
    // that read fails: the catalog lists no model, the box is not drawn.
    const PROJECT = ID(70);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/projects"))
          return new Response(
            JSON.stringify({
              projects: [
                {
                  id: PROJECT,
                  name: "Old",
                  archivedAt: "2026-12-01T00:00:00.000Z",
                  createdAt: "2026-11-01T00:00:00.000Z",
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        if (url.includes("/dashboards/published-models")) {
          if (url.includes("project=all"))
            return new Response("{}", { status: 503 });
          return new Response(
            JSON.stringify({
              models: [
                {
                  modelId: MODEL,
                  modelName: "Sales",
                  measures: [
                    { id: "revenue", name: "Revenue", type: "decimal" },
                  ],
                  dimensions: [],
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response("{}", { status: 503 });
      }),
    );
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [measure] }]),
      testLoad({
        activeProjectId: PROJECT,
        degradable: {
          projects: null,
          devices: [],
          convertible: [],
          goals: [],
        },
      } as Partial<StudioLoad>),
    ));
    await settle(20);
    await click(document.getElementById(widgetTargetId(measure.id))!);
    await click(byRole("tab", "Style", inspector()));
    await type(box()!, "eu");
    expect(held("Revenue: currency code")).toBe(false);
    // The projects are read again (Try again on the Dashboard tab's
    // Project field): the active one is archived, the models read anew.
    // The slide (its row in the rail): the Dashboard tab.
    await act(async () =>
      document.getElementById(slideTargetId(ID(2)))!.click(),
    );
    await settle(20);
    await click(byRole("tab", /^Dashboard/, inspector()));
    await click(byRole("combobox", /^Project/, inspector()));
    await click(byRole("button", "Try again: projects"));
    await settle(50);
    await click(document.getElementById(widgetTargetId(measure.id))!);
    await click(byRole("tab", /^Style/, inspector()));
    expect(box()).toBeNull();
    // Save does not wait on a code whose box cannot be reached.
    await click(byRole("button", "Save", bar()));
    await settle();
    expect(held("Revenue: currency code")).toBe(false);
  });

  it("a held code goes with its field: another type, then Save and Done do not wait on it", async () => {
    await open(measure, "Style");
    await type(box()!, "eu");
    await click(byRole("tab", "Data", inspector()));
    await click(byRole("combobox", "Type", inspector()));
    await click(byRole("option", /^Text/));
    expect(byRole("combobox", "Type", inspector()).textContent).toContain(
      "Text",
    );
    await click(byRole("button", "Save", bar()));
    await settle();
    expect(held("Revenue: currency code")).toBe(false);
    // Done deselects: nothing holds the widget.
    await click(byRole("button", "Done", inspector()));
    expect(allByRole("tab", "Layout", inspector())).toHaveLength(0);
  });

  it("Undo with a half-typed code: the box goes with the currency, and nothing is held", async () => {
    await open(
      {
        ...measure,
        options: {
          view: "value",
          limit: 20,
          formats: { revenue: { kind: "number" } },
        },
      } as DashboardWidget,
      "Style",
    );
    await click(byRole("combobox", "Revenue", inspector()));
    await click(byRole("option", "Amount of money"));
    await type(box()!, "eu");
    await click(byRole("button", /^Undo/, bar()));
    expect(box()).toBeNull();
    await click(byRole("button", "Save", bar()));
    await settle();
    expect(held("Revenue: currency code")).toBe(false);
  });

  it("an emptied Maximum rows goes with a plain value's rows", async () => {
    await open(
      {
        ...measure,
        options: { view: "table", limit: 20 },
      } as DashboardWidget,
      "Data",
    );
    await type(byRole("spinbutton", "Maximum rows", inspector()), "");
    await click(byRole("tab", "Style", inspector()));
    await click(byRole("radio", "Value", inspector()));
    await click(byRole("button", "Save", bar()));
    await settle();
    expect(held("Maximum rows")).toBe(false);
  });
  it("an unapplied filter's issue leads to the filter", async () => {
    const store = [
      { id: "store", name: "Store", type: "string" as const, nullable: true },
    ];
    await open(
      {
        ...measure,
        binding: {
          ...(measure as { binding: object }).binding,
          filter: parseDataFormula('[Store] = "Web"', store),
        },
      } as DashboardWidget,
      "Data",
    );
    await click(byRole("radio", "Formula", inspector()));
    await type(inspector().querySelector("textarea")!, '[Store] = "App Store"');
    await click(byRole("button", "Save", bar()));
    await settle();
    await click(
      byRole(
        "link",
        "Apply or cancel the filter formula of Revenue (measure).",
      ),
    );
    await settle(50);
    expect(
      document.activeElement?.closest(`#${widgetFilterId(measure.id)}`),
    ).not.toBeNull();
  });
  it("Done with an unapplied filter shows Data and focuses its checked view", async () => {
    const store = [
      { id: "store", name: "Store", type: "string" as const, nullable: true },
    ];
    await open(
      {
        ...measure,
        binding: {
          ...(measure as { binding: object }).binding,
          filter: parseDataFormula('[Store] = "Web"', store),
        },
      } as DashboardWidget,
      "Data",
    );
    await click(byRole("radio", "Formula", inspector()));
    await type(inspector().querySelector("textarea")!, '[Store] = "App Store"');
    await click(byRole("tab", /^Style/, inspector()));
    await click(byRole("button", "Done", inspector()));
    await settle(50);
    // Formula is the view in sight: the focus is on it, not on Rows.
    expect(document.activeElement).toBe(
      byRole("radio", "Formula", inspector()),
    );
  });
});

describe("a held code of a table's value follows its value", () => {
  const TABLE = ID(40);
  const decimal = (id: string, name: string) => ({
    id,
    name,
    type: "decimal",
    nullable: false,
  });
  const usd = { kind: "currency", currency: "USD" };
  const widgetOf = (values: object[]) =>
    ({
      type: "measure",
      id: ID(12),
      x: 0,
      y: 0,
      w: 6,
      h: 3,
      title: "Orders",
      binding: { table: { ref: TABLE }, values, groupBy: [], exclusions: [] },
      options: {
        view: "table",
        limit: 20,
        formats: Object.fromEntries(values.map((_, at) => [`v${at + 1}`, usd])),
      },
    }) as unknown as DashboardWidget;
  const bar = () =>
    document.querySelector<HTMLElement>('[data-testid="studio-bar"]')!;
  const boxOf = (id: string) =>
    document.getElementById(
      currencyBoxId(ID(12), id),
    ) as HTMLInputElement | null;
  const save = async () => {
    await click(byRole("button", "Save", bar()));
    await settle();
  };
  const heldLinks = () =>
    allByRole("link").filter((link) =>
      /currency code/.test(link.textContent ?? ""),
    );

  /** The Studio on a table-bound widget with `values`, on its Style tab. */
  async function open(values: object[]) {
    // The Studio lists the tables in the browser: one manual table.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        /\/data\/sources(\?|$)/.test(String(input))
          ? new Response(
              JSON.stringify({
                sources: [
                  {
                    id: TABLE,
                    name: "Orders",
                    kind: "manual",
                    fields: [
                      decimal("amount", "Amount"),
                      decimal("cost", "Cost"),
                      decimal("fee", "Fee"),
                      {
                        id: "region",
                        name: "Region",
                        type: "string",
                        nullable: false,
                      },
                    ],
                    generationId: null,
                    rowCount: 3,
                    schemaVersion: 1,
                    aggregated: false,
                    expiresAt: null,
                    connectionId: null,
                  },
                ],
              }),
              { status: 200, headers: { "content-type": "application/json" } },
            )
          : new Response("{}", { status: 503 }),
      ),
    );
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [widgetOf(values)] }]),
    ));
    await settle(20);
    await click(document.getElementById(widgetTargetId(ID(12)))!);
    await click(byRole("tab", /^Style/, inspector()));
  }

  it("removing an earlier value, then Undo: the code stays with its value and its issue leads there", async () => {
    await open([
      { op: "sum", fieldId: "amount" },
      { op: "sum", fieldId: "cost" },
      { op: "sum", fieldId: "fee" },
    ]);
    // A partial code on the second value (Cost).
    await type(boxOf("v2")!, "eu");
    // The first value goes: Cost is first now, with its code.
    await click(byRole("tab", /^Data/, inspector()));
    await click(byRole("button", "Remove value 1", inspector()));
    await click(byRole("tab", /^Style/, inspector()));
    expect(boxOf("v1")!.value).toBe("EU");
    // Undo: Amount is back first, with its own code; Cost keeps "EU".
    await click(byRole("button", /^Undo/, bar()));
    expect(boxOf("v1")!.value).toBe("USD");
    expect(boxOf("v2")!.value).toBe("EU");
    // Save names Cost, and its link leads to Cost's box.
    await save();
    await click(byRole("link", "Finish or clear “Cost: currency code”."));
    await settle(50);
    expect(document.activeElement).toBe(boxOf("v2"));
  });

  it("equal values with their own formats: removing the earlier keeps each format with its value, also through Undo and Redo", async () => {
    await open([{ op: "count" }, { op: "count" }]);
    await type(boxOf("v2")!, "eur");
    expect(boxOf("v1")!.value).toBe("USD");
    expect(boxOf("v2")!.value).toBe("EUR");
    await click(byRole("tab", /^Data/, inspector()));
    await click(byRole("button", "Remove value 1", inspector()));
    await click(byRole("tab", /^Style/, inspector()));
    expect(boxOf("v1")!.value).toBe("EUR");
    await click(byRole("button", /^Undo/, bar()));
    expect(boxOf("v1")!.value).toBe("USD");
    expect(boxOf("v2")!.value).toBe("EUR");
    await click(byRole("button", /^Redo/, bar()));
    expect(boxOf("v1")!.value).toBe("EUR");
  });

  it("two equal values are two: a code held on the second stays there and blocks Save", async () => {
    await open([{ op: "count" }, { op: "count" }]);
    await type(boxOf("v2")!, "eu");
    expect(boxOf("v1")!.value).toBe("USD");
    expect(boxOf("v2")!.value).toBe("EU");
    await save();
    const links = heldLinks();
    expect(links).toHaveLength(1);
    await click(links[0]!);
    await settle(50);
    expect(document.activeElement).toBe(boxOf("v2"));
  });

  it("the first of two equal values removed, then Undo: the code stays with the value it was typed for", async () => {
    await open([{ op: "count" }, { op: "count" }]);
    await type(boxOf("v2")!, "eu");
    await click(byRole("tab", /^Data/, inspector()));
    await click(byRole("button", "Remove value 1", inspector()));
    await click(byRole("tab", /^Style/, inspector()));
    // One count is left: the one the code was typed for, now first.
    expect(boxOf("v1")!.value).toBe("EU");
    await save();
    expect(heldLinks()).toHaveLength(1);
    await click(byRole("button", /^Undo/, bar()));
    expect(boxOf("v1")!.value).toBe("USD");
    expect(boxOf("v2")!.value).toBe("EU");
    await save();
    await click(heldLinks()[0]!);
    await settle(50);
    expect(document.activeElement).toBe(boxOf("v2"));
  });

  it("an edited value keeps its code while it takes a currency, and drops it with its issue when it does not", async () => {
    await open([
      { op: "sum", fieldId: "amount" },
      { op: "sum", fieldId: "cost" },
    ]);
    await type(boxOf("v2")!, "eu");
    // Cost's sum becomes its average: still an amount, the code stays.
    await click(byRole("tab", /^Data/, inspector()));
    const aggregation = allByRole("combobox", "Aggregation", inspector())[1]!;
    await click(aggregation);
    await click(byRole("option", "Average"));
    await click(byRole("tab", /^Style/, inspector()));
    expect(boxOf("v2")!.value).toBe("EU");
    await save();
    expect(heldLinks()).toHaveLength(1);
    // Its field becomes Region and it reads the region's smallest: a text,
    // no format: the code goes, and so does its issue.
    await click(byRole("tab", /^Data/, inspector()));
    await click(allByRole("combobox", "Field", inspector())[1]!);
    await click(byRole("option", "Region"));
    await click(allByRole("combobox", "Aggregation", inspector())[1]!);
    await click(byRole("option", "Minimum"));
    await save();
    expect(heldLinks()).toHaveLength(0);
  });

  it("editing the equal sibling leaves the code in its own box, where Save and the link lead", async () => {
    await open([{ op: "count" }, { op: "count" }]);
    await type(boxOf("v2")!, "eu");
    // The first count becomes the sum of Amount.
    await click(byRole("tab", /^Data/, inspector()));
    await click(allByRole("combobox", "Field", inspector())[0]!);
    await click(byRole("option", "Amount"));
    await click(byRole("tab", /^Style/, inspector()));
    expect(boxOf("v1")!.value).toBe("USD");
    expect(boxOf("v2")!.value).toBe("EU");
    await save();
    const links = heldLinks();
    expect(links.map((link) => link.textContent)).toEqual([
      "Finish or clear “Orders: currency code”.",
    ]);
    await click(links[0]!);
    await settle(50);
    expect(document.activeElement).toBe(boxOf("v2"));
    // Undo of that edit: the code is still the second count's.
    await click(byRole("button", /^Undo/, bar()));
    expect(boxOf("v1")!.value).toBe("USD");
    expect(boxOf("v2")!.value).toBe("EU");
  });

  it("the issue's label follows an edited value (Cost to Fee); Undo brings Cost back with the code typed for it, Redo Fee with it", async () => {
    await open([
      { op: "sum", fieldId: "amount" },
      { op: "sum", fieldId: "cost" },
    ]);
    await type(boxOf("v2")!, "eu");
    await click(byRole("tab", /^Data/, inspector()));
    await click(allByRole("combobox", "Field", inspector())[1]!);
    await click(byRole("option", "Fee"));
    await click(byRole("tab", /^Style/, inspector()));
    expect(boxOf("v2")!.value).toBe("EU");
    await save();
    expect(heldLinks().map((link) => link.textContent)).toEqual([
      "Finish or clear “Fee: currency code”.",
    ]);
    // Undo: Cost is back with the code typed for it before the edit, which
    // holds Save up under Cost's name again.
    await click(byRole("button", /^Undo/, bar()));
    expect(boxOf("v1")!.value).toBe("USD");
    expect(boxOf("v2")!.value).toBe("EU");
    await save();
    expect(heldLinks().map((link) => link.textContent)).toEqual([
      "Finish or clear “Cost: currency code”.",
    ]);
    // Redo: Fee again, with its code.
    await click(byRole("button", /^Redo/, bar()));
    expect(boxOf("v2")!.value).toBe("EU");
    await save();
    expect(heldLinks().map((link) => link.textContent)).toEqual([
      "Finish or clear “Fee: currency code”.",
    ]);
  });
});

describe("focus moving inside the Measures list (#1466)", () => {
  it("two measures picked with the list open are two steps, whatever the focus does in it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("/dashboards/published-models")
          ? Response.json({
              models: [
                {
                  modelId: ID(30),
                  modelName: "Sales",
                  measures: [
                    { id: "revenue", name: "Revenue", type: "decimal" },
                    { id: "refunds", name: "Refunds", type: "decimal" },
                    { id: "orders", name: "Orders", type: "integer" },
                  ],
                  dimensions: [{ id: "store", name: "Store", type: "string" }],
                },
              ],
            })
          : new Response("{}", { status: 503 }),
      ),
    );
    const table = {
      type: "measure",
      id: ID(11),
      x: 0,
      y: 0,
      w: 6,
      h: 4,
      title: "Sales",
      binding: {
        modelId: ID(30),
        measureIds: ["revenue"],
        groupBy: ["store"],
        exclusions: [],
      },
      options: { view: "table", limit: 20 },
    } as DashboardWidget;
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [table] }]),
    ));
    await settle(20);
    await click(document.getElementById(widgetTargetId(table.id))!);
    await click(byRole("tab", "Data", inspector()));
    const measures = byRole("combobox", "Measures", inspector());
    await click(measures);
    // The focus goes to each option pressed and back into the list.
    await click(byRole("option", "Refunds"));
    await click(byRole("option", "Orders"));
    expect(measures.textContent).toContain("3");
    expect(await undoAll()).toBe(2);
  });
});
