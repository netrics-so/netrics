/**
 * The filter value helpers' copies (the filter bar itself is
 * components/filters/dashboard-filter-bar.tsx since stage 5, Task 18,
 * where its range labels in locale dates, #619, are tested).
 */
import { describe, expect, it } from "vitest";

import type { DashboardDataFilter } from "@netrics/domain";

import { filterValueText, hasValueLabels } from "./shared-filters";

describe("display names of chosen values (#947 review)", () => {
  it("looks them up for a model dimension, never for a table field", () => {
    expect(hasValueLabels({ modelId: W, dimensionId: "app" })).toBe(true);
    expect(hasValueLabels({ table: W, fieldId: "team" })).toBe(false);
  });
});

const W = "00000000-0000-4000-8000-000000000001";
const day: DashboardDataFilter = {
  id: "day",
  name: "Day",
  type: "date",
  mode: "range",
  mappings: [],
  defaultValue: null,
};

describe("filter chips show locale dates (#619)", () => {
  it("formats day and timestamp values, other values as they are", () => {
    expect(filterValueText(day, "2026-01-01", "de", "UTC")).toBe("01.01.2026");
    expect(filterValueText(day, "2026-01-01", "en", "UTC")).toBe("Jan 1, 2026");
    // A day is a calendar day, never converted to the viewer's zone (#749).
    for (const zone of ["Pacific/Auckland", "America/Los_Angeles"])
      expect(filterValueText(day, "2026-01-01", "en", zone)).toBe(
        "Jan 1, 2026",
      );
    expect(filterValueText({ type: "string" }, "2026-01-01", "de", "UTC")).toBe(
      "2026-01-01",
    );
  });
});
