"use client";

import { useSyncExternalStore, type ReactElement } from "react";

import { Button } from "@netrics/ui/components/button";
import {
  IssueList,
  type IssueListItem,
} from "@netrics/ui/components/issue-list";

import { useT } from "@/lib/i18n/client";
import { widgetName, type StudioProblem } from "@/lib/studio-document";

import { useStudio } from "../context/studio-context";
import { useOptionalStudioModel } from "../context/studio-model";
import { useReviewMode } from "../session/use-review-mode";
import {
  isFormulaDraft,
  type InspectorTab,
  type UnfinishedText,
} from "../session/unfinished-texts";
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
 * the dashboard's (its own). In review mode (Task 20), which has no
 * canvas and no inspector, an item leads to its slide's row there.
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
  const review = useReviewMode();
  const words = useT("studio.review");
  const { locale } = useStudio();
  const model = useOptionalStudioModel();
  const slides = model?.draft?.slides ?? [];
  /** Review mode's target: the row of the slide that holds it. */
  const rowOf = (slideId: string | null, widgetId: string | null) => {
    const slide =
      slideId ??
      slides.find((entry) =>
        entry.widgets.some((widget) => widget.id === widgetId),
      )?.id;
    return slide ? slideTargetId(slide) : undefined;
  };
  const items: IssueListItem[] = [
    ...problems.map((problem, index) => {
      const target = review
        ? rowOf(problem.slideId, problem.widgetId)
        : problemTarget(problem);
      return {
        id: `problem:${index}`,
        label: problem.message,
        ...(target ? { target } : {}),
      };
    }),
    ...(review
      ? extra.flatMap(({ target: field, ...item }) => {
          const entry = (held ?? entries).find(
            (candidate) => candidate.fieldId === field,
          );
          // Out of reach here: listed below with its way out.
          if (entry && !reachableInReview(entry)) return [];
          const target = entry
            ? rowOf(entry.slideId, entry.widgetId)
            : undefined;
          return [target ? { ...item, target } : item];
        })
      : extra),
  ];
  // Review mode (fix round 1, I2): a held text whose field review mode
  // does not have (a widget's data, format or layout field, a filter
  // formula, the Dashboard tab) says what and where it is, that a larger
  // screen finishes it, and offers to discard just that text, so Save is
  // never blocked without a way out on a phone.
  const outOfReach = review
    ? (held ?? entries).filter(
        (entry) =>
          !reachableInReview(entry) &&
          extra.some((item) => item.id === `unfinished:${entry.key}`),
      )
    : [];
  if (items.length === 0 && outOfReach.length === 0) return null;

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
    if (review) {
      const slide = slides.find((entry) => slideTargetId(entry.id) === target);
      if (slide) dispatch({ type: "selectSlide", slideId: slide.id });
      return;
    }
    const problem = problems.find((entry) => problemTarget(entry) === target);
    if (problem) {
      reveal(problem.slideId, problem.widgetId, problemTab(problem));
      return;
    }
    const entry = (held ?? entries).find((item) => item.fieldId === target);
    if (entry) reveal(entry.slideId, entry.widgetId, entry.tab);
  };
  const where = (entry: UnfinishedText) => {
    const widget = slides
      .flatMap((slide) => slide.widgets)
      .find((candidate) => candidate.id === entry.widgetId);
    const name = widget ? widgetName(widget, locale) : entry.label;
    if (isFormulaDraft(entry)) return words("heldFormula", { widget: name });
    if (entry.widgetId)
      return words("heldWidget", { label: entry.label, widget: name });
    return words("heldDashboard", { label: entry.label });
  };
  const discard = (entry: UnfinishedText) => {
    unfinished.clear(entry.key);
    dispatch({ type: "announce", text: words("textDiscarded") });
    // The button goes with its item: the focus to the page's heading.
    model?.heading.current?.focus();
  };
  const list =
    items.length > 0 ? (
      <IssueList title={title} items={items} onReveal={onReveal} />
    ) : null;
  if (outOfReach.length === 0) return list;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {list}
      <ul
        aria-label={title}
        className="m-0 flex list-none flex-col gap-2 p-0 text-[13px] leading-5 text-ink"
      >
        {outOfReach.map((entry) => (
          <li
            key={entry.key}
            className="flex min-w-0 flex-col items-start gap-1.5 rounded-card bg-subtle px-3.5 py-3"
          >
            <p className="m-0 break-words">{where(entry)}</p>
            <Button
              size="small"
              variant="secondary"
              onClick={() => discard(entry)}
            >
              {words("discardText")}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Whether review mode has the field of a held text: a slide's own field
 * (in the slide sheet). A widget's fields but the title, a formula and
 * the Dashboard tab are not there.
 */
function reachableInReview(entry: UnfinishedText): boolean {
  return (
    entry.tab === "slide" &&
    entry.widgetId === null &&
    entry.slideId !== null &&
    !isFormulaDraft(entry)
  );
}
