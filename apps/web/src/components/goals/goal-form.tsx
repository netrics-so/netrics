"use client";

import { useId, useState, type FormEvent } from "react";

import type { Goal, WorkspaceMetric } from "@netrics/contracts";
import { GOAL_LIMITS } from "@netrics/domain";

import type { StudioCurrency } from "@/components/studio-editor/studio-types";
import { DataFields } from "@/components/studio-editor/inspector/fields/metric-fields";
import { ApiError, apiErrorMessage, createGoal, updateGoal } from "@/lib/api";
import { useTrackEdit } from "@/lib/studio-pending";
import {
  initialBinding,
  parseTargetInput,
  targetInputText,
  targetProblemText,
  targetUnit,
  type GoalBinding,
} from "@/lib/goals";
import { useLocale, useT } from "@/lib/i18n/client";
import type { StudioAction } from "@/lib/studio-document";
import { findMetric } from "@/lib/studio-inspector";

/** The binding as the Studio's metric picker edits it: a metric widget. */
type Binding = GoalBinding;

export interface GoalFormProps {
  workspaceId: string;
  metrics: readonly WorkspaceMetric[];
  currency?: StudioCurrency;
  /** The goal to edit; a new one without. */
  goal?: Goal | null;
  onSaved: (goal: Goal) => void;
  onCancel: () => void;
}

/**
 * Create or edit a goal (ADR 0019 §4): name, the metric binding with the
 * Studio inspector's picker, period, and the target in display units
 * (major units, percent) with its unit beside it. The Studio's gauge
 * picker (#339) opens it in a dialog.
 */
export function GoalForm({
  workspaceId,
  metrics,
  currency,
  goal = null,
  onSaved,
  onCancel,
}: GoalFormProps) {
  const t = useT("goals.form");
  const page = useT("goals");
  const common = useT("common");
  const locale = useLocale();
  const id = useId();
  const [name, setName] = useState(goal?.name ?? "");
  const [binding, setBinding] = useState<Binding | null>(() =>
    initialBinding(goal, metrics),
  );
  const metric = binding ? findMetric(metrics, binding) : undefined;
  const unit = targetUnit(metric?.unit ?? "", {
    dimensions: binding?.dimensions ?? {},
    displayCurrency: binding?.displayCurrency ?? null,
  });
  const [targetInput, setTargetInput] = useState(() =>
    goal ? targetInputText(goal.target, unit, locale) : "",
  );
  const [targetTouched, setTargetTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // In the Studio (a goal made from a goal widget), the widget is bound to
  // it once saved: a pending edit until then (#1022). Elsewhere a no-op.
  const track = useTrackEdit();

  if (!binding) {
    return <p className="muted">{page("noMetrics")}</p>;
  }

  const dispatch = (action: StudioAction) => {
    if (action.type === "updateWidget") {
      setBinding((current) =>
        current ? ({ ...current, ...action.patch } as Binding) : current,
      );
    }
  };

  const parsed = parseTargetInput(targetInput, unit, locale);
  const target = parsed.ok ? parsed.value : null;
  const targetInvalid = targetTouched && target === null;
  const unitLabel =
    unit.kind === "currency"
      ? unit.currency
      : unit.kind === "percent"
        ? "%"
        : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTargetTouched(true);
    if (!binding || target === null) return;
    setSaving(true);
    setError(null);
    const body = {
      name: name.trim(),
      connectionId: binding.connectionId,
      metricKey: binding.metricKey,
      aggregation: binding.aggregation,
      period: binding.period,
      dimensions: binding.dimensions,
      displayCurrency: binding.displayCurrency,
      target,
    };
    try {
      const saved = await track(
        goal
          ? updateGoal(workspaceId, goal.id, {
              ...body,
              version: goal.version,
            })
          : createGoal(workspaceId, body),
      );
      onSaved(saved.goal);
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.code === "version_conflict"
          ? t("versionConflict")
          : apiErrorMessage(cause, locale),
      );
      setSaving(false);
    }
  }

  return (
    <form className="goal-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor={`${id}-name`}>{t("name")}</label>
        <input
          id={`${id}-name`}
          type="text"
          required
          value={name}
          maxLength={GOAL_LIMITS.nameLength}
          placeholder={t("namePlaceholder")}
          onChange={(event) => setName(event.target.value)}
        />
      </div>

      <DataFields
        widget={binding}
        metric={metric}
        metrics={metrics}
        workspaceId={workspaceId}
        {...(currency ? { currency } : {})}
        dispatch={dispatch}
        goal
      />

      <div className="field">
        <label htmlFor={`${id}-target`}>{t("target")}</label>
        <span className="goal-target-row">
          <input
            id={`${id}-target`}
            type="text"
            inputMode="decimal"
            required
            value={targetInput}
            aria-invalid={targetInvalid || undefined}
            aria-describedby={`${id}-target-help`}
            onChange={(event) => setTargetInput(event.target.value)}
            onBlur={() => setTargetTouched(true)}
          />
          {unitLabel ? (
            <span className="goal-target-unit">{unitLabel}</span>
          ) : null}
        </span>
        {targetInvalid ? (
          <p className="field-error" role="alert">
            {parsed.ok ? null : targetProblemText(parsed, unit, locale)}
          </p>
        ) : null}
        <p id={`${id}-target-help`} className="help">
          {binding.aggregation === "last"
            ? t("targetHelpLast")
            : t("targetHelp")}
        </p>
      </div>

      {error ? (
        <div className="error" role="alert">
          {error}
        </div>
      ) : null}

      <div className="actions">
        <button
          type="submit"
          className="primary"
          disabled={saving || name.trim() === ""}
        >
          {saving ? common("saving") : goal ? t("save") : t("create")}
        </button>
        <button type="button" onClick={onCancel} disabled={saving}>
          {common("cancel")}
        </button>
      </div>
    </form>
  );
}
