"use client";
import { useCallback } from "react";

import type {
  DashboardWidget,
  MetricPeriod,
  WorkspaceMetric,
} from "@netrics/contracts";
import { PERIODS, periodLabel } from "@netrics/domain";

import { compareMeasureSource } from "@/lib/compare-measure";
import { useLocale, useT } from "@/lib/i18n/client";
import type { StudioAction, WidgetPatch } from "@/lib/studio-document";
import {
  denominatorPatch,
  denominatorView,
  findMetric,
  type CompareWidget,
} from "@/lib/studio-inspector";

import {
  CompareMeasureBound,
  CompareMeasureSave,
} from "../../compare-measure-fields";
import { Check } from "./field-parts";
import { DataFields } from "./metric-fields";
import type { WidgetPanelProps } from "./widget-fields-props";

// A compare widget's fields (web UI redesign, stage 5, Task 13): moved unchanged from
// widget-panel.tsx.

// ---------------------------------------------------------------------------
// Data binding

/**
 * A compare widget's two binding blocks (ADR 0019 section 10): the
 * numerator with the shared period and display currency, then the
 * denominator, edited through `denominatorView` so the same fields serve
 * both sides.
 */
export function CompareDataFields(
  props: WidgetPanelProps & { widget: CompareWidget; metric?: WorkspaceMetric },
) {
  const { widget, metrics, dispatch } = props;
  const denominator = denominatorView(widget);
  const denominatorDispatch = useCallback(
    (action: StudioAction) => {
      if (action.type === "updateWidget") {
        dispatch({
          type: "updateWidget",
          widgetId: action.widgetId,
          patch: denominatorPatch(widget, action.patch),
        });
      } else {
        dispatch(action);
      }
    },
    [dispatch, widget],
  );
  const denominatorMetric = findMetric(metrics, denominator);
  const bindMeasure = (measure: CompareWidget["measure"]) =>
    dispatch({
      type: "updateWidget",
      widgetId: widget.id,
      patch: { measure } as WidgetPatch,
    });
  const refreshModels = props.onRefreshModels ?? noop;
  if (widget.measure) {
    // Bound (#507): the measures decide the numbers; the metrics are kept
    // for undoing the binding, and the widget keeps its own period.
    return (
      <>
        <CompareMeasureBound
          widget={{ ...widget, measure: widget.measure }}
          workspaceId={props.workspaceId}
          models={props.models ?? []}
          numerator={props.metric}
          denominator={denominatorMetric}
          onUnbind={() => bindMeasure(undefined)}
        />
        <PeriodField
          period={widget.period}
          onChange={(period) =>
            dispatch({
              type: "updateWidget",
              widgetId: widget.id,
              patch: { period },
            })
          }
        />
      </>
    );
  }
  return (
    <>
      <DataFields {...props} widget={widget} side="numerator" />
      <DataFields
        {...props}
        widget={denominator}
        metric={denominatorMetric}
        side="denominator"
        dispatch={denominatorDispatch}
      />
      <CompareMeasureSave
        // By the widget's sides, not its id: a new widget gets its id from
        // the server on save, and the typed name and preview stay.
        key={compareMeasureSource(widget)}
        widget={widget}
        numerator={props.metric}
        denominator={denominatorMetric}
        workspaceId={props.workspaceId}
        canPublish={props.canPublishData ?? false}
        models={props.models ?? []}
        onRefreshModels={refreshModels}
        onBind={(saved) => bindMeasure(saved.binding)}
      />
    </>
  );
}

const noop = () => undefined;

/** A bound compare widget's period, as the numerator's field sets it. */
function PeriodField({
  period,
  onChange,
}: {
  period: MetricPeriod;
  onChange: (period: MetricPeriod) => void;
}) {
  const locale = useLocale();
  const t = useT("studio.widgetPanel");
  return (
    <div className="field">
      <label htmlFor="widget-period">{t("period")}</label>
      <select
        id="widget-period"
        value={period}
        onChange={(event) => onChange(event.target.value as MetricPeriod)}
      >
        {PERIODS.map((option) => (
          <option key={option} value={option}>
            {periodLabel(option, locale)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function CompareStyleFields({
  widget,
  dispatch,
}: WidgetPanelProps & {
  widget: Extract<DashboardWidget, { type: "compare" }>;
}) {
  const t = useT("studio.widgetPanel");
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });

  switch (widget.type) {
    case "compare":
      return (
        <fieldset>
          <legend>{t("compare")}</legend>
          <div className="field">
            <label htmlFor="widget-compare-format">{t("format")}</label>
            <select
              id="widget-compare-format"
              value={widget.options.format}
              aria-describedby="widget-compare-format-help"
              onChange={(event) =>
                options({
                  format: event.target.value === "ratio" ? "ratio" : "percent",
                })
              }
            >
              <option value="percent">{t("formatPercent")}</option>
              <option value="ratio">{t("formatRatio")}</option>
            </select>
            <p id="widget-compare-format-help" className="help">
              {t("formatHelp")}
            </p>
          </div>
          <div className="field">
            <label htmlFor="widget-ratio-label">{t("ratioLabel")}</label>
            <input
              id="widget-ratio-label"
              type="text"
              maxLength={30}
              value={widget.options.ratioLabel ?? ""}
              placeholder={t("ratioLabelPlaceholder")}
              aria-describedby="widget-ratio-label-help"
              onChange={(event) =>
                options({
                  ratioLabel:
                    event.target.value.trim() === ""
                      ? null
                      : event.target.value,
                })
              }
            />
            <p id="widget-ratio-label-help" className="help">
              {t("ratioLabelHelp")}
            </p>
          </div>
          <Check
            checked={widget.options.showChange}
            onChange={(showChange) => options({ showChange })}
          >
            {t("compareChange")}
          </Check>
        </fieldset>
      );
  }
}
