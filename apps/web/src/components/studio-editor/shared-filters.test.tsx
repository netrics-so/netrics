// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import type { PublishedModelCatalog } from "@netrics/contracts";
import type { DashboardDataFilter } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import type { BindableTable } from "@/lib/studio-tables";

import { SharedFilterEditor } from "./shared-filters";
import { byLabel, setValue } from "./test-hook";

// The dashboard's shared filters (#947, ADR 0032 §4; web UI redesign,
// stage 5, Task 3): a mapping row per model and per bound table, which
// replaces only its own mapping, offers fields of the filter's type, and
// keeps a field the table lost so the mapping can be removed.

const SALES = "00000000-0000-4000-8000-000000000010";
const OTHER = "00000000-0000-4000-8000-000000000011";
const ORDERS = "00000000-0000-4000-8000-0000000000aa";
const models: PublishedModelCatalog["models"] = [
  {
    modelId: SALES,
    modelName: "Sales",
    measures: [],
    dimensions: [
      { id: "country", name: "Country", type: "string" },
      { id: "region", name: "Region", type: "string" },
      { id: "day", name: "Day", type: "date" },
    ],
  },
  {
    modelId: OTHER,
    modelName: "Traffic",
    measures: [],
    dimensions: [{ id: "land", name: "Land", type: "string" }],
  },
];
const tables: Pick<BindableTable, "id" | "name" | "fields">[] = [
  {
    id: ORDERS,
    name: "Orders",
    fields: [
      { id: "country", name: "Country", type: "string", nullable: true },
      { id: "amount", name: "Amount", type: "number", nullable: false },
    ],
  },
];
const country = (
  mappings: DashboardDataFilter["mappings"],
): DashboardDataFilter => ({
  id: "f1",
  name: "Country",
  type: "string",
  mode: "values",
  mappings,
  defaultValue: null,
});

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});
async function mount(filter: DashboardDataFilter) {
  const changes: DashboardDataFilter[][] = [];
  view = await mountI18n(
    <SharedFilterEditor
      filters={[filter]}
      models={models}
      tables={tables}
      onChange={(next) => changes.push(next)}
    />,
  );
  return changes;
}
const optionsOf = (select: HTMLSelectElement) =>
  [...select.options].map((option) => option.textContent);

describe("shared filter mappings", () => {
  it("a model's row offers dimensions of the filter's type and replaces only its own mapping", async () => {
    const changes = await mount(
      country([
        { modelId: SALES, dimensionId: "country" },
        { modelId: OTHER, dimensionId: "land" },
        { table: ORDERS, fieldId: "country" },
      ]),
    );
    const sales = byLabel<HTMLSelectElement>("Sales");
    expect(optionsOf(sales)).toEqual(["Not mapped", "Country", "Region"]);
    await setValue(sales, "region");
    expect(changes.at(-1)![0]!.mappings).toEqual([
      { modelId: OTHER, dimensionId: "land" },
      { table: ORDERS, fieldId: "country" },
      { modelId: SALES, dimensionId: "region" },
    ]);
    await setValue(sales, "");
    expect(changes.at(-1)![0]!.mappings).toEqual([
      { modelId: OTHER, dimensionId: "land" },
      { table: ORDERS, fieldId: "country" },
    ]);
  });

  it("a table's row offers its fields of the filter's type and replaces only its own mapping", async () => {
    const changes = await mount(
      country([{ modelId: SALES, dimensionId: "country" }]),
    );
    const orders = byLabel<HTMLSelectElement>("Orders");
    expect(optionsOf(orders)).toEqual(["Not mapped", "Country"]);
    await setValue(orders, "country");
    expect(changes.at(-1)![0]!.mappings).toEqual([
      { modelId: SALES, dimensionId: "country" },
      { table: ORDERS, fieldId: "country" },
    ]);
  });

  it("keeps an orphaned mapping visible so it can be removed", async () => {
    const changes = await mount(country([{ table: ORDERS, fieldId: "gone" }]));
    const orders = byLabel<HTMLSelectElement>("Orders");
    expect(orders.value).toBe("gone");
    expect(optionsOf(orders)).toEqual([
      "Not mapped",
      "gone (not in the table)",
      "Country",
    ]);
    await setValue(orders, "");
    expect(changes.at(-1)![0]!.mappings).toEqual([]);
  });

  it("another type drops every mapping and the values", async () => {
    const changes = await mount(
      country([
        { modelId: SALES, dimensionId: "country" },
        { table: ORDERS, fieldId: "country" },
      ]),
    );
    await setValue(byLabel<HTMLSelectElement>("Value type"), "date");
    expect(changes.at(-1)![0]).toMatchObject({
      type: "date",
      mode: "range",
      mappings: [],
      defaultValue: null,
      fixedValue: null,
    });
  });
});
