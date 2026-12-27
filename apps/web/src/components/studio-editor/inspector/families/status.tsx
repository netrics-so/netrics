import { StatusDataFields, StatusStyleFields } from "../fields/status-fields";
import type { Family } from "./types";

/** A status board: its sources; Show age. */
export const STATUS: Family<"status"> = {
  first: "data",
  data: [
    {
      id: "sources",
      render: ({ widget, studio, updateOptions }) => (
        <StatusDataFields
          widget={widget}
          updateOptions={updateOptions}
          connections={studio.catalogs.connections}
        />
      ),
    },
  ],
  style: [
    {
      id: "showAge",
      render: ({ widget, updateOptions }) => (
        <StatusStyleFields widget={widget} updateOptions={updateOptions} />
      ),
    },
  ],
};
