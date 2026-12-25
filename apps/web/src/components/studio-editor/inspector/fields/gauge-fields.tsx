"use client";

import type { DashboardWidget } from "@netrics/contracts";

import { useT } from "@/lib/i18n/client";

import { GoalFields } from "../../goal-fields";
import { Check } from "./field-parts";
import type { WidgetPanelProps } from "./widget-fields-props";

// A goal gauge's fields (web UI redesign, stage 5, Task 13): moved unchanged from
// widget-panel.tsx.

/** A gauge's goal. */
export function GaugeDataFields(
  props: WidgetPanelProps & {
    widget: Extract<DashboardWidget, { type: "gauge" }>;
  },
) {
  const { widget, metrics, dispatch } = props;
  return (
    <GoalFields
      widget={widget}
      workspaceId={props.workspaceId}
      goals={props.goals ?? []}
      metrics={metrics}
      {...(props.currency ? { currency: props.currency } : {})}
      canCreateGoals={props.canCreateGoals ?? false}
      {...(props.onGoalCreated ? { onGoalCreated: props.onGoalCreated } : {})}
      dispatch={dispatch}
    />
  );
}

export function GaugeStyleFields({
  widget,
  dispatch,
}: WidgetPanelProps & {
  widget: Extract<DashboardWidget, { type: "gauge" }>;
}) {
  const t = useT("studio.widgetPanel");
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });

  switch (widget.type) {
    case "gauge":
      return (
        <fieldset>
          <legend>{t("style")}</legend>
          <Check
            checked={widget.options.showTimeLeft}
            onChange={(showTimeLeft) => options({ showTimeLeft })}
          >
            {t("showTimeLeft")}
          </Check>
        </fieldset>
      );
  }
}
