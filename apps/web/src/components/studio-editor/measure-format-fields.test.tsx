import { describe, expect, it } from "vitest";
import {
  probeModelMeasures,
  type DataField,
  type SemanticModelDefinition,
} from "@netrics/domain";

import { renderI18n } from "@/lib/i18n/test-render";
import { measureIsNumeric } from "@/lib/model-measures";
import { tableCatalogModel, tableValueType } from "@/lib/studio-tables";
import { MeasureFormatFields } from "./measure-format-fields";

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

  it("offers a format to a sum and a count, none to the latest day", () => {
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
    const html = renderI18n(
      <MeasureFormatFields
        widgetId="w"
        options={{ view: "table", limit: 20 }}
        measures={model.measures}
        dispatch={() => {}}
      />,
      "en",
    );
    expect(html).toContain(">Amount<");
    expect(html).toContain(">Orders<");
    expect(html).not.toContain(">Day<");
    // Nothing numeric: no section at all.
    expect(
      renderI18n(
        <MeasureFormatFields
          widgetId="w"
          options={{ view: "table", limit: 20 }}
          measures={[model.measures[1]!]}
          dispatch={() => {}}
        />,
        "en",
      ),
    ).toBe("");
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
