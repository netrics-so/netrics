import { GaugeDataFields, GaugeStyleFields } from "../fields/gauge-fields";
import { studioCurrency } from "./context";
import { exclusionsGroup } from "./filter-exclusions";
import type { Family } from "./types";

/** A gauge: its goal and the exclusions; Show time left. */
export const GAUGE: Family<"gauge"> = {
  first: "data",
  data: [
    {
      id: "goal",
      render: ({ widget, studio }) => (
        <GaugeDataFields
          widget={widget}
          metrics={studio.pickerMetrics}
          currency={studioCurrency(studio)}
        />
      ),
    },
    exclusionsGroup,
  ],
  style: [
    {
      id: "style",
      render: ({ widget, updateOptions }) => (
        <GaugeStyleFields widget={widget} updateOptions={updateOptions} />
      ),
    },
  ],
};
