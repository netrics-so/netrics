"use client";

import { Button } from "@netrics/ui/components/button";
import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { Select, type SelectOption } from "@netrics/ui/components/select";
import { useEffect } from "react";

import type {
  MetricAggregation,
  MetricPeriod,
  WorkspaceMetric,
} from "@netrics/contracts";
import {
  DEFAULT_RESOURCE_NOUN,
  PERIODS,
  RESOURCE_DIMENSION,
  aggregationName,
  allResourcesName,
  periodLabel,
} from "@netrics/domain";

import { ConnectorMark } from "@/components/data-area/connector-mark";
import { metricPickerLabel } from "@/lib/format-metric";
import { useLocale, useT } from "@/lib/i18n/client";
import type { StudioAction, WidgetPatch } from "@/lib/studio-document";
import {
  bindMetricPatch,
  connectionsForType,
  currencyChoiceOf,
  currencyPatch,
  metricIdOf,
  metricsForType,
  resourcePatch,
  scopePatch,
} from "@/lib/studio-inspector";
import type { DataWidget, StudioConnection } from "@/lib/studio-widgets";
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

import { useCatalogFailure } from "../../context/studio-context";
import type { StudioCurrency } from "../../studio-types";
import { useCurrencies, useResources } from "./use-metric-choices";

/*
 * The metric binding of the metric family and of each side of a compare
 * widget (spec "Per type", the metric row; web UI redesign, stage 5, Task
 * 14): Source and Metric as `Combobox`es, Aggregation (when there is a
 * choice) and Period as `Select`s, "App or site" as a `Combobox` with
 * "All apps", and Currency as a `Select` (the display currency, the
 * conversions, the exact currencies) for amounts. What each choice
 * writes is the old fields' (`lib/studio-inspector.ts`), unchanged.
 */

/** "All apps" as a Combobox value (never ""). */
const ALL = ":all";
/** The workspace's display currency as a Select value (never ""). */
const WORKSPACE = ":workspace";

/** A compare widget's side; its fields are named by its section. */
export type MetricSide = "numerator" | "denominator";

export interface MetricBindingProps {
  widget: DataWidget;
  /** The bound metric, when the workspace still lists it. */
  metric: WorkspaceMetric | undefined;
  metrics: readonly WorkspaceMetric[];
  workspaceId: string;
  currency: StudioCurrency | undefined;
  /** The workspace's connections (their connector's logo). */
  connections?: Readonly<Record<string, StudioConnection>> | undefined;
  dispatch: (action: StudioAction) => void;
  /** A compare widget's side: the denominator has no period of its own. */
  side?: MetricSide | undefined;
}

/** The binding's fields, in the spec's order. */
export function MetricBinding(props: MetricBindingProps) {
  const { widget, metric, metrics, side, dispatch } = props;
  const t = useT("studio.fields.metric");
  const compare = useT("studio.fields.compare");
  const locale = useLocale();
  const update = (patch: WidgetPatch) =>
    dispatch({ type: "updateWidget", widgetId: widget.id, patch });

  const candidates = metricsForType(metrics, widget.type);
  const connections = connectionsForType(metrics, widget.type);
  const ofConnection = candidates.filter(
    (candidate) => candidate.connectionId === widget.connectionId,
  );
  const bind = (next: WorkspaceMetric | undefined) => {
    if (!next) return;
    const patch = bindMetricPatch(widget, next);
    if (patch) update(patch);
  };
  const markOf = (connectionId: string, name: string) => {
    const connection = props.connections?.[connectionId];
    return (
      <ConnectorMark
        name={connection?.connector?.name ?? name}
        logo={connection?.connector?.logo ?? null}
        tile
      />
    );
  };
  const sourceOptions: ComboboxOption[] = connections.map((connection) => ({
    value: connection.id,
    label: connection.name,
    leading: markOf(connection.id, connection.name),
  }));
  const metricOptions: ComboboxOption[] = ofConnection.map((candidate) => ({
    value: metricIdOf(candidate),
    label: metricPickerLabel(candidate, locale),
  }));
  // Keep a metric that is no longer listed visible rather than switching
  // it (Review Focus 5): the trigger names it as not available.
  const gone = t("notAvailable", {
    name: metric ? metricPickerLabel(metric, locale) : widget.metricKey,
  });
  const metricHelp = [
    metric?.description || null,
    widget.type === "bar"
      ? t("barMetrics")
      : widget.type === "table"
        ? t("tableMetrics")
        : null,
  ]
    .filter(Boolean)
    .join(" ");

  const aggregations = metric?.aggregations ?? [widget.aggregation];
  const offersAggregation =
    aggregations.length > 1 || !aggregations.includes(widget.aggregation);

  return (
    <>
      <Field label={t("source")}>
        <Combobox
          options={sourceOptions}
          value={widget.connectionId}
          onValueChange={(id) => {
            if (id === widget.connectionId) return;
            bind(candidates.find((candidate) => candidate.connectionId === id));
          }}
          unavailableLabel={metric?.connectionName ?? t("sourceRemoved")}
          searchLabel={t("sourceSearch")}
          emptyLabel={t("sourceEmpty")}
        />
      </Field>
      <Field
        label={t("metric")}
        {...(metricHelp ? { description: metricHelp } : {})}
      >
        <Combobox
          options={metricOptions}
          value={metricIdOf({
            connectionId: widget.connectionId,
            key: widget.metricKey,
          })}
          onValueChange={(id) =>
            bind(ofConnection.find((candidate) => metricIdOf(candidate) === id))
          }
          unavailableLabel={gone}
          searchLabel={t("metricSearch")}
          emptyLabel={t("metricEmpty")}
        />
      </Field>
      {offersAggregation ? (
        <Field label={t("aggregation")}>
          <Select
            options={aggregations.map((option) => ({
              value: option,
              label: metric ? aggregationName(option, metric, locale) : option,
            }))}
            value={widget.aggregation}
            onValueChange={(value) =>
              update({ aggregation: value as MetricAggregation })
            }
          />
        </Field>
      ) : null}
      {side === "denominator" ? null : (
        <Field
          label={t("period")}
          {...(side === "numerator"
            ? { description: compare("sharedPeriod") }
            : {})}
        >
          <Select
            options={PERIODS.map((option) => ({
              value: option,
              label: periodLabel(option, locale),
            }))}
            value={widget.period}
            onValueChange={(value) => update({ period: value as MetricPeriod })}
          />
        </Field>
      )}
      <ResourceField {...props} update={update} />
      <CurrencyField {...props} update={update} />
    </>
  );
}

/**
 * "App or site" (the connector's noun): all of them added up, or one
 * (#194). A widget of all resources is named by their scope ("Downloads ·
 * All apps") on the canvas as soon as they are known. Not while a bar or
 * table groups by the resource.
 */
function ResourceField({
  widget,
  metric,
  workspaceId,
  dispatch,
  update,
}: MetricBindingProps & { update: (patch: WidgetPatch) => void }) {
  const t = useT("studio.fields.metric");
  const locale = useLocale();
  const resources = useResources(workspaceId, metric);
  const noun = resources.noun ?? DEFAULT_RESOURCE_NOUN;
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
  if (
    groupedByResource ||
    !(
      offersResourceChoice(resources.resources) ||
      resources.error ||
      resourceId
    )
  )
    return null;
  const options: ComboboxOption[] = [
    { value: ALL, label: allResourcesOption(noun, locale) },
    ...(resourceId &&
    !resources.resources?.some((resource) => resource.id === resourceId)
      ? [{ value: resourceId, label: widget.resourceName ?? resourceId }]
      : []),
    ...(resources.resources ?? []).map((resource) => ({
      value: resource.id,
      label: resourceOptionLabel(resource),
    })),
  ];
  return (
    <Field
      label={resourceFieldLabel(noun)}
      {...(resources.error
        ? { error: resources.error }
        : {
            description: resources.resources
              ? t("resourceHelp", {
                  count: resources.resources.length,
                  plural: noun.plural,
                  connection: metric?.connectionName ?? t("theConnection"),
                })
              : t("resourcesLoading", { plural: noun.plural }),
          })}
    >
      <Combobox
        options={options}
        value={resourceId ?? ALL}
        onValueChange={(value) => {
          const picked =
            resources.resources?.find((option) => option.id === value) ?? null;
          if (value !== ALL && !picked) return;
          update(
            resourcePatch(
              widget,
              picked,
              allResourcesName(noun, resources.resources?.length ?? 0, locale),
            ),
          );
        }}
        searchLabel={t("resourceSearch", { plural: noun.plural })}
        emptyLabel={t("resourceEmpty")}
      />
    </Field>
  );
}

/**
 * The currency of an amount: the workspace's display currency (converted,
 * or the largest currency without one), a conversion into one currency,
 * or one currency exactly. While the conversion options cannot be read
 * (spec "States") the display currency and the exact ones are offered,
 * the field says why with "Try again", and a widget converted into a
 * currency keeps showing it.
 */
function CurrencyField({
  widget,
  metric,
  workspaceId,
  currency,
  update,
}: MetricBindingProps & { update: (patch: WidgetPatch) => void }) {
  const t = useT("studio.fields.metric");
  const states = useT("workspace.routeStates");
  const locale = useLocale();
  const resourceId = widget.dimensions[RESOURCE_DIMENSION] ?? null;
  const perCurrency = needsCurrency(metric);
  const currencies = useCurrencies(
    workspaceId,
    perCurrency ? metric : undefined,
    widget.period,
    resourceId,
  );
  const failure = useCatalogFailure("currency");
  if (!perCurrency) return null;
  const conversion = currency ?? { displayCurrency: null, convertible: [] };
  const conversionUnknown = failure !== null;
  const workspaceCurrency =
    conversion.convertible.length > 0 || conversionUnknown
      ? conversion.displayCurrency
      : null;
  const saved = currencyChoiceOf(widget);
  const keptConversion =
    conversionUnknown && saved.kind === "convert" ? saved : null;
  // A saved choice stays selectable while its options load.
  const choice =
    currencies.totals === null || keptConversion
      ? saved
      : effectiveChoice(
          choiceValue(saved),
          currencies.totals,
          conversion.convertible,
        );
  const converted = t("convertedGroup");
  const exact = t("exactGroup");
  const options: SelectOption[] = [
    {
      value: WORKSPACE,
      label: workspaceChoiceLabel(workspaceCurrency, currencies.totals, locale),
    },
    ...(keptConversion
      ? [
          {
            value: choiceValue(keptConversion),
            label: t("convertedTo", { currency: keptConversion.currency }),
            group: converted,
          },
        ]
      : []),
    ...conversion.convertible.map((code) => ({
      value: `convert:${code}`,
      label: t("convertedTo", { currency: code }),
      group: converted,
    })),
    ...(choice.kind === "only" &&
    !currencies.totals?.some((option) => option.currency === choice.currency)
      ? [{ value: choiceValue(choice), label: choice.currency, group: exact }]
      : []),
    ...(currencies.totals ?? []).map((option) => ({
      value: `only:${option.currency}`,
      label: currencyOptionLabel(option, locale),
      group: exact,
    })),
  ];
  const help = currencies.error
    ? null
    : !currencies.totals
      ? t("loadingCurrencies")
      : choice.kind === "only"
        ? t("onlyCurrency", { currency: choice.currency })
        : choice.kind === "convert" ||
            (choice.kind === "workspace" && workspaceCurrency)
          ? t("approximate")
          : t("largestCurrency");
  // The conversions' load error stays in sight whatever else is said.
  const line = (...parts: (string | null)[]) =>
    [failure?.loadError ?? null, ...parts].filter(Boolean).join(" ");
  return (
    <Field
      label={t("currency")}
      {...(currencies.error
        ? { error: line(currencies.error) }
        : help || failure
          ? { description: line(help) }
          : {})}
      {...(failure
        ? {
            actions: (
              <Button size="small" variant="ghost" onClick={failure.retry}>
                {states("retry")}
              </Button>
            ),
          }
        : {})}
    >
      <Select
        options={options}
        value={choice.kind === "workspace" ? WORKSPACE : choiceValue(choice)}
        onValueChange={(value) => {
          const [kind, code] = value.split(":");
          update(
            currencyPatch(
              widget,
              (kind === "only" || kind === "convert") && code
                ? { kind, currency: code }
                : { kind: "workspace" },
            ),
          );
        }}
      />
    </Field>
  );
}
