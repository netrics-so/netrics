"use client";

import { useT } from "@/lib/i18n/client";

import { RowsFields } from "../fields/rows-source";
import { useFilterDraft } from "./use-filter-draft";
import type { Family, FamilyContext } from "./types";

/** A rows widget's Data tab: its source, columns, filter and order. */
function RowsData({ ctx }: { ctx: FamilyContext<"rows"> }) {
  const { widget, studio, slideId, dispatch, removed } = ctx;
  const { catalog, tableCatalog } = studio;
  const { filterDraft, onFilterDraftChange } = useFilterDraft(
    widget,
    slideId,
    studio,
  );
  return (
    <RowsFields
      widget={widget}
      models={catalog.models}
      tables={tableCatalog.tables}
      tablesFailed={tableCatalog.error}
      onRetryTables={tableCatalog.retry}
      modelsFailed={catalog.error}
      onRetryModels={catalog.retry}
      connections={studio.catalogs.connections}
      filters={studio.draft.settings.dataFilters ?? []}
      env={studio.env}
      dispatch={dispatch}
      workspaceId={studio.workspaceId}
      slideId={slideId}
      {...(filterDraft !== undefined ? { filterDraft } : {})}
      onFilterDraftChange={onFilterDraftChange}
      removed={removed}
    />
  );
}

/**
 * A rows widget's Style tab, which has nothing of its own: its number
 * formats are set per column on the Data tab, and it says so.
 */
function RowsStyleLine() {
  const t = useT("studio.fields.rows");
  return (
    <p className="m-0 text-[13px] leading-5 text-ink-muted">{t("styleHere")}</p>
  );
}

/**
 * A rows widget: its source and columns, with the exclusions inside (its
 * binding keeps them); Style says where the number formats are.
 */
export const ROWS: Family<"rows"> = {
  first: "data",
  data: [{ id: "rows", render: (ctx) => <RowsData ctx={ctx} /> }],
  style: [{ id: "rowsStyle", render: () => <RowsStyleLine /> }],
};
