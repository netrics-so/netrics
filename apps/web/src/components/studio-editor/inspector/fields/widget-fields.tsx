"use client";

import { Fragment, type ReactNode } from "react";

import type { WidgetType } from "@netrics/domain";

import type { DashboardWidget } from "@netrics/contracts";

import { useStudioModelContext } from "../../context/studio-model";
import { findMetric, type CompareWidget } from "@/lib/studio-inspector";
import { useT } from "@/lib/i18n/client";
import { isTableMeasureWidget } from "@/lib/studio-tables";
import type { DataWidget } from "@/lib/studio-widgets";

import { WIDGET_TABS, type FieldGroup } from "../widget-tabs";
import {
  CompareDataFields,
  CompareFormatFields,
  CompareSaveMeasure,
  CompareStyleFields,
} from "./compare-fields";
import { ClockDataFields, ClockStyleFields } from "./clock-fields";
import { CountdownDataFields, CountdownStyleFields } from "./countdown-fields";
import { WidgetExclusions } from "./filter-exclusions";
import { GaugeDataFields, GaugeStyleFields } from "./gauge-fields";
import {
  ImageWidgetDataFields,
  ImageWidgetStyleFields,
} from "./image-widget-fields";
import { MeasureFormats } from "./measure-formats";
import {
  MetricDataFields,
  MetricGrouping,
  MetricStyleFields,
} from "./metric-fields";
import {
  MeasureSourceField,
  ModelMeasureDataFields,
  modelPatch,
  tableEdit,
  type MeasureFieldsProps,
} from "./measure-source";
import { isModelMeasureWidget, patchForView, ViewField } from "./measure-view";
import {
  HideReview,
  ReviewFilterFields,
  ReviewSourceFields,
  ReviewStyleFields,
} from "./review-fields";
import { StatusDataFields, StatusStyleFields } from "./status-fields";
import {
  TableMeasureDataFields,
  TablePickScope,
  TableViewField,
  useTablePickOrNull,
} from "./table-source";
import { ItemsDataFields, ItemsStyleFields } from "./items-fields";
import { RowsFields } from "./rows-source";
import { StateDataFields, StateStyleFields } from "./state-fields";
import { TextDataFields, TextStyleFields } from "./text-fields";
import type { WidgetPanelProps } from "./widget-fields-props";

/*
 * The rebuilt families' fields (web UI redesign, stage 5, Tasks 14 to
 * 17): per type, what its Data and Style tabs draw on the package. Every
 * type is here since Task 17 (the old fields' `legacy-fields.tsx` went).
 */

/** A measure widget's fields' shared props, from the inspector's. */
function measureProps(
  props: WidgetPanelProps,
  slideId: string | null,
  onRetryTables: () => void,
): MeasureFieldsProps {
  return {
    models: props.models ?? [],
    tables: props.tables ?? [],
    tablesFailed: props.tablesFailed ?? false,
    onRetryTables,
    ...(props.connections ? { connections: props.connections } : {}),
    filters: props.dataFilters ?? [],
    dispatch: props.dispatch,
    workspaceId: props.workspaceId,
    slideId,
    ...(props.filterDraft !== undefined
      ? { filterDraft: props.filterDraft }
      : {}),
    onFilterDraftChange: props.onFilterDraftChange ?? (() => undefined),
  };
}

/**
 * Task 15: a measure's Data tab, bound to a model or to a table. The
 * Source stays in place when it switches between the two, so the focus
 * stays on it.
 */
function MeasureData({ props }: { props: WidgetPanelProps }) {
  const { slide, catalog, tableCatalog } = useStudioModelContext();
  const words = useT("studio.fields.measure");
  const pick = useTablePickOrNull();
  const { widget } = props;
  if (widget.type !== "measure") return null;
  const shared = measureProps(props, slide?.id ?? null, tableCatalog.retry);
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
        // rows, items and state widgets say it (final review B-I7).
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
          props.dispatch({
            type: "updateWidget",
            widgetId: widget.id,
            patch: modelPatch(widget.options, next),
          });
        }}
        onTable={(next) => {
          shared.onFilterDraftChange(undefined);
          if (pick) pick.pickTable(next);
          else
            props.dispatch(
              tableEdit(widget, next, shared.filters, shared.models),
            );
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

/** Task 15: a measure's View (a table-bound one's from its table). */
function MeasureView({ props }: { props: WidgetPanelProps }) {
  const { widget, dispatch } = props;
  if (isTableMeasureWidget(widget)) return <TableViewField widget={widget} />;
  if (!isModelMeasureWidget(widget)) return null;
  const model = props.models?.find(
    (entry) => entry.modelId === widget.binding.modelId,
  );
  return (
    <ViewField
      view={widget.options.view}
      onView={(view) =>
        dispatch({
          type: "updateWidget",
          widgetId: widget.id,
          patch: patchForView(widget, view, model, props.dataFilters),
        })
      }
    />
  );
}

/** Task 15: a measure's number formats, one per measure it shows. */
function MeasureFormatsGroup({ props }: { props: WidgetPanelProps }) {
  const { slide } = useStudioModelContext();
  const pick = useTablePickOrNull();
  const { widget } = props;
  if (widget.type !== "measure") return null;
  const model = isModelMeasureWidget(widget)
    ? props.models?.find((entry) => entry.modelId === widget.binding.modelId)
    : undefined;
  const measures = isModelMeasureWidget(widget)
    ? widget.binding.measureIds.flatMap(
        (id) => model?.measures.filter((measure) => measure.id === id) ?? [],
      )
    : (pick?.model?.measures ?? []);
  return (
    <MeasureFormats
      widgetId={widget.id}
      slideId={slide?.id ?? null}
      options={widget.options}
      measures={measures}
      {...(isTableMeasureWidget(widget)
        ? { values: widget.binding.values }
        : {})}
      dispatch={props.dispatch}
    />
  );
}

/** Task 14: the metric family's binding with its filters. */
function MetricData({ props }: { props: WidgetPanelProps }) {
  const widget = props.widget as DataWidget;
  return (
    <MetricDataFields
      widget={widget}
      metric={findMetric(props.metrics, widget)}
      metrics={props.metrics}
      workspaceId={props.workspaceId}
      currency={props.currency}
      connections={props.connections}
      dispatch={props.dispatch}
    />
  );
}

/** Task 14: a bar's or table's grouping. */
function Grouping({ props }: { props: WidgetPanelProps }) {
  const { slide } = useStudioModelContext();
  const { widget } = props;
  if (widget.type !== "bar" && widget.type !== "table") return null;
  return (
    <MetricGrouping
      widget={widget}
      metric={findMetric(props.metrics, widget as DataWidget)}
      workspaceId={props.workspaceId}
      slideId={slide?.id ?? null}
      dispatch={props.dispatch}
    />
  );
}

/** Task 16: a rows widget's Data tab. */
function RowsData({ props }: { props: WidgetPanelProps }) {
  const { slide, catalog, tableCatalog } = useStudioModelContext();
  const { widget } = props;
  if (widget.type !== "rows") return null;
  return (
    <RowsFields
      widget={widget}
      models={props.models ?? []}
      tables={props.tables ?? []}
      tablesFailed={props.tablesFailed ?? false}
      onRetryTables={tableCatalog.retry}
      modelsFailed={catalog.error}
      onRetryModels={catalog.retry}
      {...(props.connections ? { connections: props.connections } : {})}
      filters={props.dataFilters ?? []}
      dispatch={props.dispatch}
      workspaceId={props.workspaceId}
      slideId={slide?.id ?? null}
      {...(props.filterDraft !== undefined
        ? { filterDraft: props.filterDraft }
        : {})}
      onFilterDraftChange={props.onFilterDraftChange ?? (() => undefined)}
      {...(props.removed ? { removed: props.removed } : {})}
    />
  );
}

/**
 * Task 16: a rows widget's Style tab, which has nothing of its own: its
 * number formats are set per column on the Data tab, and it says so.
 */
function RowsStyleLine() {
  const t = useT("studio.fields.rows");
  return (
    <p className="m-0 text-[13px] leading-5 text-ink-muted">{t("styleHere")}</p>
  );
}

/** Task 16: a latest-items or state widget's Data tab. */
function ModelData({ props }: { props: WidgetPanelProps }) {
  const { catalog } = useStudioModelContext();
  const { widget } = props;
  const shared = {
    models: props.models ?? [],
    modelsFailed: catalog.error,
    onRetryModels: catalog.retry,
    filters: props.dataFilters ?? [],
    dispatch: props.dispatch,
    workspaceId: props.workspaceId,
  };
  if (widget.type === "items")
    return <ItemsDataFields widget={widget} {...shared} />;
  if (widget.type === "state")
    return <StateDataFields widget={widget} {...shared} />;
  return null;
}

/** Task 16: a latest-items or state widget's Style tab. */
function ModelStyle({ props }: { props: WidgetPanelProps }) {
  const { slide } = useStudioModelContext();
  const { widget, dispatch } = props;
  const slideId = slide?.id ?? null;
  if (widget.type === "items")
    return (
      <ItemsStyleFields widget={widget} slideId={slideId} dispatch={dispatch} />
    );
  if (widget.type === "state")
    return (
      <StateStyleFields widget={widget} slideId={slideId} dispatch={dispatch} />
    );
  return null;
}

type Of<T extends DashboardWidget["type"]> = Extract<
  DashboardWidget,
  { type: T }
>;

/** The metric family's groups (each type draws those its tabs list). */
const METRIC_FAMILY: Family = {
  binding: (props) => <MetricData key={props.widget.id} props={props} />,
  grouping: (props) => <Grouping key={props.widget.id} props={props} />,
  exclusions: (props) => (
    <WidgetExclusions key={props.widget.id} props={props} />
  ),
  style: (props) => (
    <MetricStyleFields
      key={props.widget.id}
      widget={props.widget as Of<"metric" | "line" | "bar" | "table">}
      dispatch={props.dispatch}
    />
  ),
};

/** A compare widget's groups. */
const COMPARE: Family = {
  compare: (props) => (
    <CompareDataFields
      key={props.widget.id}
      {...props}
      widget={props.widget as CompareWidget}
    />
  ),
  compareFormat: (props) => (
    <CompareFormatFields
      key={props.widget.id}
      {...props}
      widget={props.widget as CompareWidget}
    />
  ),
  exclusions: (props) => (
    <WidgetExclusions key={props.widget.id} props={props} />
  ),
  saveMeasure: (props) => (
    <CompareSaveMeasure {...props} widget={props.widget as CompareWidget} />
  ),
  compareChange: (props) => (
    <CompareStyleFields
      key={props.widget.id}
      {...props}
      widget={props.widget as CompareWidget}
    />
  ),
};

/** Task 17: a gauge's groups. */
const GAUGE: Family = {
  goal: (props) => (
    <GaugeDataFields
      key={props.widget.id}
      {...props}
      widget={props.widget as Of<"gauge">}
    />
  ),
  exclusions: (props) => (
    <WidgetExclusions key={props.widget.id} props={props} />
  ),
  style: (props) => (
    <GaugeStyleFields
      key={props.widget.id}
      widget={props.widget as Of<"gauge">}
      dispatch={props.dispatch}
    />
  ),
};

/** Task 17: a latest review's groups. */
const REVIEW: Family = {
  review: (props) => (
    <ReviewSourceFields
      key={props.widget.id}
      {...props}
      widget={props.widget as Of<"review">}
    />
  ),
  reviewFilters: (props) => (
    <ReviewFilterFields
      key={props.widget.id}
      widget={props.widget as Of<"review">}
      dispatch={props.dispatch}
    />
  ),
  hideReview: (props) => (
    <HideReview
      key={props.widget.id}
      {...props}
      widget={props.widget as Of<"review">}
    />
  ),
  exclusions: (props) => (
    <WidgetExclusions key={props.widget.id} props={props} />
  ),
  reviewStyle: (props) => (
    <ReviewStyleFields
      key={props.widget.id}
      widget={props.widget as Of<"review">}
      dispatch={props.dispatch}
    />
  ),
};

/** Task 17: a status board's groups. */
const STATUS: Family = {
  sources: (props) => (
    <StatusDataFields
      key={props.widget.id}
      {...props}
      widget={props.widget as Of<"status">}
    />
  ),
  showAge: (props) => (
    <StatusStyleFields
      key={props.widget.id}
      widget={props.widget as Of<"status">}
      dispatch={props.dispatch}
    />
  ),
};

/** Task 17: a text's groups. */
const TEXT: Family = {
  text: (props) => (
    <TextDataFields
      key={props.widget.id}
      widget={props.widget as Of<"text">}
      dispatch={props.dispatch}
    />
  ),
  textStyle: (props) => (
    <TextStyleFields
      key={props.widget.id}
      widget={props.widget as Of<"text">}
      dispatch={props.dispatch}
    />
  ),
};

/** Task 17: a clock's groups. */
const CLOCK: Family = {
  clock: (props) => (
    <ClockDataFields
      key={props.widget.id}
      {...props}
      widget={props.widget as Of<"clock">}
    />
  ),
  clockStyle: (props) => (
    <ClockStyleFields
      key={props.widget.id}
      widget={props.widget as Of<"clock">}
      dispatch={props.dispatch}
    />
  ),
};

/** Task 17: a countdown's groups. */
const COUNTDOWN: Family = {
  countdown: (props) => (
    <CountdownDataFields
      key={props.widget.id}
      {...props}
      widget={props.widget as Of<"countdown">}
    />
  ),
  countdownStyle: (props) => (
    <CountdownStyleFields
      key={props.widget.id}
      widget={props.widget as Of<"countdown">}
      dispatch={props.dispatch}
    />
  ),
};

/** Task 17: an image widget's groups. */
const IMAGE: Family = {
  image: (props) => (
    <ImageWidgetDataFields
      key={props.widget.id}
      widget={props.widget as Of<"image">}
      dispatch={props.dispatch}
    />
  ),
  imageStyle: (props) => (
    <ImageWidgetStyleFields
      key={props.widget.id}
      widget={props.widget as Of<"image">}
      dispatch={props.dispatch}
    />
  ),
};

/** A rebuilt family: what each of its field groups draws. */
type Family = Partial<
  Record<FieldGroup, (props: WidgetPanelProps) => ReactNode>
>;

const FAMILIES: Partial<Record<WidgetType, Family>> = {
  // Task 14: the metric family and compare.
  metric: METRIC_FAMILY,
  line: METRIC_FAMILY,
  bar: METRIC_FAMILY,
  table: METRIC_FAMILY,
  compare: COMPARE,
  // Task 17: gauge, review, status, text, clock, countdown and image.
  gauge: GAUGE,
  review: REVIEW,
  status: STATUS,
  text: TEXT,
  clock: CLOCK,
  countdown: COUNTDOWN,
  image: IMAGE,
  // Task 15: measures, bound to a model or to a table.
  measure: {
    measure: (props) => <MeasureData key={props.widget.id} props={props} />,
    view: (props) => <MeasureView key={props.widget.id} props={props} />,
    formats: (props) => (
      <MeasureFormatsGroup key={props.widget.id} props={props} />
    ),
  },
  // Task 16: rows, latest items and state; each draws its exclusions
  // inside its own fields, where its binding can take them.
  rows: {
    rows: (props) => <RowsData key={props.widget.id} props={props} />,
    rowsStyle: () => <RowsStyleLine />,
  },
  items: {
    items: (props) => <ModelData key={props.widget.id} props={props} />,
    itemsStyle: (props) => <ModelStyle key={props.widget.id} props={props} />,
  },
  state: {
    state: (props) => <ModelData key={props.widget.id} props={props} />,
    stateStyle: (props) => <ModelStyle key={props.widget.id} props={props} />,
  },
};

/** The rebuilt groups `WIDGET_TABS` puts in `tab` for `type`, in order. */
function groupsIn(type: WidgetType, tab: "data" | "style"): FieldGroup[] {
  const family = FAMILIES[type];
  return family
    ? WIDGET_TABS[type][tab].filter((group) => family[group] !== undefined)
    : [];
}

/** Whether `type` has rebuilt fields in `tab`. */
export function hasWidgetFields(
  type: WidgetType,
  tab: "data" | "style",
): boolean {
  return groupsIn(type, tab).length > 0;
}

/** The field groups `type`'s family draws (for the tab table's test). */
export function drawnGroups(type: WidgetType): FieldGroup[] {
  return Object.keys(FAMILIES[type] ?? {});
}

/**
 * A rebuilt family's fields for one tab: the groups the tab table puts
 * there, in its order (moving a group's name there moves the group).
 */
export function WidgetFields({
  tab,
  props,
}: {
  tab: "data" | "style";
  props: WidgetPanelProps;
}) {
  const family = FAMILIES[props.widget.type];
  return (
    <>
      {groupsIn(props.widget.type, tab).map((group) => (
        <Fragment key={group}>{family?.[group]?.(props)}</Fragment>
      ))}
    </>
  );
}

/**
 * What a rebuilt family's tabs share, read once around them (a
 * table-bound measure's table). The same tree for every widget, so a
 * type change never remounts the tabs.
 */
export function WidgetFieldsScope({
  props,
  children,
}: {
  props: WidgetPanelProps;
  children: ReactNode;
}) {
  return (
    <TablePickScope
      widget={props.widget}
      models={props.models ?? []}
      tables={props.tables ?? []}
      filters={props.dataFilters ?? []}
      dispatch={props.dispatch}
      workspaceId={props.workspaceId}
    >
      {children}
    </TablePickScope>
  );
}
