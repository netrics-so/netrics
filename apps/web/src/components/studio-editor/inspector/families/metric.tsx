import { exclusionsGroup } from "./filter-exclusions";
import { bindingGroup, metricStyleGroup } from "./metric-groups";
import type { Family } from "./types";

/** A metric: the binding with its filters, the exclusions; the switches. */
export const METRIC: Family<"metric"> = {
  first: "data",
  data: [bindingGroup, exclusionsGroup],
  style: [metricStyleGroup],
};
