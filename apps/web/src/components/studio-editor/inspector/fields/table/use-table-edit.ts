"use client";

import type { PublishedModelCatalog } from "@netrics/contracts";
import type { DashboardDataFilter } from "@netrics/domain";

import type { StudioAction } from "@/lib/studio-document";
import {
  optionsForTable,
  tableBindingFor,
  type BindableTable,
} from "@/lib/studio-tables";

import type { FamilyContext, WidgetOf } from "../../families/types";

type CatalogModel = PublishedModelCatalog["models"][number];

/**
 * The edit that binds a measure widget to the table `next` (#947), with
 * the shared filter mappings an exact dataset and field match proposes
 * (ADR 0032 §4): one edit, so one Undo takes both back (#1016).
 */
export function tableEditAction(
  widget: WidgetOf<"measure">,
  next: BindableTable,
  filters: DashboardDataFilter[],
  models: readonly CatalogModel[],
): StudioAction {
  const made = tableBindingFor(next, filters, models);
  return {
    type: "updateWidget",
    widgetId: widget.id,
    patch: {
      binding: made.binding,
      // No own period, nor its window or zone (#947).
      options: optionsForTable(widget.options),
    },
    ...(made.filters.some((filter, index) => filter !== filters[index])
      ? { dataFilters: made.filters }
      : {}),
  };
}

/**
 * Binds the measure to a table with the mappings proposed for it, from a
 * model or from another table alike: one dispatch.
 */
export function useTableEdit(
  ctx: Pick<FamilyContext<"measure">, "widget" | "dispatch" | "studio">,
): (table: BindableTable) => void {
  const { widget, dispatch, studio } = ctx;
  return (table) =>
    dispatch(
      tableEditAction(
        widget,
        table,
        studio.draft.settings.dataFilters ?? [],
        studio.catalog.models,
      ),
    );
}
