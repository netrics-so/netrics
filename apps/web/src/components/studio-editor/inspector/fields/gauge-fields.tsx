"use client";

import { Button } from "@netrics/ui/components/button";
import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { Switch } from "@netrics/ui/components/switch";
import { useLayoutEffect, useRef, useState } from "react";

import type { Goal } from "@netrics/contracts";
import { goalPercent } from "@netrics/domain";

import { GoalFlyout } from "@/app/workspaces/[workspaceId]/goals/goal-flyout";
import { useLocale, useT } from "@/lib/i18n/client";
import { formatPercent, type GaugeWidget } from "@/lib/studio-gauge";
import { useTrackEdit } from "@/lib/studio-pending";

import { useCatalogFailure, useStudio } from "../../context/studio-context";
import { useStudioModelContext } from "../../context/studio-model";
import type { WidgetPanelProps } from "./widget-fields-props";

/*
 * A gauge's fields (spec "Per type", "Layers": Goal; web UI redesign,
 * stage 5, Task 17). Data: the Goal (`Combobox` of the workspace's goals,
 * each with its progress), and "New goal" (for `dashboards:create`) and
 * "Edit goal" (every Studio user has `dashboards:update`, the Goals
 * page's rule; my call 29), which open the Goals page's flyout in place,
 * without Delete. Style: Show time left.
 *
 * A goal the list does not hold is shown, never blank: a deleted one
 * (null) as "Goal deleted", one gone since the list was read under its
 * stored name as unavailable, and while the list failed to load under
 * its stored name with the load error and "Try again" in the field's line
 * (Review Focus 5). None of them changes the binding on its own.
 *
 * A goal saved from the flyout joins the list; a new one binds the gauge
 * it was made from only while that widget is still a gauge (the model's
 * `onGoalSaved`, #1035 item 3), and its save is a pending edit only while
 * so too, so deleting the gauge meanwhile never holds Save up.
 */

export function GaugeDataFields({
  widget,
  metrics,
  currency,
}: WidgetPanelProps & { widget: GaugeWidget }) {
  const t = useT("studio.fields.gauge");
  const states = useT("workspace.routeStates");
  const locale = useLocale();
  const { workspaceId, can } = useStudio();
  const { goals, dispatch, onGoalSaved, isGauge, load } =
    useStudioModelContext();
  const failure = useCatalogFailure("goals");
  const track = useTrackEdit();
  const [shown, setShown] = useState<Goal | "new" | null>(null);
  // Where the focus goes back when the flyout closes (package rule: a
  // button that opens a flyout is passed to it; Safari and Firefox on
  // macOS do not focus a clicked button): the button that opened it, and
  // after a goal was made and bound, Edit goal (or the Goal field).
  const newRef = useRef<HTMLButtonElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const [created, setCreated] = useState(false);
  const goalId = `gauge-goal-${widget.id}`;
  useLayoutEffect(() => {
    if (created)
      returnTo.current =
        editRef.current ?? document.getElementById(goalId) ?? newRef.current;
  });

  const bound =
    widget.goalId === null
      ? null
      : (goals.find((goal) => goal.id === widget.goalId) ?? null);
  // A goal the loaded list does not hold: deleted since it was read.
  const gone = widget.goalId !== null && bound === null && failure === null;
  const options: ComboboxOption[] = goals.map((goal) => {
    const percent = goalPercent(goal.current?.progress ?? null);
    return {
      value: goal.id,
      label: goal.name,
      ...(percent === null
        ? {}
        : {
            description: t("progress", {
              percent: formatPercent(percent, locale),
            }),
          }),
    };
  });
  const gaugeId = widget.id;

  return (
    <>
      <Field
        label={t("goal")}
        {...(failure
          ? {
              error: failure.loadError,
              actions: (
                <Button variant="ghost" size="small" onClick={failure.retry}>
                  {states("retry")}
                </Button>
              ),
            }
          : widget.goalId === null
            ? { error: t("deletedHelp") }
            : gone
              ? { error: t("goneHelp") }
              : {
                  description:
                    goals.length === 0 ? t("noGoals") : t("goalHelp"),
                })}
      >
        <Combobox
          id={goalId}
          options={options}
          value={widget.goalId}
          onValueChange={(id) => {
            const goal = goals.find((entry) => entry.id === id);
            if (goal && goal.id !== widget.goalId)
              dispatch({
                type: "updateWidget",
                widgetId: widget.id,
                patch: { goalId: goal.id, goalName: goal.name },
              });
          }}
          // The stored name while the list is not there; gone from a
          // loaded list: unavailable.
          labelOf={() => (failure ? widget.goalName : null)}
          unavailableLabel={
            widget.goalName === null
              ? t("deleted")
              : t("unavailable", { name: widget.goalName })
          }
          placeholder={t("deleted")}
          searchLabel={t("goalSearch")}
          emptyLabel={t("goalEmpty")}
        />
      </Field>
      {can.createGoals || bound ? (
        <div className="flex min-w-0 flex-wrap gap-2">
          {can.createGoals ? (
            <Button
              variant="secondary"
              size="small"
              icon="plus"
              ref={newRef}
              onClick={() => {
                returnTo.current = newRef.current;
                setCreated(false);
                setShown("new");
              }}
            >
              {t("newGoal")}
            </Button>
          ) : null}
          {bound ? (
            <Button
              variant="secondary"
              size="small"
              icon="pencil"
              ref={editRef}
              onClick={() => {
                returnTo.current = editRef.current;
                setCreated(false);
                setShown(bound);
              }}
            >
              {t("editGoal")}
            </Button>
          ) : null}
        </div>
      ) : null}
      <GoalFlyout
        workspaceId={workspaceId}
        goal={shown}
        // A new goal from the pickers' metrics, as before; an existing one
        // with every metric, so its own is there whatever the scope.
        metrics={shown === "new" ? metrics : load.metrics}
        currency={
          currency ?? { displayCurrency: load.displayCurrency, convertible: [] }
        }
        can={{ edit: true, remove: false }}
        onOpenChange={(open) => {
          if (!open) setShown(null);
        }}
        // A pending edit while the gauge it was opened from is one.
        trackSave={(work) => track(work, () => isGauge(gaugeId))}
        returnFocusTo={returnTo}
        onSaved={(goal, made) => {
          onGoalSaved(goal, made ? gaugeId : null);
          if (made) setCreated(true);
        }}
      />
    </>
  );
}

/** A gauge's Style: Show time left. */
export function GaugeStyleFields({
  widget,
  dispatch,
}: Pick<WidgetPanelProps, "dispatch"> & { widget: GaugeWidget }) {
  const t = useT("studio.fields.gauge");
  return (
    <Switch
      label={t("showTimeLeft")}
      description={t("showTimeLeftHelp")}
      checked={widget.options.showTimeLeft}
      onCheckedChange={(showTimeLeft) =>
        dispatch({
          type: "updateWidgetOptions",
          widgetId: widget.id,
          patch: { showTimeLeft },
        })
      }
    />
  );
}
