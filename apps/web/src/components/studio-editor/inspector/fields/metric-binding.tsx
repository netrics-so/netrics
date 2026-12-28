"use client";

import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";
import { useEffect, useRef } from "react";

import type { MetricAggregation, WorkspaceMetric } from "@netrics/contracts";
import {
  DEFAULT_RESOURCE_NOUN,
  RESOURCE_DIMENSION,
  aggregationName,
  allResourcesName,
} from "@netrics/domain";

import { ConnectorMark } from "@/components/data-area/connector-mark";
import { metricPickerLabel } from "@/lib/format-metric";
import { useLocale, useT } from "@/lib/i18n/client";
import type { StudioAction, WidgetPatch } from "@/lib/studio-document";
import { useTrackEdit } from "@/lib/studio-pending";
import {
  bindMetricPatch,
  connectionsForType,
  metricIdOf,
  metricsForType,
  resourcePatch,
  scopePatch,
} from "@/lib/studio-inspector";
import type { DataWidget, StudioConnection } from "@/lib/studio-widgets";
import {
  hasResources,
  offersResourceChoice,
  resourceFieldLabel,
} from "@/lib/tile-resource";

import type { StudioCurrency } from "../../shared/studio-types";
import { useListLoadError } from "../../shared/use-option-list";
import { CurrencyField } from "./metric-currency";
import { ALL_APPS, AppPicker } from "./table/app-picker";
import { PeriodField } from "./table/period-field";
import { useSidePlace } from "./metric-side";
import { useResources, useResourcesReader } from "./use-metric-choices";

/*
 * The metric binding of the metric family and of each side of a compare
 * widget (spec "Per type", the metric row): Source and Metric as
 * `Combobox`es, Aggregation (when there is a choice) and Period as
 * `Select`s, "App or site" as the app picker with "All apps", and
 * Currency as a `Select` (the display currency, the conversions, the
 * exact currencies) for amounts. What each choice writes is the old
 * fields' (`lib/studio-inspector.ts`), unchanged.
 */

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
  const readResources = useResourcesReader(props.workspaceId);
  const track = useTrackEdit();
  // The latest pick, and whether the fields are still shown: an answer
  // for an earlier pick, or for fields gone, is dropped.
  const picked = useRef(0);
  const shown = useRef(true);
  // An answer applies to the widget as it is then (a compare widget's
  // side is written into the widget of that render).
  const latestUpdate = useRef(update);
  useEffect(() => {
    latestUpdate.current = update;
  });
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  /**
   * Another metric, in one undo step with the name of its scope (#194):
   * a widget of all its resources is named by them ("All apps") once they
   * are read, here when it is picked, never later by an effect (#1466).
   */
  const bind = (next: WorkspaceMetric | undefined) => {
    if (!next) return;
    const patch = bindMetricPatch(widget, next);
    if (!patch) return;
    const pick = ++picked.current;
    // One resource kept, or none to add up: nothing to name.
    const patched = { ...widget, ...patch } as DataWidget;
    if (!hasResources(next) || patched.dimensions[RESOURCE_DIMENSION]) {
      update(patch);
      return;
    }
    const current = () => shown.current && picked.current === pick;
    const read = readResources(next).then((known) => {
      if (!current()) return;
      const scope = known
        ? scopePatch(patched, known.resources.length, known.noun, locale)
        : null;
      latestUpdate.current(
        scope ? ({ ...patch, ...scope } as WidgetPatch) : patch,
      );
    });
    void track(read, current);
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
  // it: the trigger names it as not available.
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
        <PeriodField
          value={widget.period}
          onValueChange={(period) => update({ period })}
          {...(side === "numerator"
            ? { description: compare("sharedPeriod") }
            : {})}
        />
      )}
      <ResourceField {...props} update={update} />
      <CurrencyField {...props} update={update} />
    </>
  );
}

/**
 * "App or site" (the connector's noun): all of them added up, or one
 * (#194). A widget of all resources is named by their scope ("Downloads ·
 * All apps"): written with the metric's pick, or with "All" chosen here.
 * Not while a bar or table groups by the resource.
 */
function ResourceField({
  widget,
  metric,
  workspaceId,
  side,
  update,
}: MetricBindingProps & { update: (patch: WidgetPatch) => void }) {
  const t = useT("studio.fields.metric");
  const locale = useLocale();
  const resources = useResources(workspaceId, metric);
  const noun = resources.noun ?? DEFAULT_RESOURCE_NOUN;
  const failed = resources.list.status === "failed";
  const place = useSidePlace(side);
  const loadError = useListLoadError(
    { resources: resources.list },
    { plural: noun.plural, place },
  );
  const resourceId = widget.dimensions[RESOURCE_DIMENSION] ?? null;
  const groupedByResource =
    (widget.type === "bar" || widget.type === "table") &&
    widget.options.groupBy === RESOURCE_DIMENSION;
  if (
    groupedByResource ||
    !(offersResourceChoice(resources.resources) || failed || resourceId)
  )
    return null;
  return (
    <Field
      label={resourceFieldLabel(noun)}
      {...(failed
        ? {}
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
      <AppPicker
        value={resourceId ?? ALL_APPS}
        apps={resources.resources}
        plural={noun.plural}
        storedName={widget.resourceName ?? null}
        loadError={loadError}
        onValueChange={(value) => {
          // Until the list is read nothing changes: "All" would forget
          // the scope's name; "Try again" reads it again.
          if (!resources.resources) return;
          const picked =
            resources.resources.find((option) => option.id === value) ?? null;
          if (value !== ALL_APPS && !picked) return;
          update(
            resourcePatch(
              widget,
              picked,
              allResourcesName(noun, resources.resources?.length ?? 0, locale),
            ),
          );
        }}
      />
    </Field>
  );
}
