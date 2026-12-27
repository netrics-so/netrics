import { ClockDataFields, ClockStyleFields } from "../fields/clock-fields";
import type { Family } from "./types";

/** A clock: its time zone (Content); hours, the date, the zone line. */
export const CLOCK: Family<"clock"> = {
  first: "content",
  data: [
    {
      id: "clock",
      render: ({ widget, studio, updateOptions }) => (
        <ClockDataFields
          widget={widget}
          timeZone={studio.timeZone}
          updateOptions={updateOptions}
        />
      ),
    },
  ],
  style: [
    {
      id: "clockStyle",
      render: ({ widget, updateOptions }) => (
        <ClockStyleFields widget={widget} updateOptions={updateOptions} />
      ),
    },
  ],
};
