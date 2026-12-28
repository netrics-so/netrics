import {
  CompareDataFields,
  CompareFormatFields,
  CompareSaveMeasure,
  CompareStyleFields,
} from "../fields/compare-fields";
import { studioCurrency } from "./context";
import { exclusionsGroup } from "./filter-exclusions";
import type { Family } from "./types";

/**
 * A compare widget: the two sides (or the measure binding), "Show as"
 * and the ratio label, the exclusions and "Save as measure" last in
 * Data; the change in Style.
 */
export const COMPARE: Family<"compare"> = {
  first: "data",
  data: [
    {
      id: "compare",
      render: ({ widget, studio, dispatch, removed }) => (
        <CompareDataFields
          widget={widget}
          dispatch={dispatch}
          removed={removed}
          metrics={studio.pickerMetrics}
          workspaceId={studio.workspaceId}
          models={studio.catalog.models}
          currency={studioCurrency(studio)}
          connections={studio.catalogs.connections}
        />
      ),
    },
    {
      id: "compareFormat",
      render: ({ widget, updateOptions }) => (
        <CompareFormatFields widget={widget} updateOptions={updateOptions} />
      ),
    },
    exclusionsGroup,
    {
      id: "saveMeasure",
      // Kept by the widget's sides, not by the widget: a Duplicate with
      // the same sides shares the flow (`CompareSaveMeasure`).
      keptAcrossWidgets: true,
      render: ({ widget, studio, dispatch }) => (
        <CompareSaveMeasure
          widget={widget}
          dispatch={dispatch}
          metrics={studio.pickerMetrics}
          workspaceId={studio.workspaceId}
          models={studio.catalog.models}
          canPublishData={studio.can.publishData}
          onRefreshModels={studio.catalog.retry}
        />
      ),
    },
  ],
  style: [
    {
      id: "compareChange",
      render: ({ widget, updateOptions }) => (
        <CompareStyleFields widget={widget} updateOptions={updateOptions} />
      ),
    },
  ],
};
