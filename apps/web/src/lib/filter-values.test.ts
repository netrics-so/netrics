import { describe, expect, it } from "vitest";

import type { DashboardDataFilter } from "@netrics/domain";

import { filterValueText, hasValueLabels } from "./filter-values";

const W = "00000000-0000-4000-8000-000000000001";

const day: DashboardDataFilter = {
  id: "day",
  name: "Day",
  type: "date",
  mode: "range",
  mappings: [],
  defaultValue: null,
};

/** ICU puts a narrow no-break space before "AM"/"PM": compared as a space. */
const spaced = (text: string) => text.replace(/\s/g, " ");

describe("hasValueLabels (#947 review)", () => {
  it("looks display names up for a model dimension, never for a table field", () => {
    expect(hasValueLabels({ modelId: W, dimensionId: "app" })).toBe(true);
    expect(hasValueLabels({ table: W, fieldId: "team" })).toBe(false);
  });
});

describe("filterValueText (#619)", () => {
  it("shows a day in the locale's format, the same day in every zone (#749)", () => {
    expect(filterValueText(day, "2026-01-01", "de", "UTC")).toBe("01.01.2026");
    expect(filterValueText(day, "2026-01-01", "en", "UTC")).toBe("Jan 1, 2026");
    for (const zone of ["Pacific/Auckland", "America/Los_Angeles"])
      expect(filterValueText(day, "2026-01-01", "en", zone)).toBe(
        "Jan 1, 2026",
      );
  });

  it("shows a timestamp in the viewer's zone, not in UTC (#749)", () => {
    const at = "2026-01-01T12:30:00Z";
    expect(
      spaced(filterValueText({ type: "timestamp" }, at, "en", "UTC")),
    ).toBe("Jan 1, 2026, 12:30 PM");
    expect(
      spaced(
        filterValueText({ type: "timestamp" }, at, "en", "Pacific/Auckland"),
      ),
    ).toBe("Jan 2, 2026, 1:30 AM");
    expect(
      filterValueText({ type: "timestamp" }, at, "de", "America/Los_Angeles"),
    ).toBe("01.01.2026, 04:30");
  });

  it("shows any other value as it is", () => {
    expect(filterValueText({ type: "string" }, "2026-01-01", "de", "UTC")).toBe(
      "2026-01-01",
    );
    expect(filterValueText({ type: "number" }, 42, "en", "UTC")).toBe("42");
  });
});
