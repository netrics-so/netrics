"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import type {
  CreateGoalRequest,
  Goal,
  WorkspaceMetric,
} from "@netrics/contracts";
import { GOAL_LIMITS, type Locale } from "@netrics/domain";

import { ApiError, apiErrorMessage, createGoal, updateGoal } from "@/lib/api";
import {
  initialBinding,
  targetFromDisplay,
  targetToDisplay,
  targetUnit,
  type GoalBinding,
  type TargetUnit,
} from "@/lib/goals";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { findMetric } from "@/lib/studio-inspector";

/*
 * The goal flyout's form (spec "Goals"): its state, what it sends, and
 * the answers that keep the input (a refused name, a version someone else
 * saved meanwhile). The fields are bound through the Studio inspector's
 * pure patches (lib/studio-inspector); this module only holds and checks.
 */

/** The contract's limit on a goal's dimension filters (all of them). */
export const MAX_GOAL_FILTERS = 10;

export type GoalFormField = "name" | "currency" | "target" | "filters";
type Problem = {
  field: GoalFormField;
  message: "required" | "range" | "tooMany";
};

/** Every problem of the input, in the order of the flyout's fields. */
function goalProblems(input: {
  name: string;
  binding: GoalBinding;
  targetText: string;
  unit: TargetUnit;
}): Problem[] {
  const problems: Problem[] = [];
  if (input.name.trim() === "")
    problems.push({ field: "name", message: "required" });
  // A per-currency amount needs one fixed currency (else the server
  // answers currency_required): one exactly, or converted into one.
  if (input.unit.kind === "currency_missing")
    problems.push({ field: "currency", message: "required" });
  if (Object.keys(input.binding.dimensions).length > MAX_GOAL_FILTERS)
    problems.push({ field: "filters", message: "tooMany" });
  if (input.targetText.trim() === "") {
    problems.push({ field: "target", message: "required" });
  } else {
    const target = targetFromDisplay(input.targetText, input.unit);
    if (
      target === null ||
      target > GOAL_LIMITS.maxTarget ||
      // A share cannot pass the whole: 250 % of a ratio is never reached.
      (input.unit.kind === "percent" && target > 1)
    )
      problems.push({ field: "target", message: "range" });
  }
  return problems;
}

/**
 * The request a goal's input makes, or the first field that keeps it from
 * being sent. The name is trimmed; the dimensions are sent whole, so
 * filters the form does not show (or did not touch) stay as they were.
 */
export function goalRequest(input: {
  name: string;
  binding: GoalBinding;
  targetText: string;
  unit: TargetUnit;
}):
  | { ok: true; body: CreateGoalRequest }
  | {
      ok: false;
      field: GoalFormField;
      message: "required" | "range" | "tooMany";
    } {
  const [problem] = goalProblems(input);
  if (problem) return { ok: false, ...problem };
  const { binding } = input;
  return {
    ok: true,
    body: {
      name: input.name.trim(),
      connectionId: binding.connectionId,
      metricKey: binding.metricKey,
      aggregation: binding.aggregation,
      period: binding.period,
      dimensions: binding.dimensions,
      displayCurrency: binding.displayCurrency,
      target: targetFromDisplay(input.targetText, input.unit)!,
    },
  };
}

/** What a save compares: the fields a goal is sent with. */
function bindingKey(binding: GoalBinding | null): string {
  if (!binding) return "";
  const dimensions = Object.keys(binding.dimensions)
    .sort()
    .map((key) => [key, binding.dimensions[key]]);
  return JSON.stringify([
    binding.connectionId,
    binding.metricKey,
    binding.aggregation,
    binding.period,
    dimensions,
    binding.displayCurrency,
  ]);
}

/** A target as the field shows it: display units, the reader's decimal mark. */
function targetText(
  goal: Goal | null,
  metrics: readonly WorkspaceMetric[],
  locale: Locale,
): string {
  if (!goal) return "";
  const metric = findMetric(metrics, goal);
  const shown = targetToDisplay(
    goal.target,
    targetUnit(metric?.unit ?? "", goal),
  );
  const mark =
    new Intl.NumberFormat(locale)
      .formatToParts(1.5)
      .find((part) => part.type === "decimal")?.value ?? ".";
  return String(shown).replace(".", mark);
}

type Draft = {
  /** Which opening of which goal the draft belongs to. */
  key: string;
  /** The goal as loaded; a newer version replaces it only on reload. */
  base: Goal | null;
  name: string;
  binding: GoalBinding | null;
  targetText: string;
  errors: Partial<Record<GoalFormField, string>>;
  conflict: boolean;
  error: string | null;
  /** Saved: clean from then on, whatever the fields say. */
  saved: boolean;
  /** Reload was asked for: the next version from the server replaces it. */
  reloading: boolean;
};

function draftOf(
  key: string,
  goal: Goal | null,
  metrics: readonly WorkspaceMetric[],
  locale: Locale,
): Draft {
  return {
    key,
    base: goal,
    name: goal?.name ?? "",
    binding: initialBinding(goal, metrics),
    targetText: targetText(goal, metrics, locale),
    errors: {},
    conflict: false,
    error: null,
    saved: false,
    reloading: false,
  };
}

export type GoalForm = {
  name: string;
  setName(name: string): void;
  /** Null: no metric a goal can follow (a new goal cannot be made). */
  binding: GoalBinding | null;
  patch(patch: Partial<GoalBinding>): void;
  targetText: string;
  setTargetText(text: string): void;
  unit: TargetUnit;
  dirty: boolean;
  saving: boolean;
  errors: Partial<Record<GoalFormField, string>>;
  /** A save met a newer version (409): the input stays, Reload replaces it. */
  conflict: boolean;
  /** Any other failure of the last save, in words. */
  error: string | null;
  /** Sends the goal; the saved goal, or null when nothing was saved. */
  save(): Promise<Goal | null>;
  /** Drops the input and loads the goal as the server has it now. */
  reload(): void;
};

/**
 * The state of the goal flyout's form for `goal` (null: a new goal).
 * A new opening (`session`) or another goal starts a new draft; a new
 * version of the same goal replaces the draft only while it is clean or
 * after `reload()`, never under someone's input. A new goal nobody
 * touched is not unsaved.
 */
export function useGoalForm(input: {
  workspaceId: string;
  goal: Goal | null;
  metrics: readonly WorkspaceMetric[];
  /** Counts the flyout's openings: each starts a new draft. */
  session?: number;
}): GoalForm {
  const { workspaceId, goal, metrics } = input;
  const t = useT("goals.flyout.errors");
  const locale = useLocale();
  const router = useRouter();
  const key = `${input.session ?? 0}|${goal?.id ?? "new"}`;
  const [draft, setDraft] = useState<Draft>(() =>
    draftOf(key, goal, metrics, locale),
  );
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  let current = draft;
  if (draft.key !== key) {
    current = draftOf(key, goal, metrics, locale);
    setDraft(current);
  } else if (
    goal &&
    draft.base &&
    goal.version !== draft.base.version &&
    (draft.reloading ||
      !changed(draft, initialFor(draft, goal, metrics, locale)))
  ) {
    current = draftOf(key, goal, metrics, locale);
    setDraft(current);
  }

  const metric = current.binding
    ? findMetric(metrics, current.binding)
    : undefined;
  const unit = targetUnit(metric?.unit ?? "", {
    dimensions: current.binding?.dimensions ?? {},
    displayCurrency: current.binding?.displayCurrency ?? null,
  });
  const dirty =
    !current.saved &&
    changed(current, initialFor(current, goal, metrics, locale));

  function update(change: (draft: Draft) => Partial<Draft>) {
    setDraft((draft) => ({ ...draft, ...change(draft) }));
  }
  const withoutError = (
    errors: Draft["errors"],
    ...fields: GoalFormField[]
  ) => {
    const next = { ...errors };
    for (const field of fields) delete next[field];
    return next;
  };

  async function save(): Promise<Goal | null> {
    if (busy.current || !current.binding) return null;
    const problems = goalProblems({
      name: current.name,
      binding: current.binding,
      targetText: current.targetText,
      unit,
    });
    if (problems.length > 0) {
      const errors: Draft["errors"] = {};
      for (const problem of problems)
        errors[problem.field] ??= messageOf(problem, unit, t);
      update(() => ({ errors }));
      return null;
    }
    const request = goalRequest({
      name: current.name,
      binding: current.binding,
      targetText: current.targetText,
      unit,
    });
    if (!request.ok) return null;
    busy.current = true;
    setSaving(true);
    update(() => ({ error: null, conflict: false }));
    try {
      const base = current.base;
      const { goal: saved } = base
        ? await updateGoal(workspaceId, base.id, {
            ...request.body,
            version: base.version,
          })
        : await createGoal(workspaceId, request.body);
      // Clean before the caller navigates: no question on the way.
      update(() => ({ saved: true }));
      return saved;
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "version_conflict")
        update(() => ({ conflict: true }));
      else if (cause instanceof ApiError && cause.code === "goal_name_taken")
        update((draft) => ({
          errors: { ...draft.errors, name: apiErrorMessage(cause, locale) },
        }));
      else update(() => ({ error: apiErrorMessage(cause, locale) }));
      return null;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return {
    name: current.name,
    setName: (name) =>
      update((draft) => ({ name, errors: withoutError(draft.errors, "name") })),
    binding: current.binding,
    patch: (patch) =>
      update((draft) => ({
        binding: draft.binding
          ? ({ ...draft.binding, ...patch } as GoalBinding)
          : draft.binding,
        errors: withoutError(draft.errors, "currency", "filters"),
      })),
    targetText: current.targetText,
    setTargetText: (text) =>
      update((draft) => ({
        targetText: text,
        errors: withoutError(draft.errors, "target"),
      })),
    unit,
    dirty,
    saving,
    errors: current.errors,
    conflict: current.conflict,
    error: current.error,
    save,
    reload: () => {
      update(() => ({ reloading: true, conflict: false, error: null }));
      router.refresh();
    },
  };
}

/** The draft's starting point: its goal as loaded (or a new one). */
function initialFor(
  draft: Draft | null,
  goal: Goal | null,
  metrics: readonly WorkspaceMetric[],
  locale: Locale,
): Pick<Draft, "name" | "binding" | "targetText"> {
  const base = draft ? draft.base : goal;
  return {
    name: base?.name ?? "",
    binding: initialBinding(base, metrics),
    targetText: targetText(base, metrics, locale),
  };
}

function changed(
  draft: Pick<Draft, "name" | "binding" | "targetText">,
  initial: Pick<Draft, "name" | "binding" | "targetText">,
): boolean {
  return (
    draft.name !== initial.name ||
    draft.targetText !== initial.targetText ||
    bindingKey(draft.binding) !== bindingKey(initial.binding)
  );
}

function messageOf(
  problem: Problem,
  unit: TargetUnit,
  t: WebTranslator<"goals.flyout.errors">,
): string {
  switch (problem.field) {
    case "name":
      return t("nameRequired");
    case "currency":
      return t("currencyRequired");
    case "filters":
      return t("tooManyFilters");
    case "target":
      return problem.message === "required"
        ? t("targetRequired")
        : unit.kind === "percent"
          ? t("targetRangePercent")
          : t("targetRange");
  }
}
