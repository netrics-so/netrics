import type { StoreTemplateUpdate } from "@netrics/contracts";
import type { StepState } from "@netrics/ui/components/stepper";

import { progressStep, type Stage } from "@/lib/store-updates";

/*
 * The steps of a template update, as its Stepper shows them. The step is
 * the update's state on the server (stageOf, progressStep), not the
 * person's place in a form: there is no `?step=`, and a done step is not
 * a link (spec "Page patterns used": a wizard whose step is server state).
 * Pure.
 */

export const UPDATE_STEPS = [
  "review",
  "publish",
  "copy",
  "compare",
  "switch",
] as const;

export type UpdateStep = (typeof UPDATE_STEPS)[number];

/**
 * The Stepper's steps with `current` (an index of UPDATE_STEPS) current,
 * those before it done and those after it upcoming. `current` past the
 * last step marks every step done (a finished update). No `render`.
 */
export function updateSteps(
  current: number,
  labels: Record<UpdateStep, string>,
): { id: string; label: string; state: StepState }[] {
  return UPDATE_STEPS.map((id, index) => ({
    id,
    label: labels[id],
    state:
      index < current ? "done" : index === current ? "current" : "upcoming",
  }));
}

/**
 * Where the Stepper stands (an index of UPDATE_STEPS): Review until the
 * update is applied, then progressStep's step of the applied update
 * (Publish, Copy, Switch screens; comparing and switching are one stretch,
 * so it never stands on Compare), past the end once it is finished.
 */
export function currentUpdateStep(
  stage: Stage,
  update: StoreTemplateUpdate | null,
): number {
  if (stage === "review" || !update) return 0;
  return progressStep(update) - 1;
}

/**
 * Where one dashboard of an update stands on the Stepper's Copy, Compare
 * and Switch screens: the Stepper's own rule (currentUpdateStep,
 * updateSteps) applied to the update with this dashboard alone, so a
 * dashboard's Card and the Stepper never disagree on what is done.
 */
export function dashboardStepStates(
  update: StoreTemplateUpdate,
  entry: StoreTemplateUpdate["dashboards"][number],
): Record<"copy" | "compare" | "switch", StepState> {
  const alone = { ...update, drafts: [], dashboards: [entry] };
  const states = Object.fromEntries(
    updateSteps(
      currentUpdateStep("progress", alone),
      Object.fromEntries(UPDATE_STEPS.map((id) => [id, id])) as Record<
        UpdateStep,
        string
      >,
    ).map((step) => [step.id, step.state]),
  );
  return {
    copy: states.copy!,
    compare: states.compare!,
    switch: states.switch!,
  };
}
