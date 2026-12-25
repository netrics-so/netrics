"use client";
import type { PublishedModelCatalog } from "@netrics/contracts";
import {
  type DashboardDataFilter,
  type TableMeasureWidgetBinding,
} from "@netrics/domain";
import {
  pinStatus,
  usePreparationVersions,
  type PreparationVersion,
} from "@/lib/use-preparation-versions";
import type { StudioAction } from "@/lib/studio-document";
import {
  findTable,
  optionsForTable,
  tableAtVersion,
  tableBindingFor,
  tableCatalogModel,
  tablePreparationId,
  tableWidgetPatch,
  type BindableTable,
  type TableMeasureWidget,
} from "@/lib/studio-tables";

type CatalogModel = PublishedModelCatalog["models"][number];

/** What `useTablePick` reads: the table measure widget's props. */
export interface TablePickInput {
  widget: TableMeasureWidget;
  models: readonly CatalogModel[];
  tables: readonly BindableTable[];
  filters: DashboardDataFilter[];
  dispatch: (action: StudioAction) => void;
  workspaceId: string;
  /** Published versions, for tests; otherwise loaded. */
  versions?: PreparationVersion[];
}

/**
 * A table-bound measure widget's table (#947, ADR 0032): the table it
 * reads at its pinned version (whose fields may differ from the latest
 * output's), edits that keep or drop the saved field types, the shared
 * filters, and choosing another table with the filter mappings proposed
 * for it.
 */
export function useTablePick({
  widget,
  models,
  tables,
  filters,
  dispatch,
  workspaceId,
  versions: givenVersions,
}: TablePickInput) {
  const binding = widget.binding;
  const listed = findTable(tables, binding.table.ref);
  // From the saved ref: a pinned output a later version removed is listed
  // nowhere, but its pinned version still has it (#947 review).
  const preparationId = tablePreparationId(binding.table.ref);
  const output = binding.table.ref.split(":").slice(2).join(":");
  const loaded = usePreparationVersions(
    workspaceId,
    givenVersions ? undefined : preparationId,
    binding.table.version,
  );
  const versions = givenVersions ?? loaded.versions;
  const pin = givenVersions
    ? pinStatus({
        pinned: binding.table.version,
        versions: givenVersions,
        next: null,
        failed: false,
      })
    : loaded.pin;
  // A pinned version reads that version's output, whose fields may differ
  // from the latest one's (#947 review): values, grouping, the filter and
  // the mappings offer those. Until they are known nothing falls back to
  // the latest output's fields.
  const pinned =
    binding.table.version === undefined
      ? undefined
      : versions?.find((entry) => entry.version === binding.table.version);
  const base: BindableTable | undefined =
    listed ??
    (preparationId !== undefined && pinned
      ? {
          id: binding.table.ref,
          name: output,
          kind: "prepared",
          fields: [],
          generationId: null,
          rowCount: null,
          schemaVersion: pinned.version,
          aggregated: false,
          expiresAt: null,
          connectionId: null,
        }
      : undefined);
  const table =
    pin === "none"
      ? listed
      : pin === "ready" && base
        ? tableAtVersion(base, pinned)
        : undefined;
  const unresolved = pin === "loading" || pin === "failed";
  const model = table ? tableCatalogModel(table, binding) : undefined;
  /** Applies an edit; `touched` are the fields it chose again. */
  const update = (
    patch: Partial<TableMeasureWidgetBinding>,
    touched: readonly string[] = [],
    options = widget.options,
  ) =>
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
    });
  const setFilters = (dataFilters: DashboardDataFilter[]) =>
    dispatch({ type: "updateSettings", patch: { dataFilters } });
  /**
   * Binds the widget to `next`, with the mappings proposed for it: one
   * edit, so one Undo takes both back (#1016).
   */
  const pickTable = (next: BindableTable) => {
    const made = tableBindingFor(next, filters, models);
    const proposed = made.filters.some(
      (filter, index) => filter !== filters[index],
    );
    dispatch({
      type: "updateWidget",
      widgetId: widget.id,
      patch: {
        binding: made.binding,
        options: optionsForTable(widget.options),
      },
      ...(proposed ? { dataFilters: made.filters } : {}),
    });
  };
  return {
    binding,
    listed,
    preparationId,
    output,
    loaded,
    versions,
    pin,
    pinned,
    table,
    unresolved,
    model,
    update,
    setFilters,
    pickTable,
  };
}
