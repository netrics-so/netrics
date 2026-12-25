// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";
import {
  probeModelMeasures,
  type DataField,
  type SemanticModelDefinition,
} from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { measureIsNumeric } from "@/lib/model-measures";
import { tableCatalogModel, tableValueType } from "@/lib/studio-tables";
import { studioEn } from "@/messages/studio/en";
import { queryByRole } from "@/test/roles";

import { widgetTargetId } from "../../studio-targets";
import {
  ID,
  byRole,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  type,
} from "../test-studio";
import { currencyBoxId, MeasureFormats } from "./measure-formats";

/*
 * A measure widget's number formats (#959, ADR 0032 §8; web UI redesign,
 * stage 5, Task 15). Moved from measure-format-fields.test.tsx (numbers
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

// Number formats are offered for numeric results only (review of #1019): a
// table value by its aggregation's result type, a model measure by the
// model's type probe.
const fields: DataField[] = [
  { id: "id", name: "ID", type: "string", nullable: false },
  { id: "amount", name: "Amount", type: "decimal", nullable: false },
  { id: "day", name: "Day", type: "date", nullable: false },
];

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

  it("a partial currency code is an unfinished text and Save refuses with its IssueList item that focuses the field", async () => {
    // The Studio reads the published models in the browser.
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
                    dimensions: [],
                  },
                ],
              }),
              { status: 200, headers: { "content-type": "application/json" } },
            )
          : new Response("{}", { status: 503 }),
      ),
    );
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
});
