"use client";

import { useEffect, useRef, useState } from "react";

import {
  createGoalRequestSchema,
  type CreateGoalRequest,
  type Goal,
  type WorkspaceMetric,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import {
  goneBy,
  kept,
  SAVED,
  useSaveConflict,
  type SaveConflict,
} from "@/components/data/editor/use-save-conflict";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import {
  ApiError,
  apiErrorMessage,
  createGoal,
  fetchGoal,
  updateGoal,
} from "@/lib/api";
import {
  initialBinding,
  parseTargetInput,
  targetFromDisplay,
  targetInputText,
  targetProblemText,
  targetUnit,
  type GoalBinding,
  type TargetProblem,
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

/** A field of the flyout; `form` is a problem of no one field. */
export type GoalFormField = "name" | "currency" | "target" | "filters" | "form";
/** Why a field keeps the goal from being sent. */
export type GoalProblemMessage =
  | "required"
  | "range"
  | "tooMany"
  | "format"
  | "ambiguous"
  | "precision"
  | "tooLarge"
  | "valueTooLong"
  | "invalid";
type Problem = {
  field: GoalFormField;
  message: GoalProblemMessage;
  /** The target's own problem, for its words (targetProblemText). */
  target?: TargetProblem;
};

type GoalInput = {
  name: string;
  binding: GoalBinding;
  targetText: string;
  unit: TargetUnit;
  /** The reader's language: how the target is written (parseTargetInput). */
  locale?: Locale;
  /**
   * The stored target as its field showed it on open: while the text and
   * the unit are the same, that target is sent as stored, unread (#1257
   * re-review N1: a stored target finer than the field shows must not
   * change, nor be refused, on a save that did not touch it).
   */
  stored?: { text: string; unit: TargetUnit; value: number };
};

const sameUnit = (a: TargetUnit, b: TargetUnit) =>
  JSON.stringify(a) === JSON.stringify(b);

/** The stored target when its text and unit are untouched, else null. */
function untouchedTarget(input: GoalInput): number | null {
  const { stored } = input;
  return stored &&
    stored.text === input.targetText &&
    sameUnit(stored.unit, input.unit)
    ? stored.value
    : null;
}

/** The field a problem of the contract belongs to, by its path. */
function fieldOf(path: readonly PropertyKey[]): GoalFormField {
  switch (path[0]) {
    case "name":
      return "name";
    case "displayCurrency":
      return "currency";
    case "dimensions":
      return "filters";
    case "target":
      return "target";
    default:
      // The connection, metric, aggregation or period: no one field
      // says it, the form does.
      return "form";
  }
}

/** Every problem of the input, in the order of the flyout's fields. */
function goalProblems(input: GoalInput): Problem[] {
  const problems: Problem[] = [];
  if (input.name.trim() === "")
    problems.push({ field: "name", message: "required" });
  // A per-currency amount needs one fixed currency (else the server
  // answers currency_required): one exactly, or converted into one.
  if (input.unit.kind === "currency_missing")
    problems.push({ field: "currency", message: "required" });
  if (Object.keys(input.binding.dimensions).length > MAX_GOAL_FILTERS)
    problems.push({ field: "filters", message: "tooMany" });
  if (untouchedTarget(input) === null) {
    const target = parseTargetInput(
      input.targetText,
      input.unit,
      input.locale ?? "en",
    );
    if (!target.ok)
      problems.push({ field: "target", message: target.problem, target });
  }
  if (problems.length > 0) return problems;
  // What the server would refuse about the body, from its own contract,
  // each at the field it concerns.
  const checked = createGoalRequestSchema.safeParse(bodyOf(input));
  if (!checked.success)
    for (const issue of checked.error.issues) {
      const field = fieldOf(issue.path);
      if (problems.some((problem) => problem.field === field)) continue;
      problems.push({
        field,
        message:
          field === "target"
            ? "range"
            : field === "name" && input.name.trim() === ""
              ? "required"
              : // A filter's value over the contract's length; any other
                // problem of the filters (a dimension's name) is not
                // about a value.
                field === "filters" &&
                  issue.code === "too_big" &&
                  issue.path.length === 2
                ? "valueTooLong"
                : "invalid",
      });
    }
  return problems;
}

/** The body of a valid input (the name trimmed, the dimensions whole). */
function bodyOf(input: GoalInput): CreateGoalRequest {
  const { binding } = input;
  return {
    name: input.name.trim(),
    connectionId: binding.connectionId,
    metricKey: binding.metricKey,
    aggregation: binding.aggregation,
    period: binding.period,
    dimensions: binding.dimensions,
    displayCurrency: binding.displayCurrency,
    target:
      untouchedTarget(input) ??
      targetFromDisplay(input.targetText, input.unit, input.locale ?? "en")!,
  };
}

/**
 * The request a goal's input makes, or the first field that keeps it from
 * being sent. The name is trimmed; the dimensions are sent whole, so
 * filters the form does not show (or did not touch) stay as they were.
 * The target is read in `locale` (parseTargetInput), English by default,
 * unless it is the stored one untouched (`stored`).
 */
export function goalRequest(
  input: GoalInput,
):
  | { ok: true; body: CreateGoalRequest }
  | { ok: false; field: GoalFormField; message: GoalProblemMessage } {
  const [problem] = goalProblems(input);
  if (problem)
    return { ok: false, field: problem.field, message: problem.message };
  return { ok: true, body: bodyOf(input) };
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

/** A goal's target as its field shows it (targetInputText). */
function targetText(
  goal: Goal | null,
  metrics: readonly WorkspaceMetric[],
  locale: Locale,
): string {
  if (!goal) return "";
  const metric = findMetric(metrics, goal);
  return targetInputText(
    goal.target,
    targetUnit(metric?.unit ?? "", goal),
    locale,
  );
}

type Draft = {
  /** Which opening of which goal the draft belongs to. */
  key: string;
  /**
   * The goal as loaded; a newer version replaces it only while the draft
   * is clean, or by a save conflict's "Load theirs".
   */
  base: Goal | null;
  name: string;
  binding: GoalBinding | null;
  targetText: string;
  errors: Partial<Record<GoalFormField, string>>;
  error: string | null;
  /** Saved: clean from then on, whatever the fields say. */
  saved: boolean;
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
    error: null,
    saved: false,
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
  /**
   * A save met a newer version (409, #1207): the input stays, and the
   * choice's Banner offers Load theirs or Save mine anyway.
   */
  conflict: SaveConflict;
  /** Any other failure of the last save, in words. */
  error: string | null;
  /** Sends the goal; the saved goal, or null when nothing was saved. */
  save(): Promise<Goal | null>;
};

/**
 * The state of the goal flyout's form for `goal` (null: a new goal).
 * A new opening (`session`) or another goal starts a new draft; a new
 * version of the same goal replaces the draft only while it is clean or
 * by a save conflict's "Load theirs", never under someone's input. A new goal nobody
 * touched is not unsaved.
 */
export function useGoalForm(input: {
  workspaceId: string;
  goal: Goal | null;
  metrics: readonly WorkspaceMetric[];
  /** Counts the flyout's openings: each starts a new draft. */
  session?: number;
  /** A save conflict's "Save mine anyway" saved: as after a save. */
  onSaved?: (goal: Goal) => void;
  /** The flyout's way out (Close), offered when the goal is gone. */
  leave?: { label: string; onLeave: () => void };
}): GoalForm {
  const { workspaceId, goal, metrics } = input;
  const t = useT("goals.flyout.errors");
  const conflictText = useT("data");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const key = `${input.session ?? 0}|${goal?.id ?? "new"}`;
  const [draft, setDraft] = useState<Draft>(() =>
    draftOf(key, goal, metrics, locale),
  );
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  let current = draft;
  // A new draft may send again (the last one's save keeps busy set).
  useEffect(() => {
    busy.current = false;
  }, [key]);
  if (draft.key !== key) {
    current = draftOf(key, goal, metrics, locale);
    setDraft(current);
  } else if (
    goal &&
    draft.base &&
    goal.version > draft.base.version &&
    !changed(draft, initialFor(draft, goal, metrics, locale))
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

  // Someone else saved first (#1207): the input stays; the reader loads
  // theirs or saves the input over it, naming the version there now. The
  // choice belongs to this draft (an opening of this goal): `key`.
  const conflict = useSaveConflict({
    key,
    errorText: (cause) => apiErrorMessage(cause, locale),
    // The goal itself gone; a metric that left (tile_metric_not_found) is
    // an ordinary refusal.
    isGone: goneBy("goal_not_found"),
    leave: input.leave ?? { label: "", onLeave: () => {} },
    overwrite: async (signal) => {
      const id = current.base?.id;
      if (busy.current || !id) return kept();
      // The checks a normal save runs: they mark what stops it.
      const request = prepare();
      if (!request) return kept(conflictText("saveConflict.fixFirst"));
      const found = await fetchGoal(workspaceId, id);
      if (signal.aborted) return kept();
      if (!found) throw new ApiError(404, "goal_not_found");
      let saved: Goal | null;
      try {
        saved = await send(request, found.goal.version, signal);
      } catch (cause) {
        // A refusal of a field (a taken name) goes to its field.
        if (placeRefusal(cause))
          return kept(conflictText("saveConflict.fixFirst"));
        throw cause;
      }
      if (!saved || signal.aborted) return kept();
      input.onSaved?.(saved);
      return SAVED;
    },
    load: async (signal) => {
      const id = current.base?.id;
      if (!id) return;
      const found = await fetchGoal(workspaceId, id);
      if (signal.aborted) return;
      if (!found) throw new ApiError(404, "goal_not_found");
      setDraft(draftOf(key, found.goal, metrics, locale));
      // The list behind the flyout shows their version too, once the
      // flyout has closed (useRouteRefresh, #1378).
      refreshRoute();
    },
  });

  /** The request the input makes, or null with its problems marked. */
  function prepare() {
    if (!current.binding) return null;
    const base = current.base;
    const input: GoalInput = {
      name: current.name,
      binding: current.binding,
      targetText: current.targetText,
      unit,
      locale,
      ...(base
        ? {
            stored: {
              text: targetText(base, metrics, locale),
              unit: targetUnit(findMetric(metrics, base)?.unit ?? "", base),
              value: base.target,
            },
          }
        : {}),
    };
    const problems = goalProblems(input);
    if (problems.length > 0) {
      const errors: Draft["errors"] = {};
      let general: string | null = null;
      for (const problem of problems) {
        const text = messageOf(problem, unit, locale, t);
        if (problem.field === "form") general ??= text;
        else errors[problem.field] ??= text;
      }
      update(() => ({ errors, error: general }));
      return null;
    }
    const request = goalRequest(input);
    return request.ok ? request : null;
  }

  /**
   * Sends the goal, naming `version` (the one it was loaded at, or the
   * one there now for "Save mine anyway"); the saved goal, or it rejects.
   * Nothing of an answer that arrives after `signal` aborted is applied.
   */
  async function send(
    request: Extract<ReturnType<typeof goalRequest>, { ok: true }>,
    version: number | undefined,
    signal?: AbortSignal,
  ): Promise<Goal | null> {
    const base = current.base;
    busy.current = true;
    let succeeded = false;
    setSaving(true);
    update(() => ({ error: null }));
    try {
      const { goal: saved } = base
        ? await updateGoal(workspaceId, base.id, {
            ...request.body,
            version: version ?? base.version,
          })
        : await createGoal(workspaceId, request.body);
      if (signal?.aborted) return null;
      // Clean before the caller navigates: no question on the way. The
      // draft stays sent: a click while the flyout slides out sends
      // nothing (busy stays set until the next draft).
      succeeded = true;
      update(() => ({ saved: true }));
      return saved;
    } finally {
      if (!succeeded) busy.current = false;
      setSaving(false);
    }
  }

  /** A refusal of a field (a taken name, a missing currency): true. */
  function placeRefusal(cause: unknown): boolean {
    if (cause instanceof ApiError && cause.code === "goal_name_taken") {
      update((draft) => ({
        errors: { ...draft.errors, name: apiErrorMessage(cause, locale) },
      }));
      return true;
    }
    if (cause instanceof ApiError && cause.code === "currency_required") {
      update((draft) => ({
        errors: { ...draft.errors, currency: t("currencyRequired") },
      }));
      return true;
    }
    return false;
  }

  /** Sends the goal; the saved goal, or null when nothing was saved. */
  async function save(): Promise<Goal | null> {
    if (busy.current || !current.binding) return null;
    try {
      // While the conflict's choice is open, only its Banner overwrites.
      const outcome = await conflict.guard(async () => {
        const request = prepare();
        return request ? send(request, undefined) : null;
      });
      return outcome.status === "done" ? outcome.value : null;
    } catch (cause) {
      if (!placeRefusal(cause))
        update(() => ({ error: apiErrorMessage(cause, locale) }));
      return null;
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
    conflict,
    error: current.error,
    save,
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
  locale: Locale,
  t: WebTranslator<"goals.flyout.errors">,
): string {
  switch (problem.field) {
    case "name":
      return problem.message === "required"
        ? t("nameRequired")
        : t("nameTooLong");
    case "currency":
      return t("currencyRequired");
    case "filters":
      return problem.message === "tooMany"
        ? t("tooManyFilters")
        : problem.message === "valueTooLong"
          ? t("filterValueTooLong")
          : t("filtersInvalid");
    case "form":
      return t("invalid");
    case "target":
      return targetProblemText(
        problem.target ??
          ({
            ok: false,
            problem: problem.message === "tooLarge" ? "tooLarge" : "range",
          } as const),
        unit,
        locale,
      );
  }
}
