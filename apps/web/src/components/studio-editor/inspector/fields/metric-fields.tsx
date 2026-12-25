"use client";
import { useEffect, useState } from "react";

import type {
  DashboardWidget,
  MetricAggregation,
  MetricPeriod,
  WorkspaceMetric,
} from "@netrics/contracts";
import {
  DEFAULT_RESOURCE_NOUN,
  RESOURCE_DIMENSION,
  GOAL_PERIODS,
  PERIODS,
  isGoalAggregation,
  aggregationName,
  allResourcesName,
  periodLabel,
} from "@netrics/domain";

import { metricPickerLabel } from "@/lib/format-metric";
import { goalMetrics } from "@/lib/goals";
import { useLocale, useT } from "@/lib/i18n/client";
import type { WidgetPatch } from "@/lib/studio-document";
import {
  bindMetricPatch,
  connectionsForType,
  currencyChoiceOf,
  currencyPatch,
  dimensionLabel,
  dimensionPatch,
  filterDimensions,
  groupByOptions,
  groupByPatch,
  metricIdOf,
  metricsForType,
  resourcePatch,
  scopePatch,
} from "@/lib/studio-inspector";
import type { DataWidget } from "@/lib/studio-widgets";
import {
  choiceValue,
  currencyOptionLabel,
  effectiveChoice,
  needsCurrency,
  workspaceChoiceLabel,
} from "@/lib/tile-currency";
import {
  allResourcesOption,
  offersResourceChoice,
  resourceFieldLabel,
  resourceOptionLabel,
} from "@/lib/tile-resource";

import {
  CatalogLoadError,
  useCatalogLoadError,
} from "../../context/studio-context";
import { Check } from "./field-parts";
import {
  useCurrencies,
  useDimensionValues,
  useResources,
} from "./use-metric-choices";
import type { WidgetPanelProps } from "./widget-fields-props";

// The metric family's fields: metric, line, bar and table (web UI redesign, stage 5, Task 13): moved unchanged from
// widget-panel.tsx.

/**
 * The metric binding of a data widget. Exported for the goal form
 * (ADR 0019 §4), which binds a goal with the same picker: with `goal`, only
 * metrics, periods and aggregations a goal can have are offered, and an
 * amount needs one fixed currency.
 */
export function DataFields({
  widget,
  metric,
  metrics,
  workspaceId,
  currency,
  dispatch,
  goal = false,
  side,
}: Pick<
  WidgetPanelProps,
  "metrics" | "workspaceId" | "currency" | "dispatch"
> & {
  widget: DataWidget;
  metric?: WorkspaceMetric | undefined;
  goal?: boolean;
  /** A compare widget's side; its fields get ids of their own. */
  side?: "numerator" | "denominator" | undefined;
}) {
  const locale = useLocale();
  const t = useT("studio.widgetPanel");
  const id = (name: string) =>
    side === "denominator" ? `widget-denominator-${name}` : `widget-${name}`;
  const update = (patch: WidgetPatch) =>
    dispatch({ type: "updateWidget", widgetId: widget.id, patch });
  const updateOptions = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });

  const candidates = goal
    ? goalMetrics(metricsForType(metrics, widget.type))
    : metricsForType(metrics, widget.type);
  const connections = goal
    ? connectionsForType(candidates, widget.type)
    : connectionsForType(metrics, widget.type);
  const ofConnection = candidates.filter(
    (candidate) => candidate.connectionId === widget.connectionId,
  );
  // Keep a metric that is no longer listed visible rather than switching it.
  const missing = !metric || !ofConnection.includes(metric);

  function bind(next: WorkspaceMetric | undefined) {
    if (!next) return;
    const patch = bindMetricPatch(widget, next);
    if (patch) update(patch);
  }

  const resources = useResources(workspaceId, metric);
  const noun = resources.noun ?? DEFAULT_RESOURCE_NOUN;
  // A widget of all resources is named by their scope ("Downloads · All
  // apps") on the canvas as soon as the resources are known.
  const scope = scopePatch(
    widget,
    resources.resources?.length ?? null,
    resources.noun,
    locale,
  );
  const scopeKey = scope ? JSON.stringify(scope) : "";
  useEffect(() => {
    if (scopeKey) {
      dispatch({
        type: "updateWidget",
        widgetId: widget.id,
        patch: JSON.parse(scopeKey) as WidgetPatch,
      });
    }
  }, [scopeKey, widget.id, dispatch]);
  const resourceId = widget.dimensions[RESOURCE_DIMENSION] ?? null;
  const groupedByResource =
    (widget.type === "bar" || widget.type === "table") &&
    widget.options.groupBy === RESOURCE_DIMENSION;

  const perCurrency = needsCurrency(metric);
  const currencies = useCurrencies(
    workspaceId,
    metric,
    widget.period,
    resourceId,
  );
  const conversion = currency ?? { displayCurrency: null, convertible: [] };
  // The conversion options could not be loaded (spec "States"): the
  // workspace option still names the display currency, and a widget
  // converted into a currency keeps showing it until the list is back.
  const conversionUnknown = useCatalogLoadError("currency") !== null;
  const workspaceCurrency =
    conversion.convertible.length > 0 || conversionUnknown
      ? conversion.displayCurrency
      : null;
  const saved = currencyChoiceOf(widget);
  const keptConversion =
    conversionUnknown && saved.kind === "convert" ? saved : null;
  // A saved choice stays selectable while its options load; a goal keeps
  // its currency even in a period without amounts in it yet.
  const choice =
    goal || currencies.totals === null || keptConversion
      ? saved
      : effectiveChoice(
          choiceValue(saved),
          currencies.totals,
          conversion.convertible,
        );

  return (
    <>
      <fieldset>
        <legend>{side ? t(side) : t("data")}</legend>
        <div className="field">
          <label htmlFor={id("connection")}>{t("connection")}</label>
          <span className="field-swatch-row">
            <span className="field-swatch" aria-hidden="true" />
            <select
              id={id("connection")}
              value={widget.connectionId}
              onChange={(event) =>
                bind(
                  candidates.find(
                    (candidate) =>
                      candidate.connectionId === event.target.value,
                  ),
                )
              }
            >
              {connections.some((c) => c.id === widget.connectionId) ? null : (
                <option value={widget.connectionId}>
                  {metric?.connectionName ?? t("removedConnection")}
                </option>
              )}
              {connections.map((connection) => (
                <option key={connection.id} value={connection.id}>
                  {connection.name}
                </option>
              ))}
            </select>
          </span>
        </div>
        <div className="field">
          <label htmlFor={id("metric")}>{t("metric")}</label>
          <select
            id={id("metric")}
            value={`${widget.connectionId}|${widget.metricKey}`}
            onChange={(event) =>
              bind(
                ofConnection.find(
                  (candidate) => metricIdOf(candidate) === event.target.value,
                ),
              )
            }
          >
            {missing ? (
              <option value={`${widget.connectionId}|${widget.metricKey}`}>
                {t("notAvailable", {
                  name: metric
                    ? metricPickerLabel(metric, locale)
                    : widget.metricKey,
                })}
              </option>
            ) : null}
            {ofConnection.map((candidate) => (
              <option key={metricIdOf(candidate)} value={metricIdOf(candidate)}>
                {metricPickerLabel(candidate, locale)}
              </option>
            ))}
          </select>
          {metric?.description ? (
            <p className="help">{metric.description}</p>
          ) : null}
          {widget.type === "bar" ? (
            <p className="help">{t("barMetrics")}</p>
          ) : widget.type === "table" ? (
            <p className="help">{t("tableMetrics")}</p>
          ) : null}
        </div>
        <div className="field-pair">
          {side === "denominator" ? null : (
            <div className="field">
              <label htmlFor="widget-period">{t("period")}</label>
              <select
                id="widget-period"
                value={widget.period}
                aria-describedby={
                  side === "numerator" ? "widget-period-shared" : undefined
                }
                onChange={(event) =>
                  update({ period: event.target.value as MetricPeriod })
                }
              >
                {(goal ? GOAL_PERIODS : PERIODS).map((option) => (
                  <option key={option} value={option}>
                    {periodLabel(option, locale)}
                  </option>
                ))}
              </select>
              {side === "numerator" ? (
                <p id="widget-period-shared" className="help">
                  {t("sharedPeriod")}
                </p>
              ) : null}
            </div>
          )}
          <div className="field">
            <label htmlFor={id("aggregation")}>{t("show")}</label>
            <select
              id={id("aggregation")}
              value={widget.aggregation}
              onChange={(event) =>
                update({
                  aggregation: event.target.value as MetricAggregation,
                })
              }
            >
              {(metric?.aggregations ?? [widget.aggregation])
                .filter((option) => !goal || isGoalAggregation(option))
                .map((option) => (
                  <option key={option} value={option}>
                    {metric ? aggregationName(option, metric, locale) : option}
                  </option>
                ))}
            </select>
          </div>
        </div>
        {!groupedByResource &&
        (offersResourceChoice(resources.resources) ||
          resources.error ||
          resourceId) ? (
          <div className="field">
            <label htmlFor={id("resource")}>{resourceFieldLabel(noun)}</label>
            <select
              id={id("resource")}
              value={resourceId ?? ""}
              disabled={!resources.resources}
              onChange={(event) => {
                const picked =
                  resources.resources?.find(
                    (option) => option.id === event.target.value,
                  ) ?? null;
                update(
                  resourcePatch(
                    widget,
                    picked,
                    allResourcesName(
                      noun,
                      resources.resources?.length ?? 0,
                      locale,
                    ),
                  ),
                );
              }}
            >
              <option value="">{allResourcesOption(noun, locale)}</option>
              {resourceId &&
              !resources.resources?.some((r) => r.id === resourceId) ? (
                <option value={resourceId}>
                  {widget.resourceName ?? resourceId}
                </option>
              ) : null}
              {(resources.resources ?? []).map((option) => (
                <option key={option.id} value={option.id}>
                  {resourceOptionLabel(option)}
                </option>
              ))}
            </select>
            <p className="help">
              {resources.error ??
                t("resourceHelp", {
                  count: resources.resources?.length ?? 0,
                  plural: noun.plural,
                  connection: metric?.connectionName ?? t("theConnection"),
                })}
            </p>
          </div>
        ) : null}
        {perCurrency ? (
          <div className="field">
            <label htmlFor={id("currency")}>{t("currency")}</label>
            <select
              id={id("currency")}
              value={choiceValue(choice)}
              onChange={(event) => {
                const [kind, code] = event.target.value.split(":");
                update(
                  currencyPatch(
                    widget,
                    kind === "only" || kind === "convert"
                      ? { kind, currency: code! }
                      : { kind: "workspace" },
                  ),
                );
              }}
            >
              {goal ? (
                // A goal's target is in one currency (ADR 0019 §4).
                <option value="" disabled>
                  {t("pickCurrency")}
                </option>
              ) : (
                <option value="">
                  {workspaceChoiceLabel(
                    workspaceCurrency,
                    currencies.totals,
                    locale,
                  )}
                </option>
              )}
              {keptConversion ? (
                <optgroup label={t("convertedGroup")}>
                  <option value={choiceValue(keptConversion)}>
                    {t("convertedTo", { currency: keptConversion.currency })}
                  </option>
                </optgroup>
              ) : null}
              {conversion.convertible.length > 0 ? (
                <optgroup label={t("convertedGroup")}>
                  {conversion.convertible.map((code) => (
                    <option key={code} value={`convert:${code}`}>
                      {t("convertedTo", { currency: code })}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              <optgroup label={t("exactGroup")}>
                {choice.kind === "only" &&
                !currencies.totals?.some(
                  (option) => option.currency === choice.currency,
                ) ? (
                  <option value={choiceValue(choice)}>{choice.currency}</option>
                ) : null}
                {(currencies.totals ?? []).map((option) => (
                  <option
                    key={option.currency}
                    value={`only:${option.currency}`}
                  >
                    {currencyOptionLabel(option, locale)}
                  </option>
                ))}
              </optgroup>
            </select>
            <p className="help">
              {currencies.error
                ? currencies.error
                : !currencies.totals
                  ? t("loadingCurrencies")
                  : goal && choice.kind === "workspace"
                    ? t("pickCurrencyHelp")
                    : choice.kind === "only"
                      ? t("onlyCurrency", { currency: choice.currency })
                      : choice.kind === "convert" ||
                          (choice.kind === "workspace" && workspaceCurrency)
                        ? t("approximate")
                        : t("largestCurrency")}
            </p>
            <CatalogLoadError catalog="currency" />
          </div>
        ) : null}
        {metric ? (
          <FilterFields
            key={`${widget.id}:${side ?? ""}`}
            idPrefix={id("filter")}
            workspaceId={workspaceId}
            widget={widget}
            metric={metric}
            onChange={(dimension, value) =>
              update(dimensionPatch(widget, dimension, value))
            }
          />
        ) : null}
      </fieldset>

      {widget.type === "bar" || widget.type === "table" ? (
        <fieldset>
          <legend>{widget.type === "table" ? t("rows") : t("bars")}</legend>
          <div className="field">
            <label htmlFor="widget-group-by">{t("groupBy")}</label>
            <select
              id="widget-group-by"
              value={widget.options.groupBy}
              onChange={(event) =>
                update(groupByPatch(widget, event.target.value))
              }
            >
              {(metric ? groupByOptions(metric) : [widget.options.groupBy]).map(
                (dimension) => (
                  <option key={dimension} value={dimension}>
                    {dimension === RESOURCE_DIMENSION
                      ? resourceFieldLabel(noun)
                      : (metric?.dimensionNames?.[dimension] ??
                        dimensionLabel(dimension))}
                  </option>
                ),
              )}
            </select>
          </div>
          <div className="field">
            <label htmlFor="widget-limit">
              {widget.type === "table"
                ? t("rowsShown", { count: widget.options.limit })
                : t("barsShown", { count: widget.options.limit })}
            </label>
            <input
              id="widget-limit"
              type="range"
              min={3}
              max={10}
              step={1}
              value={widget.options.limit}
              aria-describedby="widget-limit-help"
              onChange={(event) =>
                updateOptions({ limit: Number(event.target.value) })
              }
            />
            <p id="widget-limit-help" className="help">
              {widget.type === "table" ? t("rowsHelp") : t("barsHelp")}
            </p>
          </div>
        </fieldset>
      ) : null}
    </>
  );
}

/**
 * Filters as chips (design 3b): one per dimension filtered on, with a
 * button to remove it, and "+ add" for the dimension pickers. The pickers
 * show at once while nothing is filtered.
 */
function FilterFields({
  idPrefix,
  workspaceId,
  widget,
  metric,
  onChange,
}: {
  /** Ids of this binding's pickers ("widget-filter"). */
  idPrefix: string;
  workspaceId: string;
  widget: DataWidget;
  metric: WorkspaceMetric;
  onChange: (dimension: string, value: string | null) => void;
}) {
  const t = useT("studio.widgetPanel");
  const dimensions = filterDimensions(metric, widget);
  const nameOf = (dimension: string) =>
    metric.dimensionNames?.[dimension] ?? dimensionLabel(dimension);
  const active = dimensions.filter(
    (dimension) => (widget.dimensions[dimension] ?? null) !== null,
  );
  const [open, setOpen] = useState(active.length === 0);
  const pickersId = `${idPrefix}s-${widget.id}`;
  if (dimensions.length === 0) {
    return null;
  }
  return (
    <div className="filter-group">
      <span className="field-label">{t("filter")}</span>
      <div className="filter-chips">
        {active.map((dimension) => {
          const name = nameOf(dimension);
          return (
            <span key={dimension} className="filter-chip">
              {t("filterChip", {
                name,
                value: widget.dimensions[dimension] ?? "",
              })}
              <button
                type="button"
                className="filter-chip-remove"
                aria-label={t("filterRemove", { name })}
                title={t("filterRemove", { name })}
                onClick={() => onChange(dimension, null)}
              >
                ×
              </button>
            </span>
          );
        })}
        <button
          type="button"
          className="filter-add"
          aria-expanded={open}
          aria-controls={pickersId}
          onClick={() => setOpen(!open)}
        >
          {open ? t("filterDone") : t("filterAdd")}
        </button>
      </div>
      {open ? (
        <div id={pickersId} className="filter-pickers">
          {dimensions.map((dimension) => (
            <DimensionFilter
              key={dimension}
              id={`${idPrefix}-${dimension}`}
              workspaceId={workspaceId}
              widget={widget}
              dimension={dimension}
              label={nameOf(dimension)}
              onChange={(value) => onChange(dimension, value)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function DimensionFilter({
  id,
  workspaceId,
  widget,
  dimension,
  label,
  onChange,
}: {
  id: string;
  workspaceId: string;
  widget: DataWidget;
  dimension: string;
  /** The dimension's name in the viewer's language (from the connector). */
  label: string;
  onChange: (value: string | null) => void;
}) {
  const t = useT("studio.widgetPanel");
  const current = widget.dimensions[dimension] ?? null;
  const { values, error } = useDimensionValues(workspaceId, widget, dimension);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={current ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">{t("all")}</option>
        {current !== null && !values?.some((v) => v.key === current) ? (
          <option value={current}>{current}</option>
        ) : null}
        {(values ?? []).map((value) => (
          <option key={value.key} value={value.key}>
            {value.label}
          </option>
        ))}
      </select>
      <p className="help">
        {error ?? (values === null ? t("loadingValues") : t("filterHelp"))}
      </p>
    </div>
  );
}

export function MetricStyleFields({
  widget,
  dispatch,
}: WidgetPanelProps & {
  widget: Extract<
    DashboardWidget,
    { type: "metric" | "line" | "bar" | "table" }
  >;
}) {
  const t = useT("studio.widgetPanel");
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });

  switch (widget.type) {
    case "metric":
      return (
        <fieldset>
          <legend>{t("style")}</legend>
          <Check
            checked={widget.options.showChange}
            onChange={(showChange) => options({ showChange })}
          >
            {t("showChange")}
          </Check>
          <Check
            checked={widget.options.showSparkline}
            onChange={(showSparkline) => options({ showSparkline })}
          >
            {t("sparkline")}
          </Check>
        </fieldset>
      );
    case "line":
      return (
        <fieldset>
          <legend>{t("style")}</legend>
          <Check
            checked={widget.options.showPrevious}
            onChange={(showPrevious) => options({ showPrevious })}
          >
            {t("showPrevious")}
          </Check>
          <Check
            checked={widget.options.showAxis}
            onChange={(showAxis) => options({ showAxis })}
          >
            {t("axisLabels")}
          </Check>
        </fieldset>
      );
    case "bar":
      return null;
    case "table":
      return (
        <fieldset>
          <legend>{t("style")}</legend>
          <Check
            checked={widget.options.showChange}
            onChange={(showChange) => options({ showChange })}
          >
            {t("showChange")}
          </Check>
          <Check
            checked={widget.options.showOthers}
            onChange={(showOthers) => options({ showOthers })}
          >
            {t("showOthers")}
          </Check>
        </fieldset>
      );
  }
}
