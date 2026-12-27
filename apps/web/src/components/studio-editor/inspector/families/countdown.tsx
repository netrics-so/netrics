import {
  CountdownDataFields,
  CountdownStyleFields,
} from "../fields/countdown-fields";
import type { Family } from "./types";

/** A countdown: its target (Content); Show target and the text when reached. */
export const COUNTDOWN: Family<"countdown"> = {
  first: "content",
  data: [
    {
      id: "countdown",
      render: ({ widget, studio, updateOptions }) => (
        <CountdownDataFields
          widget={widget}
          timeZone={studio.timeZone}
          updateOptions={updateOptions}
        />
      ),
    },
  ],
  style: [
    {
      id: "countdownStyle",
      render: ({ widget, updateOptions }) => (
        <CountdownStyleFields widget={widget} updateOptions={updateOptions} />
      ),
    },
  ],
};
