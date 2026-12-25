"use client";

import { useSyncExternalStore, type ReactElement } from "react";

import {
  IssueList,
  type IssueListItem,
} from "@netrics/ui/components/issue-list";

import type { StudioProblem } from "@/lib/studio-document";

import { useStudio } from "../context/studio-context";
import type { InspectorTab, UnfinishedText } from "../session/unfinished-texts";
import { slideTargetId, widgetTargetId } from "../studio-targets";

const noItems: readonly UnfinishedText[] = [];

/** Where a problem leads: its widget on the canvas, else its slide's row. */
function problemTarget(problem: StudioProblem): string | undefined {
  if (problem.widgetId) return widgetTargetId(problem.widgetId);
  if (problem.slideId) return slideTargetId(problem.slideId);
  return undefined;
}

/** The inspector tab a problem's fields sit in. */
function problemTab(problem: StudioProblem): InspectorTab {
  return problem.widgetId ? "data" : problem.slideId ? "slide" : "dashboard";
}

/**
 * The Studio's one problems list (spec "Problems"), on the package's
 * `IssueList`: the draft's problems, then `extra` (the unfinished texts,
 * in the banner). An item leads to its widget on the canvas or its slide
 * in the rail, an unfinished text to its field: `onReveal` selects the
 * slide and the widget, switches the inspector to the tab that holds it
 * and opens the tablet's sheet to half; the list then moves the focus.
 * Used in the banner (all problems), the widget's inspector (its own) and
 * the dashboard's (its own).
 */
export function StudioProblems({
  problems,
  extra = [],
  held,
  title,
}: {
  problems: readonly StudioProblem[];
  extra?: readonly IssueListItem[];
  /**
   * The unfinished texts `extra` lists, as they count now (a held text
   * whose field moved leads to where it is): an item's link reveals its
   * widget and tab from here.
   */
  held?: readonly UnfinishedText[];
  title: string;
}): ReactElement | null {
  const { dispatch, setInspectorTab, sheet, setSheet, unfinished } =
    useStudio();
  const entries = useSyncExternalStore(
    unfinished.subscribe,
    () => unfinished.items,
    () => noItems,
  );
  const items: IssueListItem[] = [
    ...problems.map((problem, index) => {
      const target = problemTarget(problem);
      return {
        id: `problem:${index}`,
        label: problem.message,
        ...(target ? { target } : {}),
      };
    }),
    ...extra,
  ];
  if (items.length === 0) return null;

  const reveal = (
    slideId: string | null,
    widgetId: string | null,
    tab: InspectorTab,
  ) => {
    if (slideId) dispatch({ type: "selectSlide", slideId });
    dispatch({ type: "selectWidget", widgetId });
    setInspectorTab(tab);
    if (sheet === "peek") setSheet("half");
  };
  const onReveal = (target: string) => {
    const problem = problems.find((entry) => problemTarget(entry) === target);
    if (problem) {
      reveal(problem.slideId, problem.widgetId, problemTab(problem));
      return;
    }
    const entry = (held ?? entries).find((item) => item.fieldId === target);
    if (entry) reveal(entry.slideId, entry.widgetId, entry.tab);
  };
  return <IssueList title={title} items={items} onReveal={onReveal} />;
}
