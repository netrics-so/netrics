// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import type {
  DashboardDataFilter,
  DashboardFilterExclusion,
} from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import { accessibleDescription, byRole, queryByRole } from "@/test/roles";

import { FilterExclusions } from "./filter-exclusions";

/*
 * Which dashboard filters apply to a widget (spec "Per type": "Dashboard
 * filters", a FieldGroup of Checkboxes; web UI redesign, stage 5, Task
 * 14). One component for every family that keeps exclusions: the metric
 * family, compare, gauge and review (`filterExclusions`), measures, rows,
 * items and state (`binding.exclusions`). The measure cases moved here
 * from table-mappings.test.tsx (Task 15's `MeasureExclusions`, merged
 * into this one).
 */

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
    mappings: [],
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

function exclusionsUi(
  exclusions: DashboardFilterExclusion[],
  onChange: (next: DashboardFilterExclusion[]) => void,
  given: DashboardDataFilter[] = filters,
  locale: "en" | "de" = "en",
) {
  return mountI18n(
    <FilterExclusions
      filters={given}
      exclusions={exclusions}
      onChange={onChange}
    />,
    locale,
  );
}

describe("which dashboard filters apply", () => {
  it("each dashboard filter is a checkbox; unticking excludes it", async () => {
    let exclusions: DashboardFilterExclusion[] = [];
    mounted = await exclusionsUi(exclusions, (next) => (exclusions = next));
    const group = byRole("group", "Shared filter applicability");
    expect(accessibleDescription(group)).toContain(
      "Turn a filter off only for an independent result",
    );
    const country = byRole("checkbox", "Country", group);
    const day = byRole("checkbox", "Day", group);
    expect(country.getAttribute("aria-checked")).toBe("true");
    expect(day.getAttribute("aria-checked")).toBe("true");
    await click(day);
    expect(exclusions).toEqual([
      {
        filterId: "day",
        reason: "Independent total; this filter does not apply.",
      },
    ]);
  });

  it("turns one off with a reason, and back on", async () => {
    let exclusions: DashboardFilterExclusion[] = [
      {
        filterId: "day",
        reason: "Independent total; this filter does not apply.",
      },
    ];
    mounted = await exclusionsUi(exclusions, (next) => (exclusions = next));
    const reason = byRole("textbox", "Why Day does not apply");
    expect((reason as HTMLInputElement).value).toBe(
      "Independent total; this filter does not apply.",
    );
    expect(byRole("checkbox", "Day").getAttribute("aria-checked")).toBe(
      "false",
    );
    await click(byRole("checkbox", "Day"));
    expect(exclusions).toEqual([]);
  });

  it("a fixed scope cannot be turned off, and says why", async () => {
    mounted = await exclusionsUi([], () => {}, [
      { ...filters[0]!, fixedValue: { kind: "values", values: ["DE"] } },
    ]);
    const country = byRole("checkbox", "Country");
    expect(
      country.getAttribute("aria-disabled") ??
        country.getAttribute("data-disabled"),
    ).not.toBeNull();
    expect(accessibleDescription(country)).toContain(
      "A fixed scope always applies.",
    );
  });

  it("says nothing without dashboard filters, and speaks German", async () => {
    mounted = await exclusionsUi([], () => {}, []);
    expect(queryByRole("group", "Shared filter applicability")).toBeNull();
    await mounted.unmount();
    mounted = await exclusionsUi([], () => {}, filters, "de");
    expect(
      queryByRole("group", "Anwendbarkeit gemeinsamer Filter"),
    ).not.toBeNull();
  });
});
