// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import type {
  DashboardDataFilter,
  DashboardFilterExclusion,
} from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import { accessibleDescription, byRole, queryByRole } from "@/test/roles";

import {
  choicesOf,
  DATASET,
  tableFieldsUi,
  tables,
  tableWidget as widget,
} from "./measure-fixtures";
import { MeasureExclusions, TableFilterMappings } from "./table-mappings";

// Moved from table-measure-fields.test.tsx (web UI redesign, stage 5,
// Task 15): shared filters on a table (#947, ADR 0032 §4), and which of
// them apply.

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

const filters: DashboardDataFilter[] = [
  {
    id: "country",
    name: "Country",
    type: "string",
    mode: "values",
    mappings: [{ table: DATASET.toUpperCase(), fieldId: "country" }],
    defaultValue: null,
  },
  {
    id: "day",
    name: "Day",
    type: "date",
    mode: "range",
    mappings: [],
    defaultValue: null,
  },
];

const mappings = (exclusions: { filterId: string }[] = [], given = filters) =>
  mountI18n(
    <TableFilterMappings
      table={tables[0]!}
      filters={given}
      exclusions={exclusions}
      onChange={() => {}}
    />,
  );

describe("shared filters on a table (#947, ADR 0032 §4)", () => {
  it("shows each filter's field, of its type, and flags unmapped ones", async () => {
    mounted = await mappings();
    const country = byRole("combobox", "Country");
    expect((await choicesOf(country)).map((choice) => choice.name)).toEqual([
      "Not mapped",
      "ID",
      "Country",
    ]);
    expect(country.textContent).toContain("Country");
    expect(country.getAttribute("aria-invalid")).not.toBe("true");
    const day = byRole("combobox", "Day");
    expect((await choicesOf(day)).map((choice) => choice.name)).toEqual([
      "Not mapped",
      "Ordered on",
    ]);
    expect(day.getAttribute("aria-invalid")).toBe("true");
    await mounted.unmount();
    // An exclusion is the other answer.
    mounted = await mappings([{ filterId: "day" }]);
    expect(byRole("combobox", "Day").getAttribute("aria-invalid")).not.toBe(
      "true",
    );
  });

  it("is part of the table fields, in both languages", async () => {
    mounted = await mountI18n(tableFieldsUi(widget(), { filters }));
    expect(queryByRole("group", "Shared filters on this table")).not.toBeNull();
    await mounted.unmount();
    mounted = await mountI18n(tableFieldsUi(widget(), { filters }), "de");
    expect(
      queryByRole("group", "Gemeinsame Filter auf dieser Tabelle"),
    ).not.toBeNull();
    await mounted.unmount();
    mounted = await mountI18n(tableFieldsUi(widget()));
    expect(queryByRole("group", "Shared filters on this table")).toBeNull();
  });

  it("shows a mapped field the table lost, so the mapping can be removed", async () => {
    mounted = await mappings(
      [],
      [
        {
          id: "region",
          name: "Region",
          type: "string",
          mode: "values",
          mappings: [{ table: DATASET, fieldId: "region" }],
          defaultValue: null,
        },
      ],
    );
    expect(byRole("combobox", "Region").textContent).toContain(
      "region (not in the table)",
    );
  });
});

describe("which shared filters apply", () => {
  it("a fixed scope cannot be turned off, and says why", async () => {
    mounted = await mountI18n(
      <MeasureExclusions
        filters={[
          { ...filters[0]!, fixedValue: { kind: "values", values: ["DE"] } },
        ]}
        exclusions={[]}
        onChange={() => {}}
      />,
    );
    const country = byRole("checkbox", "Country");
    expect(
      country.getAttribute("aria-disabled") ??
        country.getAttribute("data-disabled"),
    ).not.toBeNull();
    expect(accessibleDescription(country)).toContain(
      "A fixed scope always applies.",
    );
  });

  it("turns one off with a reason, and back on", async () => {
    let exclusions: DashboardFilterExclusion[] = [];
    mounted = await mountI18n(
      <MeasureExclusions
        filters={filters}
        exclusions={exclusions}
        onChange={(next) => (exclusions = next)}
      />,
    );
    const group = byRole("group", "Shared filter applicability");
    await click(byRole("checkbox", "Day", group));
    expect(exclusions).toEqual([
      {
        filterId: "day",
        reason: "Independent total; this filter does not apply.",
      },
    ]);
    await mounted.unmount();
    mounted = await mountI18n(
      <MeasureExclusions
        filters={filters}
        exclusions={exclusions}
        onChange={(next) => (exclusions = next)}
      />,
    );
    expect(queryByRole("textbox", "Why Day does not apply")).not.toBeNull();
    await click(byRole("checkbox", "Day"));
    expect(exclusions).toEqual([]);
  });
});
