"use client";
import type { PublishedModelCatalog } from "@netrics/contracts";
import {
  type DashboardDataFilter,
  type TableMeasureWidgetBinding,
} from "@netrics/domain";
import type { EditStep, StudioAction } from "@/lib/studio-document";
import {
  tableCatalogModel,
  tableWidgetPatch,
  type BindableTable,
  type TableMeasureWidget,
} from "@/lib/studio-tables";

import { tableEditAction } from "./table/use-table-edit";
import {
  useBoundTable,
  type BoundTable,
  type BoundTableSource,
} from "./table/use-bound-table";

type CatalogModel = PublishedModelCatalog["models"][number];

/** What `useTablePick` reads: the table measure widget's props. */
export type TablePickInput = BoundTableSource & {
  widget: TableMeasureWidget;
  models: readonly CatalogModel[];
  filters: DashboardDataFilter[];
  dispatch: (action: StudioAction) => void;
};

/** A table-bound measure's table and the edits made on it. */
export type TablePick = BoundTable & {
  binding: TableMeasureWidgetBinding;
  model: CatalogModel | undefined;
  /** Applies an edit; `touched` are the fields it chose again. */
  update(
    patch: Partial<TableMeasureWidgetBinding>,
    touched?: readonly string[],
    options?: TableMeasureWidget["options"],
    /** "typing": typed (a reason), its keystrokes join one step. */
    step?: EditStep,
  ): void;
  setFilters(dataFilters: DashboardDataFilter[]): void;
  /** Binds the widget to another table, with the mappings proposed. */
  pickTable(next: BindableTable): void;
};

/**
 * A table-bound measure widget's table (#947, ADR 0032): the table it
 * reads at its pinned version (`useBoundTable`), edits that keep or drop
 * the saved field types, the shared filters, and choosing another table
 * with the filter mappings proposed for it. For a widget not bound to a
 * table (null) it reads nothing and answers null; it is called either
 * way, so the hooks around it keep their order.
 */
export function useTablePick(input: TablePickInput): TablePick;
export function useTablePick(
  input: Omit<TablePickInput, "widget"> & { widget: TableMeasureWidget | null },
): TablePick | null;
export function useTablePick({
  widget,
  models,
  filters,
  dispatch,
  ...source
}: Omit<TablePickInput, "widget"> & {
  widget: TableMeasureWidget | null;
}): TablePick | null {
  const bound = useBoundTable(widget?.binding.table ?? null, source);
  if (!widget) return null;
  const binding = widget.binding;
  const { table } = bound;
  return {
    ...bound,
    binding,
    model: table ? tableCatalogModel(table, binding) : undefined,
    update: (patch, touched = [], options = widget.options, step) =>
      dispatch({
        type: "updateWidget",
        widgetId: widget.id,
        patch: tableWidgetPatch(
          widget,
          { ...binding, ...patch },
          table,
          filters,
          touched,
          options,
        ),
        ...(step ? { step } : {}),
      }),
    setFilters: (dataFilters) =>
      dispatch({ type: "updateSettings", patch: { dataFilters } }),
    // One edit, so one Undo takes the table and its mappings back (#1016).
    pickTable: (next) =>
      dispatch(tableEditAction(widget, next, filters, models)),
  };
}
