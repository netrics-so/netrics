import { LineStyleFields } from "../fields/metric-fields";
import { exclusionsGroup } from "./filter-exclusions";
import { bindingGroup } from "./metric-groups";
import type { Family } from "./types";

/** A line chart: as a metric (the metric family's groups). */
export const LINE: Family<"line"> = {
  first: "data",
  data: [bindingGroup, exclusionsGroup],
  style: [
    {
      id: "style",
      render: ({ widget, updateOptions }) => (
        <LineStyleFields widget={widget} updateOptions={updateOptions} />
      ),
    },
  ],
};
