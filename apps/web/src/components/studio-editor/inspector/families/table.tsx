import { TableStyleFields } from "../fields/metric-fields";
import { exclusionsGroup } from "./filter-exclusions";
import { bindingGroup, groupingGroup } from "./metric-groups";
import type { Family } from "./types";

/** A table: the grouping after the binding; the switches. */
export const TABLE: Family<"table"> = {
  first: "data",
  data: [bindingGroup, groupingGroup, exclusionsGroup],
  style: [
    {
      id: "style",
      render: ({ widget, updateOptions }) => (
        <TableStyleFields widget={widget} updateOptions={updateOptions} />
      ),
    },
  ],
};
