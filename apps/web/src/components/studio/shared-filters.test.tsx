/**
 * The filter value helpers exist once: this file hands on lib/filter-values.ts's
 * functions, whose cases (#947 review, #619, #749) are in
 * lib/filter-values.test.ts. The filter bar itself is
 * components/filters/dashboard-filter-bar.tsx since stage 5, where its range
 * labels in locale dates (#619) are tested.
 */
import { describe, expect, it } from "vitest";

import * as lib from "@/lib/filter-values";

import * as shared from "./shared-filters";

describe("shared-filters", () => {
  it("holds no copy of the filter value helpers", () => {
    expect(shared.hasValueLabels).toBe(lib.hasValueLabels);
    expect(shared.filterValueText).toBe(lib.filterValueText);
  });
});
