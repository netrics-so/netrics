"use client";

import { FilterExclusions } from "../fields/filter-exclusions";
import type { FamilyContext, SharedGroup } from "./types";

/** The types that keep their exclusions as the widget's `filterExclusions`. */
type ExclusionType =
  "metric" | "line" | "bar" | "table" | "compare" | "gauge" | "review";

/*
 * Which dashboard filters apply to a widget, as the one group the data
 * families place in their Data tab (the metric family, compare, gauge
 * and review). A widget whose binding keeps its exclusions (a measure, a
 * rows, items or state widget) draws them inside its binding's fields,
 * where the binding can take them.
 */
export const exclusionsGroup: SharedGroup<
  Pick<FamilyContext<ExclusionType>, "widget" | "studio" | "dispatch">
> = {
  id: "exclusions",
  render: ({ widget, studio, dispatch }) => (
    <FilterExclusions
      filters={studio.draft.settings.dataFilters ?? []}
      exclusions={widget.filterExclusions ?? []}
      onChange={(filterExclusions, step) =>
        dispatch({
          type: "updateWidget",
          widgetId: widget.id,
          patch: { filterExclusions },
          ...(step ? { step } : {}),
        })
      }
    />
  ),
};
