"use client";

import { useSyncExternalStore, type ReactElement } from "react";

import {
  IssueList,
  type IssueListItem,
} from "@netrics/ui/components/issue-list";

import { useT } from "@/lib/i18n/client";
import { widgetName, type StudioProblem } from "@/lib/studio-document";

import { useStudio } from "../context/studio-context";
import {
  useOptionalStudioModel,
  type RevealPlace,
} from "../context/studio-model";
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
  const subject = (entry: UnfinishedText) => {
    const widget = slides
      .flatMap((slide) => slide.widgets)
      .find((candidate) => candidate.id === entry.widgetId);
    const name = widget ? widgetName(widget, locale) : entry.label;
    if (isFormulaDraft(entry))
      return { kind: "formula" as const, label: entry.label, widget: name };
    if (entry.widgetId)
      return { kind: "widget" as const, label: entry.label, widget: name };
    return { kind: "dashboard" as const, label: entry.label, widget: name };
  };
  const discard = (entry: UnfinishedText) => {
    unfinished.clear(entry.key);
    dispatch({ type: "announce", text: words("textDiscarded") });
    // The button goes with its item: the focus to the page's heading.
    model?.heading.current?.focus();
  };
  // Review mode (fix round 1, I2): a held text whose field review mode
  // does not have (a widget's data, format or layout field, a filter
  // formula, the Dashboard tab) says what and where it is, that a larger
  // screen finishes it, and offers to discard just that text, so Save is
  // never blocked without a way out on a phone: an item of the same list
  // with the package's item action (fix round 2, I3).
  const outOfReachItem = (entry: UnfinishedText): IssueListItem => {
    const about = subject(entry);
    const said =
      about.kind === "formula"
        ? words("heldFormula", { widget: about.widget })
        : about.kind === "widget"
          ? words("heldWidget", { label: about.label, widget: about.widget })
          : words("heldDashboard", { label: about.label });
    const short =
      about.kind === "formula"
        ? words("heldSubjectFormula", { widget: about.widget })
        : about.kind === "widget"
          ? words("heldSubjectWidget", {
              label: about.label,
              widget: about.widget,
            })
          : about.label;
    return {
      id: `unfinished:${entry.key}`,
      label: said,
      action: {
        label: words("discardText"),
        name: words("discardTextName", { subject: short }),
        onClick: () => discard(entry),
      },
    };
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
      ? extra.map(({ target: field, ...item }) => {
          const entry = (held ?? entries).find(
            (candidate) => candidate.fieldId === field,
          );
          if (entry && !reachableInReview(entry)) return outOfReachItem(entry);
          const target = entry
            ? rowOf(entry.slideId, entry.widgetId)
            : undefined;
          return target ? { ...item, target } : item;
        })
      : extra),
  ];
  if (items.length === 0) return null;

  const reveal = (
    place: RevealPlace,
    slideId: string | null,
    widgetId: string | null,
    tab: InspectorTab,
  ) => {
    // The Studio's own: it also shows a collapsed region and leaves a
    // preview for the canvas, so the list can focus the target.
    if (model) {
      model.reveal(place, { slideId, widgetId, tab });
      return;
    }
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
      reveal(
        problem.widgetId ? "canvas" : "rail",
        problem.slideId,
        problem.widgetId,
        problemTab(problem),
      );
      return;
    }
    const entry = (held ?? entries).find((item) => item.fieldId === target);
    if (entry) reveal("inspector", entry.slideId, entry.widgetId, entry.tab);
  };
  return <IssueList title={title} items={items} onReveal={onReveal} />;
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
