"use client";

import { useT } from "@/lib/i18n/client";
import { isTableMeasureWidget } from "@/lib/studio-tables";

import { MeasureFormats } from "../fields/measure-formats";
import {
  MeasureSourceField,
  ModelMeasureDataFields,
  modelPatch,
  tableEdit,
  type MeasureFieldsProps,
} from "../fields/measure-source";
import {
  isModelMeasureWidget,
  patchForView,
  ViewField,
} from "../fields/measure-view";
import {
  TableMeasureDataFields,
  TableViewField,
  useTablePickOrNull,
} from "../fields/table-source";
import { useFilterDraft } from "./use-filter-draft";
import type { Family, FamilyContext } from "./types";

type Ctx = FamilyContext<"measure">;

/** A measure's fields' shared props. */
function useMeasureProps({
  widget,
  slideId,
  studio,
  dispatch,
}: Ctx): MeasureFieldsProps & {
  onFilterDraftChange(value: string | undefined): void;
} {
  const { filterDraft, onFilterDraftChange } = useFilterDraft(
    widget,
    slideId,
    studio,
  );
  return {
    models: studio.catalog.models,
    tables: studio.tableCatalog.tables,
    tablesFailed: studio.tableCatalog.error,
    onRetryTables: studio.tableCatalog.retry,
    connections: studio.catalogs.connections,
    filters: studio.draft.settings.dataFilters ?? [],
    dispatch,
    workspaceId: studio.workspaceId,
    slideId,
    ...(filterDraft !== undefined ? { filterDraft } : {}),
    onFilterDraftChange,
  };
}

/**
 * A measure's Data tab, bound to a model or to a table. The Source stays
 * in place when it switches between the two, so the focus stays on it.
 */
function MeasureData({ ctx }: { ctx: Ctx }) {
  const { widget, studio, dispatch } = ctx;
  const { catalog, tableCatalog } = studio;
  const words = useT("studio.fields.measure");
  const pick = useTablePickOrNull();
  const shared = useMeasureProps(ctx);
  return (
    <>
      <MeasureSourceField
        current={widget.binding}
        models={shared.models}
        tables={shared.tables}
        {...(shared.connections ? { connections: shared.connections } : {})}
        tablesFailed={shared.tablesFailed}
        onRetryTables={tableCatalog.retry}
        // The published models not read: said with Try again, as the
        // rows, items and state widgets say it.
        modelsFailed={catalog.error ? words("modelsFailed") : null}
        onRetryModels={catalog.retry}
        notLoadedLabel={words("notLoaded")}
        onModel={(next) => {
          if (
            "modelId" in widget.binding &&
            widget.binding.modelId === next.modelId
          )
            return;
          shared.onFilterDraftChange(undefined);
          dispatch({
            type: "updateWidget",
            widgetId: widget.id,
            patch: modelPatch(widget.options, next),
          });
        }}
        onTable={(next) => {
          shared.onFilterDraftChange(undefined);
          if (pick) pick.pickTable(next);
          else dispatch(tableEdit(widget, next, shared.filters, shared.models));
        }}
      />
      {isModelMeasureWidget(widget) ? (
        <ModelMeasureDataFields widget={widget} {...shared} />
      ) : isTableMeasureWidget(widget) ? (
        <TableMeasureDataFields widget={widget} {...shared} />
      ) : null}
    </>
  );
}

/** A measure's View (a table-bound one's from its table). */
function MeasureView({ ctx }: { ctx: Ctx }) {
  const { widget, studio, dispatch } = ctx;
  if (isTableMeasureWidget(widget)) return <TableViewField widget={widget} />;
  if (!isModelMeasureWidget(widget)) return null;
  const model = studio.catalog.models.find(
    (entry) => entry.modelId === widget.binding.modelId,
  );
  return (
    <ViewField
      view={widget.options.view}
      onView={(view) =>
        dispatch({
          type: "updateWidget",
          widgetId: widget.id,
          patch: patchForView(
            widget,
            view,
            model,
            studio.draft.settings.dataFilters ?? [],
          ),
        })
      }
    />
  );
}

/** A measure's number formats, one per measure it shows. */
function MeasureFormatsGroup({ ctx }: { ctx: Ctx }) {
  const { widget, studio, slideId, dispatch } = ctx;
  const pick = useTablePickOrNull();
  const model = isModelMeasureWidget(widget)
    ? studio.catalog.models.find(
        (entry) => entry.modelId === widget.binding.modelId,
      )
    : undefined;
  const measures = isModelMeasureWidget(widget)
    ? widget.binding.measureIds.flatMap(
        (id) => model?.measures.filter((measure) => measure.id === id) ?? [],
      )
    : (pick?.model?.measures ?? []);
  return (
    <MeasureFormats
      widgetId={widget.id}
      slideId={slideId}
      options={widget.options}
      measures={measures}
      {...(isTableMeasureWidget(widget)
        ? { values: widget.binding.values }
        : {})}
      dispatch={dispatch}
    />
  );
}

/**
 * A measure: its source and query, with the exclusions inside (its
 * binding keeps them); the View and the number formats in Style.
 */
export const MEASURE: Family<"measure"> = {
  first: "data",
  data: [{ id: "measure", render: (ctx) => <MeasureData ctx={ctx} /> }],
  style: [
    { id: "view", render: (ctx) => <MeasureView ctx={ctx} /> },
    { id: "formats", render: (ctx) => <MeasureFormatsGroup ctx={ctx} /> },
  ],
};
