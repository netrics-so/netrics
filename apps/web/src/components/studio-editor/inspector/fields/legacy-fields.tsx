"use client";

import type { ReactNode } from "react";

import type { DashboardWidget } from "@netrics/contracts";
import type { WidgetType } from "@netrics/domain";

import { pinnedTableVersions } from "@/lib/dashboard-data-api";
import { findMetric } from "@/lib/studio-inspector";
import { isTableMeasureWidget } from "@/lib/studio-tables";
import type { DataWidget } from "@/lib/studio-widgets";

import { useStudio } from "../../context/studio-context";
import { useStudioModelContext } from "../../context/studio-model";
import { ItemsFields } from "../../items-fields";
import { isModelMeasureWidget, MeasureFields } from "../../measure-fields";
import { RowsFields } from "../../rows-fields";
import { SharedFilterEditor } from "../../shared-filters";
import { StateFields } from "../../state-fields";
import { TableMeasureFields } from "../../table-measure-fields";
import { DashboardSettingsPanel } from "../dashboard-settings";
import { ClockStyleFields } from "./clock-fields";
import { CompareDataFields, CompareStyleFields } from "./compare-fields";
import { CountdownStyleFields } from "./countdown-fields";
import { FilterExclusions } from "./filter-exclusions";
import { GaugeDataFields, GaugeStyleFields } from "./gauge-fields";
import { ImageWidgetStyleFields } from "./image-widget-fields";
import { DataFields, MetricStyleFields } from "./metric-fields";
import { ReviewDataFields } from "./review-fields";
import { StatusStyleFields } from "./status-fields";
import { TextStyleFields } from "./text-fields";
import type { WidgetPanelProps } from "./widget-fields-props";

/*
 * The old fields of the families not rebuilt yet (web UI redesign, stage
 * 5, Task 13; plan "Surface roots, task by task"): each inside the legacy
 * wrapper (`.studio-page` for the old tokens, `.studio` and
 * `.studio-inspector` for studio.css's field rules), so they keep their
 * look and work as before inside the rebuilt inspector's tabs. One entry
 * per family, grouped by the task that rebuilds it; that task deletes
 * only its own entry (a rebase keeps both sides), and Task 21 deletes the
 * empty file. Nothing rebuilt may sit inside the wrapper.
 */

/** The legacy wrapper around old field markup. */
function Legacy({ children }: { children: ReactNode }) {
  return (
    // studio.css makes `.studio-page` its parent's height and gives
    // `.studio-inspector` a padding and an edge of its own: here the
    // inspector's body lays it out.
    <div className="studio-page studio" style={{ height: "auto" }}>
      <div
        className="studio-inspector"
        style={{ padding: 0, border: 0, overflow: "visible" }}
      >
        {children}
      </div>
    </div>
  );
}

type Of<T extends WidgetType> = WidgetPanelProps & {
  widget: Extract<DashboardWidget, { type: T }>;
};

/** A family's old fields: its Data (or Content) part and its Style part. */
type LegacyEntry = {
  data?: (props: WidgetPanelProps) => ReactNode;
  style?: (props: WidgetPanelProps) => ReactNode;
};

/** Which shared filters apply: after a data widget's own fields. */
function exclusions(props: WidgetPanelProps) {
  const { widget, dispatch } = props;
  return (
    <FilterExclusions
      filters={props.dataFilters ?? []}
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
}

function metricData(props: WidgetPanelProps) {
  const widget = props.widget as DataWidget;
  return (
    <>
      <DataFields
        {...props}
        widget={widget}
        metric={findMetric(props.metrics, widget)}
      />
      {exclusions(props)}
    </>
  );
}

function metricStyle(props: WidgetPanelProps) {
  return (
    <MetricStyleFields
      {...(props as Of<"metric" | "line" | "bar" | "table">)}
    />
  );
}

/** The families' old fields, by type. */
export const LEGACY_FIELDS: Partial<Record<WidgetType, LegacyEntry>> = {
  // Task 14: the metric family and compare.
  metric: { data: metricData, style: metricStyle },
  line: { data: metricData, style: metricStyle },
  bar: { data: metricData, style: metricStyle },
  table: { data: metricData, style: metricStyle },
  compare: {
    data: (props) => {
      const widget = props.widget as Of<"compare">["widget"];
      return (
        <>
          <CompareDataFields
            {...props}
            widget={widget}
            metric={findMetric(props.metrics, widget)}
          />
          {exclusions(props)}
        </>
      );
    },
    style: (props) => <CompareStyleFields {...(props as Of<"compare">)} />,
  },
  // Task 15: measures, bound to a model or to a table.
  measure: {
    data: (props) => {
      const { widget } = props;
      const shared = {
        filterDraft: props.filterDraft,
        onFilterDraftChange: props.onFilterDraftChange,
        models: props.models ?? [],
        tables: props.tables ?? [],
        tablesFailed: props.tablesFailed ?? false,
        connections: props.connections,
        filters: props.dataFilters ?? [],
        workspaceId: props.workspaceId,
        dispatch: props.dispatch,
      };
      if (isModelMeasureWidget(widget))
        return <MeasureFields key={widget.id} widget={widget} {...shared} />;
      if (isTableMeasureWidget(widget))
        return (
          <TableMeasureFields key={widget.id} widget={widget} {...shared} />
        );
      return null;
    },
  },
  // Task 16: rows, items and state.
  rows: {
    data: (props) => {
      const widget = props.widget as Of<"rows">["widget"];
      return (
        <RowsFields
          key={widget.id}
          widget={widget}
          filterDraft={props.filterDraft}
          onFilterDraftChange={props.onFilterDraftChange}
          models={props.models ?? []}
          tables={props.tables ?? []}
          tablesFailed={props.tablesFailed ?? false}
          connections={props.connections}
          filters={props.dataFilters ?? []}
          workspaceId={props.workspaceId}
          dispatch={props.dispatch}
        />
      );
    },
  },
  items: {
    data: (props) => {
      const widget = props.widget as Of<"items">["widget"];
      return (
        <ItemsFields
          key={widget.id}
          widget={widget}
          models={props.models ?? []}
          filters={props.dataFilters ?? []}
          workspaceId={props.workspaceId}
          dispatch={props.dispatch}
        />
      );
    },
  },
  state: {
    data: (props) => {
      const widget = props.widget as Of<"state">["widget"];
      return (
        <StateFields
          key={widget.id}
          widget={widget}
          models={props.models ?? []}
          filters={props.dataFilters ?? []}
          workspaceId={props.workspaceId}
          dispatch={props.dispatch}
        />
      );
    },
  },
  // Task 17: gauge, review, status, text, clock, countdown and image.
  gauge: {
    data: (props) => (
      <>
        <GaugeDataFields {...(props as Of<"gauge">)} />
        {exclusions(props)}
      </>
    ),
    style: (props) => <GaugeStyleFields {...(props as Of<"gauge">)} />,
  },
  review: {
    data: (props) => (
      <>
        <ReviewDataFields
          {...props}
          widget={props.widget as Of<"review">["widget"]}
        />
        {exclusions(props)}
      </>
    ),
  },
  status: {
    data: (props) => <StatusStyleFields {...(props as Of<"status">)} />,
  },
  text: { data: (props) => <TextStyleFields {...(props as Of<"text">)} /> },
  clock: { data: (props) => <ClockStyleFields {...(props as Of<"clock">)} /> },
  countdown: {
    data: (props) => <CountdownStyleFields {...(props as Of<"countdown">)} />,
  },
  image: {
    data: (props) => <ImageWidgetStyleFields {...(props as Of<"image">)} />,
  },
};

/**
 * A family's old fields for one tab, inside the legacy wrapper; null when
 * the family has been rebuilt or has nothing in that tab.
 */
export function LegacyFields({
  tab,
  props,
}: {
  tab: "data" | "style";
  props: WidgetPanelProps;
}) {
  const render = LEGACY_FIELDS[props.widget.type]?.[tab];
  if (!render) return null;
  return <Legacy>{render(props)}</Legacy>;
}

/** Whether the widget's family has old fields in `tab`. */
export function hasLegacyFields(type: WidgetType, tab: "data" | "style") {
  return LEGACY_FIELDS[type]?.[tab] !== undefined;
}

// Task 18: the slide inspector's Filters and Dashboard tabs.

/** The Filters tab: today's shared filter editor. */
export function LegacyFiltersTab() {
  const { workspaceId } = useStudio();
  const { draft, catalog, documentTables, dispatch, setFilterValues } =
    useStudioModelContext();
  return (
    <Legacy>
      <SharedFilterEditor
        workspaceId={workspaceId}
        valuesFrom={{ versions: pinnedTableVersions(draft.slides) }}
        filters={draft.settings.dataFilters ?? []}
        models={catalog.models}
        tables={documentTables}
        onChange={(dataFilters) => {
          setFilterValues({});
          dispatch({ type: "updateSettings", patch: { dataFilters } });
        }}
      />
    </Legacy>
  );
}

/** The Dashboard tab: today's dashboard settings. */
export function LegacyDashboardTab() {
  const { workspaceId, catalogs } = useStudio();
  const { draft, baseTheme, projects, pickable, dispatch, onUploadImage } =
    useStudioModelContext();
  return (
    <Legacy>
      <DashboardSettingsPanel
        document={draft}
        themes={catalogs.themes}
        baseTokens={baseTheme.tokens}
        projects={projects}
        images={pickable}
        themesHref={`/workspaces/${workspaceId}/settings/themes`}
        dispatch={dispatch}
        onUploadImage={onUploadImage}
      />
    </Legacy>
  );
}
