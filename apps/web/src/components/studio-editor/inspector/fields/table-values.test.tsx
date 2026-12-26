// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import type { TableMeasureValue } from "@netrics/domain";

import type { StudioAction } from "@/lib/studio-document";
import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import {
  accessibleDescription,
  accessibleName,
  allByRole,
  byRole,
  queryByRole,
} from "@/test/roles";

import {
  choicesOf,
  PREPARED,
  tableFieldsUi,
  tables,
  tableWidget as widget,
} from "./measure-fixtures";
import { TableValuesField } from "./table-values";

// Moved from table-measure-fields.test.tsx (web UI redesign, stage 5,
// Task 15): a table's values, grouping and own period, read by role.

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

const names = async (label: string) =>
  (await choicesOf(byRole("combobox", label))).map((choice) => choice.name);

describe("a table's values (#947)", () => {
  it("offers the aggregations the field's type allows", async () => {
    mounted = await mountI18n(tableFieldsUi(widget()));
    expect(await names("Aggregation")).toEqual([
      "Sum",
      "Average",
      "Minimum",
      "Maximum",
      "Count",
      "Distinct count",
    ]);
    await mounted.unmount();
    mounted = await mountI18n(
      tableFieldsUi(widget({ values: [{ op: "count", fieldId: "country" }] })),
    );
    expect(await names("Aggregation")).toEqual([
      "Minimum",
      "Maximum",
      "Count",
      "Distinct count",
    ]);
    await mounted.unmount();
    mounted = await mountI18n(
      tableFieldsUi(widget({ values: [{ op: "max", fieldId: "ordered_on" }] })),
    );
    expect(await names("Aggregation")).not.toContain("Sum");
    expect(await names("Aggregation")).toContain("Maximum");
    await mounted.unmount();
    // Without a field, rows are counted.
    mounted = await mountI18n(
      tableFieldsUi(widget({ values: [{ op: "count" }] })),
    );
    expect(await names("Aggregation")).toEqual(["Count"]);
    expect(byRole("combobox", "Field").textContent).toContain("Rows");
    await mounted.unmount();
    mounted = await mountI18n(tableFieldsUi(widget()), "de");
    expect(await names("Berechnung")).toEqual([
      "Summe",
      "Durchschnitt",
      "Minimum",
      "Maximum",
      "Anzahl",
      "Anzahl verschiedener Werte",
    ]);
  });

  it("adds values in a table only, and removes all but the last", async () => {
    mounted = await mountI18n(tableFieldsUi(widget()));
    expect(queryByRole("button", "Add value")).toBeNull();
    await mounted.unmount();
    const actions: StudioAction[] = [];
    mounted = await mountI18n(
      tableFieldsUi(
        widget(
          { values: [{ op: "sum", fieldId: "amount" }, { op: "count" }] },
          "table",
        ),
        { dispatch: (action) => actions.push(action) },
      ),
    );
    expect(queryByRole("button", "Add value")).not.toBeNull();
    expect(queryByRole("button", "Remove value 1")).not.toBeNull();
    await click(byRole("button", "Remove value 2"));
    const last = actions.at(-1) as Extract<
      StudioAction,
      { type: "updateWidget" }
    >;
    expect((last.patch as { binding?: unknown }).binding).toMatchObject({
      values: [{ op: "sum", fieldId: "amount" }],
    });
    await mounted.unmount();
    mounted = await mountI18n(tableFieldsUi(widget({}, "table")));
    expect(queryByRole("button", "Remove value 1")).toBeNull();
  });

  it("after Remove value the focus goes to the Remove in its place, else Add value (final review B-I4)", async () => {
    function Values() {
      const [values, setValues] = useState<TableMeasureValue[]>([
        { op: "sum", fieldId: "amount" },
        { op: "count" },
        { op: "max", fieldId: "amount" },
      ]);
      return (
        <TableValuesField
          view="table"
          values={values}
          table={tables[0]}
          onValue={() => undefined}
          onAdd={() => undefined}
          onRemove={(index) =>
            setValues((list) => list.filter((_, at) => at !== index))
          }
        />
      );
    }
    mounted = await mountI18n(<Values />);
    // The last of three: the one before takes its place.
    await click(byRole("button", "Remove value 3"));
    expect(document.activeElement).toBe(byRole("button", "Remove value 2"));
    // One left: every Remove goes, the focus to Add value.
    await click(byRole("button", "Remove value 1"));
    expect(queryByRole("button", "Remove value 1")).toBeNull();
    expect(document.activeElement).toBe(byRole("button", "Add value"));
  });

  it("groups by fields with a time grain on dates", async () => {
    mounted = await mountI18n(
      tableFieldsUi(
        widget(
          { groupBy: ["ordered_on"], groupByGrain: { ordered_on: "month" } },
          "bar",
        ),
      ),
    );
    expect(
      byRole(
        "radio",
        "Ordered on",
        byRole("radiogroup", "Group by"),
      ).getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      byRole("combobox", "Ordered on: one group per").textContent,
    ).toContain("Month");
  });

  it("reads its period from the reporting date unless it names another", async () => {
    mounted = await mountI18n(tableFieldsUi(widget()));
    expect(await names("Date for the period")).toEqual([
      "Reporting date: Ordered on",
      "Ordered on",
    ]);
    await mounted.unmount();
    // A table without a reporting date needs one for its period.
    const manual = widget({
      table: { ref: tables[2]!.id },
      values: [{ op: "sum", fieldId: "goal" }],
    });
    manual.options = { view: "value", limit: 20, period: "this_month" };
    mounted = await mountI18n(tableFieldsUi(manual));
    expect(await names("Date for the period")).toEqual(["No date field"]);
    expect(
      accessibleDescription(byRole("combobox", "Date for the period")),
    ).toContain(
      "Choose a date field: this table declares no reporting date for the period to read.",
    );
  });
});

describe("review of #1014", () => {
  it("offers a pinned version's own fields, not the latest output's", async () => {
    mounted = await mountI18n(
      tableFieldsUi(
        widget({ table: { ref: PREPARED }, values: [{ op: "count" }] }),
      ),
    );
    const latest = await choicesOf(byRole("combobox", "Field"));
    expect(latest.map((choice) => choice.name)).toEqual(["Rows", "Team"]);
    await mounted.unmount();
    mounted = await mountI18n(
      tableFieldsUi(
        widget({
          table: { ref: PREPARED, version: 1 },
          values: [{ op: "sum", fieldId: "amount" }],
        }),
      ),
    );
    // Numbers first (#959).
    expect(await names("Field")).toEqual(["Rows", "Amount", "Team"]);
    expect(byRole("combobox", "Field").textContent).toContain("Amount");
    // Grouping offers it too.
    expect(
      allByRole("checkbox", undefined, byRole("group", "Split by")).map(
        accessibleName,
      ),
    ).toContain("Amount");
  });

  it("offers JSON fields, which only count", async () => {
    mounted = await mountI18n(
      tableFieldsUi(widget({ values: [{ op: "count", fieldId: "raw" }] })),
    );
    expect(await names("Field")).toContain("Raw");
    expect(await names("Aggregation")).toEqual(["Count"]);
  });

  it("keeps a grouped field the table lost, to be removed", async () => {
    mounted = await mountI18n(
      tableFieldsUi(widget({ groupBy: ["gone"] }, "table")),
    );
    expect(
      byRole("checkbox", "gone (not in the table)").getAttribute(
        "aria-checked",
      ),
    ).toBe("true");
    await mounted.unmount();
    mounted = await mountI18n(
      tableFieldsUi(widget({ groupBy: ["gone"] }, "table")),
      "de",
    );
    expect(
      queryByRole("checkbox", "gone (nicht in der Tabelle)"),
    ).not.toBeNull();
  });
});
