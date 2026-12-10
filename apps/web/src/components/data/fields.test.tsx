// @vitest-environment jsdom
import { useState, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { AggregateDefinition, DataField } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import type { WindowedMeasure } from "@/lib/model-measures";
import { choose, click, optionsOf, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byLabel,
  byRole,
} from "@/test/roles";

import {
  AggregateFields,
  ColumnChecks,
  ColumnSelect,
  WindowedMeasureFields,
} from "./fields";

const FIELDS: DataField[] = [
  { id: "day", name: "Day", type: "date", nullable: false },
  { id: "app", name: "App", type: "string", nullable: true },
  { id: "amount", name: "Amount", type: "decimal", nullable: true },
];

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

let latest: unknown;
function Stateful<T>({
  initial,
  children,
}: {
  initial: T;
  children: (value: T, set: (next: T) => void) => ReactNode;
}) {
  const [value, setValue] = useState(initial);
  latest = value;
  return (
    <>
      {children(value, (next) => {
        latest = next;
        setValue(next);
      })}
    </>
  );
}

describe("ColumnSelect", () => {
  it("offers the columns and chooses one", async () => {
    mounted = await mountI18n(
      <Stateful initial="">
        {(value, set) => (
          <ColumnSelect
            label="Column"
            fields={FIELDS}
            value={value}
            onChange={set}
          />
        )}
      </Stateful>,
    );
    const column = byRole("combobox", "Column");
    expect(column.textContent).toContain("Choose…");
    expect(await optionsOf(column)).toEqual(["Day", "App", "Amount"]);
    await choose(column, "Amount");
    expect(latest).toBe("amount");
  });

  it("clears an optional column with None", async () => {
    mounted = await mountI18n(
      <Stateful initial="app">
        {(value, set) => (
          <ColumnSelect
            label="Column"
            fields={FIELDS}
            value={value}
            empty
            onChange={set}
          />
        )}
      </Stateful>,
      "de",
    );
    await choose(byRole("combobox", "Column"), "Keine");
    expect(latest).toBe("");
  });
});

describe("ColumnChecks", () => {
  it("is a named group of checkboxes", async () => {
    mounted = await mountI18n(
      <Stateful initial={["day"]}>
        {(value, set) => (
          <ColumnChecks
            label="Keep columns"
            fields={FIELDS}
            value={value}
            onChange={set}
          />
        )}
      </Stateful>,
    );
    const group = byRole("group", "Keep columns");
    expect(allByRole("checkbox", undefined, group)).toHaveLength(3);
    expect(byRole("checkbox", "Day").getAttribute("aria-checked")).toBe("true");
    await click(byRole("checkbox", "Amount"));
    expect(latest).toEqual(["day", "amount"]);
  });
});

describe("AggregateFields", () => {
  const sum: AggregateDefinition = {
    id: "revenue",
    name: "Revenue",
    op: "sum",
    fieldId: "amount",
  };
  it("offers only the columns the operation reads, and drops one it cannot", async () => {
    mounted = await mountI18n(
      <Stateful initial={sum}>
        {(value, set) => (
          <AggregateFields fields={FIELDS} value={value} onChange={set} />
        )}
      </Stateful>,
    );
    expect((byLabel("Result name") as HTMLInputElement).value).toBe("Revenue");
    expect(await optionsOf(byRole("combobox", "Column"))).toEqual(["Amount"]);
    await choose(byRole("combobox", "Aggregation"), "Count");
    expect(await optionsOf(byRole("combobox", "Column"))).toEqual([
      "None",
      "Day",
      "App",
      "Amount",
    ]);
    await choose(byRole("combobox", "Aggregation"), "Latest value");
    expect(byRole("combobox", "Snapshot date")).toBeTruthy();
  });

  it("keeps a stored column that no longer fits, explained (#631)", async () => {
    mounted = await mountI18n(
      <AggregateFields
        fields={FIELDS}
        value={{ ...sum, fieldId: "app" }}
        onChange={() => {}}
        showName={false}
      />,
    );
    const column = byRole("combobox", "Column");
    expect(column.textContent).toContain("App (does not fit)");
    expect(accessibleDescription(column)).toMatch(/^App does not fit Sum\./);
    expect(await optionsOf(column)).toEqual(["Amount", "App (does not fit)"]);
  });
});

describe("WindowedMeasureFields", () => {
  const rolling: WindowedMeasure = {
    id: "r",
    name: "Revenue 7 days",
    kind: "rolling",
    baseMeasureId: "revenue",
    timeDimensionId: "day",
    window: { unit: "day", length: 7 },
  };
  const base = [
    {
      id: "revenue",
      name: "Revenue",
      kind: "aggregate" as const,
      datasetId: "sales",
      aggregate: sum(),
    },
  ];
  function sum(): AggregateDefinition {
    return { id: "revenue", name: "Revenue", op: "sum", fieldId: "amount" };
  }
  const days = [
    {
      id: "day",
      name: "Reporting day",
      datasetId: "sales",
      fieldId: "day",
      timeAlignment: "reporting_date" as const,
    },
  ];

  it("flags a window longer than its unit allows, tied to the length", async () => {
    mounted = await mountI18n(
      <Stateful<WindowedMeasure> initial={rolling}>
        {(value, set) => (
          <WindowedMeasureFields
            measure={value}
            baseMeasures={base}
            timeDimensions={days}
            onChange={set}
          />
        )}
      </Stateful>,
    );
    const length = byLabel("Window length");
    expect(length.getAttribute("max")).toBe("366");
    await typeInto(length, "400");
    expect(length.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(length)).toContain("Enter 1 to 366");
    await choose(byRole("combobox", "Unit"), "weeks");
    expect((latest as WindowedMeasure & { kind: "rolling" }).window).toEqual({
      unit: "week",
      length: 400,
    });
  });

  it("offers presets for a comparison, and a custom shift", async () => {
    mounted = await mountI18n(
      <Stateful
        initial={
          {
            ...rolling,
            kind: "period_offset",
            offset: { unit: "week", length: 1 },
            output: "value",
          } as WindowedMeasure
        }
      >
        {(value, set) => (
          <WindowedMeasureFields
            measure={value}
            baseMeasures={base}
            timeDimensions={days}
            onChange={set}
          />
        )}
      </Stateful>,
    );
    const compare = byRole("combobox", "Compare with");
    expect(compare.textContent).toContain("Previous week");
    expect(allByRole("spinbutton")).toHaveLength(0);
    await choose(compare, "Custom shift");
    expect(allByRole("spinbutton")).toHaveLength(1);
    expect(accessibleDescription(byRole("combobox", "Based on measure"))).toBe(
      "Month and year comparisons keep the day of the month. When the earlier month is shorter, its last day is used, so 31 March compares with 28 or 29 February.",
    );
  });
});

describe("a column whose id is none", () => {
  const withNone: DataField[] = [
    ...FIELDS,
    { id: "none", name: "None column", type: "string", nullable: true },
  ];

  it("is chosen as itself, never read as no column", async () => {
    mounted = await mountI18n(
      <Stateful initial="app">
        {(value, set) => (
          <ColumnSelect
            label="Column"
            fields={withNone}
            value={value}
            empty
            onChange={set}
          />
        )}
      </Stateful>,
    );
    const column = byRole("combobox", "Column");
    // "None" and the column are two options.
    expect(await optionsOf(column)).toEqual([
      "None",
      "Day",
      "App",
      "Amount",
      "None column",
    ]);
    await choose(column, "None column");
    expect(latest).toBe("none");
    expect(column.textContent).toContain("None column");
    await choose(column, "None");
    expect(latest).toBe("");
  });
});

// A count reads every type (aggregateAcceptsField), so its column is never
// "unfit"; its chosen column, structured data included, can be cleared.
describe("a count's column", () => {
  it("can be cleared with None", async () => {
    mounted = await mountI18n(
      <Stateful
        initial={
          {
            id: "c",
            name: "Count",
            op: "count",
            fieldId: "gone",
          } as AggregateDefinition
        }
      >
        {(value, set) => (
          <AggregateFields
            fields={[
              ...FIELDS,
              // Structured data: only a count reads it.
              { id: "gone", name: "Payload", type: "json", nullable: true },
            ]}
            value={value}
            onChange={set}
            showName={false}
          />
        )}
      </Stateful>,
    );
    await choose(byRole("combobox", "Column"), "None");
    expect((latest as AggregateDefinition).fieldId).toBeUndefined();
  });
});

describe("a required column in a form", () => {
  it("blocks the form's submit while empty, as the native select did", async () => {
    const submitted: string[] = [];
    function Form({ value }: { value: string }) {
      return (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submitted.push(value);
          }}
        >
          <ColumnSelect
            label="Column"
            fields={FIELDS}
            value={value}
            onChange={() => {}}
          />
          <button type="submit">Apply</button>
        </form>
      );
    }
    mounted = await mountI18n(<Form value="" />);
    const form = document.querySelector("form")!;
    expect(byRole("combobox", "Column").getAttribute("aria-required")).toBe(
      "true",
    );
    // The Select's hidden input carries `required`: the form is invalid
    // and the browser does not submit it (requestSubmit validates).
    expect(form.checkValidity()).toBe(false);
    expect(form.querySelector("input:invalid")).not.toBeNull();
    await mounted.unmount();
    mounted = await mountI18n(<Form value="day" />);
    expect(document.querySelector("form")!.checkValidity()).toBe(true);
  });
});
