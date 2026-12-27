import { exclusionsGroup } from "./filter-exclusions";
import { bindingGroup, groupingGroup } from "./metric-groups";
import type { Family } from "./types";

/**
 * A bar chart: the grouping after the binding; no Style of its own (the
 * tab says so).
 */
export const BAR: Family<"bar"> = {
  first: "data",
  data: [bindingGroup, groupingGroup, exclusionsGroup],
  style: [],
};
