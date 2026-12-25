"use client";
import { isModelMeasureWidget, MeasureFields } from "./measure-fields";
import { ItemsFields } from "./items-fields";
import { RowsFields } from "./rows-fields";
import { StateFields } from "./state-fields";
import { TableMeasureFields } from "./table-measure-fields";
import { isTableMeasureWidget } from "@/lib/studio-tables";
import type { DashboardWidget } from "@netrics/contracts";
import { STUDIO_LIMITS, isDataWidgetType } from "@netrics/domain";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { reportInvalidFormat } from "@/components/data/format-editor";
import { useLocale, useT } from "@/lib/i18n/client";
import { widgetTypeName, type WidgetPatch } from "@/lib/studio-document";
import { findMetric, labelPreview } from "@/lib/studio-inspector";
import { fitCheck } from "@/lib/studio-fit-check";
import type { DataWidget } from "@/lib/studio-widgets";
import type { FormatPlacement } from "./studio-types";
import { useTypeChange } from "./inspector/use-type-change";
import { ClockStyleFields } from "./inspector/fields/clock-fields";
import {
  CompareDataFields,
  CompareStyleFields,
} from "./inspector/fields/compare-fields";
import { CountdownStyleFields } from "./inspector/fields/countdown-fields";
import { FilterExclusions } from "./inspector/fields/filter-exclusions";
import {
  GaugeDataFields,
  GaugeStyleFields,
} from "./inspector/fields/gauge-fields";
import { ImageWidgetStyleFields } from "./inspector/fields/image-widget-fields";
import {
  DataFields,
  MetricStyleFields,
} from "./inspector/fields/metric-fields";
import { ReviewDataFields } from "./inspector/fields/review-fields";
import { StatusStyleFields } from "./inspector/fields/status-fields";
import { TextStyleFields } from "./inspector/fields/text-fields";
import type { WidgetPanelProps } from "./inspector/fields/widget-fields-props";

/** The inspector's position line: in the edited format, else the primary. */
export function positionLine(
  widget: Pick<DashboardWidget, "x" | "y" | "w" | "h">,
  placement: FormatPlacement | undefined,
  t: WebTranslator<"studio.widgetPanel">,
): string {
  if (!placement) {
    return t("position", {
      column: widget.x + 1,
      row: widget.y + 1,
      w: widget.w,
      h: widget.h,
    });
  }
  if (placement.hidden) {
    return t("positionHidden", { ratio: placement.ratio });
  }
  const values = {
    ratio: placement.ratio,
    column: placement.x + 1,
    row: placement.y + 1,
    w: placement.w,
    h: placement.h,
  };
  return placement.pages > 1
    ? t("positionInFormatPage", {
        ...values,
        page: placement.page + 1,
        pages: placement.pages,
      })
    : t("positionInFormat", values);
}

export function WidgetPanel(props: WidgetPanelProps) {
  const { widget, metrics, dispatch } = props;
  const locale = useLocale();
  const t = useT("studio.widgetPanel");
  const common = useT("common");
  const update = (patch: WidgetPatch) =>
    dispatch({ type: "updateWidget", widgetId: widget.id, patch });
  const metric = isDataWidgetType(widget.type)
    ? findMetric(metrics, widget as DataWidget)
    : undefined;
  const preview = labelPreview(widget, metric, locale, props.fontScale ?? 1);

  return (
    <section className="inspector-section" aria-labelledby="inspector-widget">
      <div className="inspector-head">
        <h2 id="inspector-widget">{widgetTypeName(widget.type, locale)}</h2>
        <span className="inspector-head-meta">
          {positionLine(widget, props.placement, t)}
        </span>
      </div>
      <TypeField {...props} />

      <div className="field">
        <label htmlFor="widget-title">
          {preview ? t("titleOptional") : t("title")}
        </label>
        <input
          id="widget-title"
          type="text"
          value={widget.title ?? ""}
          maxLength={STUDIO_LIMITS.widgetTitleLength}
          placeholder={preview?.defaultLabel || undefined}
          aria-describedby={preview ? "widget-label-preview" : undefined}
          onChange={(event) =>
            update({
              title: event.target.value === "" ? null : event.target.value,
            })
          }
        />
        {preview ? (
          <>
            <p id="widget-label-preview" className="help label-preview">
              {t.rich("shownAs", {
                label: <strong key="label">{preview.label}</strong>,
              })}
            </p>
            {preview.warning ? (
              <p className="help contrast-warn" role="status">
                {preview.warning}
              </p>
            ) : null}
          </>
        ) : null}
      </div>

      {widget.type === "compare" ? (
        <CompareDataFields {...props} widget={widget} metric={metric} />
      ) : isDataWidgetType(widget.type) ? (
        <DataFields {...props} widget={widget as DataWidget} metric={metric} />
      ) : null}
      {widget.type === "gauge" ? (
        <GaugeDataFields {...props} widget={widget} />
      ) : null}
      {widget.type === "review" ? (
        <ReviewDataFields {...props} widget={widget} />
      ) : null}
      {isModelMeasureWidget(widget) ? (
        <MeasureFields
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
          dispatch={dispatch}
        />
      ) : isTableMeasureWidget(widget) ? (
        <TableMeasureFields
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
          dispatch={dispatch}
        />
      ) : widget.type === "items" ? (
        <ItemsFields
          key={widget.id}
          widget={widget}
          models={props.models ?? []}
          filters={props.dataFilters ?? []}
          workspaceId={props.workspaceId}
          dispatch={dispatch}
        />
      ) : widget.type === "rows" ? (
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
          dispatch={dispatch}
        />
      ) : widget.type === "state" ? (
        <StateFields
          key={widget.id}
          widget={widget}
          models={props.models ?? []}
          filters={props.dataFilters ?? []}
          workspaceId={props.workspaceId}
          dispatch={dispatch}
        />
      ) : isDataWidgetType(widget.type) ||
        widget.type === "gauge" ||
        widget.type === "review" ? (
        <FilterExclusions
          filters={props.dataFilters ?? []}
          exclusions={widget.filterExclusions ?? []}
          onChange={(filterExclusions) => update({ filterExclusions })}
        />
      ) : null}
      <StyleFields {...props} />

      <div className="actions inspector-actions">
        <button
          type="button"
          onClick={(event) => {
            // A partial currency code is no format yet (review of #1019).
            if (reportInvalidFormat(event.currentTarget.closest("section")))
              return;
            dispatch({ type: "selectWidget", widgetId: null });
          }}
        >
          {common("done")}
        </button>
        <button
          type="button"
          className="danger"
          onClick={() =>
            dispatch({ type: "deleteWidget", widgetId: widget.id })
          }
        >
          {t("delete")}
        </button>
      </div>
      <FitCheckNote {...props} label={preview?.label ?? ""} />
    </section>
  );
}

/** The fit check at the inspector's foot (design 3b). */
function FitCheckNote({
  widget,
  unreadable,
  fontScale,
  showHeader,
  timeZone,
  label,
}: WidgetPanelProps & { label: string }) {
  const locale = useLocale();
  const check = fitCheck({
    widget,
    label,
    unreadable,
    fontScale: fontScale ?? 1,
    showHeader: showHeader ?? true,
    locale,
    ...(timeZone ? { timeZone } : {}),
  });
  if (!check) return null;
  const icon = { fits: "✓", cut: "⚠", partial: "ℹ" }[check.state];
  return (
    <p
      className={`fit-check fit-check--${check.state}`}
      role={check.state === "fits" ? undefined : "status"}
    >
      <span aria-hidden="true">{icon}</span> {check.text}
    </p>
  );
}

function TypeField(props: WidgetPanelProps) {
  const { widget } = props;
  const locale = useLocale();
  const t = useT("studio.widgetPanel");
  const { options, blocked, changeType, sequence, dialog } =
    useTypeChange(props);
  return (
    <div className="field">
      {dialog}
      <label htmlFor="widget-type">{t("type")}</label>
      <select
        id="widget-type"
        value={widget.type}
        aria-describedby={blocked.length > 0 ? "widget-type-help" : undefined}
        onChange={(event) => {
          const option = options.find((o) => o.type === event.target.value);
          if (option && "widget" in option.made) void changeType(option.made);
          else sequence.next();
        }}
      >
        {options.map(({ type, made }) => (
          <option
            key={type}
            value={type}
            disabled={type !== widget.type && "reason" in made}
          >
            {widgetTypeName(type, locale)}
          </option>
        ))}
      </select>
      {blocked.length > 0 ? (
        <p id="widget-type-help" className="help">
          {blocked
            .map(
              (option) =>
                `${widgetTypeName(option.type, locale)}: ${"reason" in option.made ? option.made.reason : ""}`,
            )
            .join(" ")}
        </p>
      ) : (
        <p className="help">{t("typeHelp")}</p>
      )}
    </div>
  );
}

/** Each type's style fields, from the family's file. */
function StyleFields(props: WidgetPanelProps) {
  const { widget } = props;
  switch (widget.type) {
    case "metric":
    case "line":
    case "bar":
    case "table":
      return <MetricStyleFields {...props} widget={widget} />;
    case "gauge":
      return <GaugeStyleFields {...props} widget={widget} />;
    case "compare":
      return <CompareStyleFields {...props} widget={widget} />;
    case "status":
      return <StatusStyleFields {...props} widget={widget} />;
    case "text":
      return <TextStyleFields {...props} widget={widget} />;
    case "clock":
      return <ClockStyleFields {...props} widget={widget} />;
    case "countdown":
      return <CountdownStyleFields {...props} widget={widget} />;
    case "image":
      return <ImageWidgetStyleFields {...props} widget={widget} />;
  }
}
