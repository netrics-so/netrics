"use client";

import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { InspectorSection } from "@netrics/ui/components/inspector-section";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Switch } from "@netrics/ui/components/switch";
import { useCallback } from "react";

import type {
  PublishedModelCatalog,
  WorkspaceMetric,
} from "@netrics/contracts";

import { compareMeasureSource } from "@/lib/compare-measure";
import { useT } from "@/lib/i18n/client";
import type { StudioAction, WidgetPatch } from "@/lib/studio-document";
import type { StudioConnection } from "@/lib/studio-widgets";
import {
  denominatorPatch,
  denominatorView,
  findMetric,
  type CompareWidget,
} from "@/lib/studio-inspector";

import type { StudioCurrency } from "../../shared/studio-types";
import type { FamilyContext } from "../families/types";
import { CompareMeasureBound, CompareMeasureSave } from "./compare-measure";
import { MetricDataFields } from "./metric-fields";
import { PeriodField } from "./table/period-field";

/*
 * A compare widget's fields (ADR 0019 section 10; spec "Per type", the
 * compare row), on the package. Data:
 * the two sides as `InspectorSection`s "Top" and "Bottom" (the numerator
 * with the shared period, the denominator edited through
 * `denominatorView` so the same fields serve both), or, while bound to a
 * measure (#507), the binding and the period; "Show as" and the ratio
 * label; "Save as measure" (#508). Style: the change.
 */

type Props = Pick<FamilyContext<"compare">, "widget" | "dispatch"> & {
  /** The inspector's removal notice (a filter row removed offers Undo). */
  removed?: ((input: { text: string }) => void) | undefined;
  metrics: readonly WorkspaceMetric[];
  workspaceId: string;
  models?: PublishedModelCatalog["models"] | undefined;
};

/** The sides, or the measure binding (the group "compare"). */
export function CompareDataFields(
  props: Props & {
    currency?: StudioCurrency | undefined;
    connections?: Readonly<Record<string, StudioConnection>> | undefined;
  },
) {
  const { widget, metrics, dispatch } = props;
  const t = useT("studio.fields.compare");
  const denominator = denominatorView(widget);
  const denominatorDispatch = useCallback(
    (action: StudioAction) => {
      if (action.type === "updateWidget") {
        dispatch({
          type: "updateWidget",
          widgetId: action.widgetId,
          patch: denominatorPatch(widget, action.patch),
          ...(action.step ? { step: action.step } : {}),
        });
      } else {
        dispatch(action);
      }
    },
    [dispatch, widget],
  );
  const numeratorMetric = findMetric(metrics, widget);
  const denominatorMetric = findMetric(metrics, denominator);
  const bindMeasure = (measure: CompareWidget["measure"]) =>
    dispatch({
      type: "updateWidget",
      widgetId: widget.id,
      patch: { measure } as WidgetPatch,
    });
  if (widget.measure) {
    // Bound (#507): the measures decide the numbers; the metrics are kept
    // for undoing the binding, and the widget keeps its own period.
    return (
      <>
        <CompareMeasureBound
          widget={{ ...widget, measure: widget.measure }}
          workspaceId={props.workspaceId}
          models={props.models ?? []}
          numerator={numeratorMetric}
          denominator={denominatorMetric}
          onUnbind={() => bindMeasure(undefined)}
        />
        <PeriodField
          value={widget.period}
          onValueChange={(period) =>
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
  const shared = {
    metrics,
    workspaceId: props.workspaceId,
    currency: props.currency,
    connections: props.connections,
    removed: props.removed,
  };
  return (
    <>
      <InspectorSection title={t("top")} description={t("topHelp")}>
        <MetricDataFields
          {...shared}
          widget={widget}
          metric={numeratorMetric}
          dispatch={dispatch}
          side="numerator"
        />
      </InspectorSection>
      <InspectorSection title={t("bottom")} description={t("bottomHelp")}>
        <MetricDataFields
          {...shared}
          widget={denominator}
          metric={denominatorMetric}
          dispatch={denominatorDispatch}
          side="denominator"
        />
      </InspectorSection>
    </>
  );
}

/** "Save as measure" of an unbound compare widget (the group "saveMeasure"). */
export function CompareSaveMeasure(
  props: Props & {
    /** Whether the author may create and publish models (data:publish). */
    canPublishData?: boolean;
    /** Loads the published models again (after publishing elsewhere). */
    onRefreshModels?: () => void;
  },
) {
  const { widget, metrics, dispatch } = props;
  if (widget.measure) return null;
  return (
    <CompareMeasureSave
      // By the widget's sides, not its id: a new widget gets its id from
      // the server on save, and the typed name and preview stay. Two
      // widgets with the same sides (a Duplicate) share the flow on
      // purpose: the same sides make the same measure, and "Use the
      // measure" binds the selected one. Do not key by id.
      key={compareMeasureSource(widget)}
      widget={widget}
      numerator={findMetric(metrics, widget)}
      denominator={findMetric(metrics, denominatorView(widget))}
      workspaceId={props.workspaceId}
      canPublish={props.canPublishData ?? false}
      models={props.models ?? []}
      onRefreshModels={props.onRefreshModels ?? noop}
      onBind={(saved) =>
        dispatch({
          type: "updateWidget",
          widgetId: widget.id,
          patch: { measure: saved.binding } as WidgetPatch,
        })
      }
    />
  );
}

const noop = () => undefined;

/**
 * "Show as" (Percent or Ratio) and the ratio's label (the group
 * "compareFormat"). The label is drawn beside the ratio in both formats,
 * so it is offered in both.
 */
export function CompareFormatFields({
  widget,
  updateOptions: options,
}: Pick<FamilyContext<"compare">, "widget" | "updateOptions">) {
  const t = useT("studio.fields.compare");
  return (
    <>
      <SegmentedControl
        label={t("showAs")}
        description={t("showAsHelp")}
        options={[
          { value: "percent", label: t("percent") },
          { value: "ratio", label: t("ratio") },
        ]}
        value={widget.options.format}
        onValueChange={(value) =>
          options({ format: value === "ratio" ? "ratio" : "percent" })
        }
      />
      <Field label={t("ratioLabel")} description={t("ratioLabelHelp")}>
        <Input
          maxLength={30}
          value={widget.options.ratioLabel ?? ""}
          placeholder={t("ratioLabelPlaceholder")}
          onChange={(event) =>
            options(
              {
                ratioLabel:
                  event.target.value.trim() === "" ? null : event.target.value,
              },
              "typing",
            )
          }
        />
      </Field>
    </>
  );
}

/** A compare widget's Style (the group "compareChange"). */
export function CompareStyleFields({
  widget,
  updateOptions,
}: Pick<FamilyContext<"compare">, "widget" | "updateOptions">) {
  const t = useT("studio.fields.compare");
  return (
    <Switch
      label={t("change")}
      checked={widget.options.showChange}
      onCheckedChange={(showChange) => updateOptions({ showChange })}
    />
  );
}
