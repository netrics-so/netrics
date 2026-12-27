import { exclusionsGroup } from "./filter-exclusions";
import { bindingGroup, metricStyleGroup } from "./metric-groups";
import type { Family } from "./types";

/** A line chart: as a metric (the metric family's groups). */
export const LINE: Family<"line"> = {
  first: "data",
  data: [bindingGroup, exclusionsGroup],
  style: [metricStyleGroup],
};
