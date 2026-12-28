import type { StudioProblem } from "@/lib/studio-document";

import { slideTargetId, widgetTargetId } from "./studio-targets";

// The problems list's model (spec "Problems"): where a problem of the
// draft leads, on the canvas or in the rail, and the inspector tab that
// holds its fields.

/** Where a problem leads: its widget on the canvas, else its slide's row. */
export function problemTarget(problem: StudioProblem): string | undefined {
  if (problem.widgetId) return widgetTargetId(problem.widgetId);
  if (problem.slideId) return slideTargetId(problem.slideId);
  return undefined;
}

/** The inspector tab a problem's fields sit in. */
export function problemTab(
  problem: StudioProblem,
): "data" | "layout" | "slide" | "dashboard" {
  if (problem.widgetId) return problem.tab ?? "data";
  return problem.slideId ? "slide" : "dashboard";
}
