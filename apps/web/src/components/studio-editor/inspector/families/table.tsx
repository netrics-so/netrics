import { exclusionsGroup } from "./filter-exclusions";
import { bindingGroup, groupingGroup, metricStyleGroup } from "./metric-groups";
import type { Family } from "./types";

/** A table: the grouping after the binding; the switches. */
export const TABLE: Family<"table"> = {
  first: "data",
  data: [bindingGroup, groupingGroup, exclusionsGroup],
  style: [metricStyleGroup],
};
