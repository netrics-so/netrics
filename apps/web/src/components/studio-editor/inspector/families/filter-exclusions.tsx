"use client";

import type { WidgetType } from "@netrics/domain";

import type { WidgetPatch } from "@/lib/studio-document";

import { FilterExclusions } from "../fields/filter-exclusions";
import type { FamilyContext, SharedGroup } from "./types";

/*
 * Which dashboard filters apply to a widget, as the one group the data
 * families place in their Data tab (the metric family, compare, gauge
 * and review). A widget whose binding keeps its exclusions (a measure, a
 * rows, items or state widget) draws them inside its binding's fields,
 * where the binding can take them; this group writes them there too
 * when it is given such a widget.
 */
export const exclusionsGroup: SharedGroup<
  Pick<FamilyContext<WidgetType>, "widget" | "studio" | "dispatch">
> = {
  id: "exclusions",
  render: ({ widget, studio, dispatch }) => {
    const filters = studio.draft.settings.dataFilters ?? [];
    if ("binding" in widget && "exclusions" in widget.binding) {
      const binding = widget.binding;
      return (
        <FilterExclusions
          filters={filters}
          exclusions={binding.exclusions}
          onChange={(exclusions) =>
            dispatch({
              type: "updateWidget",
              widgetId: widget.id,
              patch: { binding: { ...binding, exclusions } } as WidgetPatch,
            })
          }
        />
      );
    }
    return (
      <FilterExclusions
        filters={filters}
        exclusions={widget.filterExclusions ?? []}
        onChange={(filterExclusions) =>
          dispatch({
            type: "updateWidget",
            widgetId: widget.id,
            patch: { filterExclusions },
          })
        }
      />
    );
  },
};
