"use client";

import {
  useCallback,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";

import { PaneDivider } from "#components/pane-divider";
import { Tabs, TabsList, TabsTrigger } from "#components/tabs";
import { BREAKPOINTS } from "#lib/breakpoints";
import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import {
  SPLIT_MAX,
  SPLIT_MIN,
  clampRatio,
  ratioAfterKey,
} from "#lib/split-ratio";

export type SplitPaneProps = {
  /** The divider's accessible name ("Resize panes"). */
  label: string;
  /** The form, at the left. */
  start: ReactNode;
  /** The preview, at the right. */
  end: ReactNode;
  /** The start pane's share (0.25 to 0.75), controlled. */
  ratio?: number;
  /** The start pane's share at first, uncontrolled; 0.5 by default. */
  defaultRatio?: number;
  /**
   * A new share chosen by the user: once per key press, double click or
   * finished drag (not per pointer move). The app stores it.
   */
  onRatioChange?: (ratio: number) => void;
  /**
   * Below 1020 px the panes stack behind tabs: the tab list's name and
   * the two tabs' names.
   */
  stackedLabels: { label: string; startLabel: string; endLabel: string };
  /**
   * The pane shown while stacked, controlled ("start" by default,
   * uncontrolled): an editor brings its form forward to show a problem
   * there. Side by side both show, whatever it says.
   */
  pane?: "start" | "end";
  /** The user chose the other stacked pane (its tab). */
  onPaneChange?: (pane: "start" | "end") => void;
} & NativeAttributes;

const percent = (ratio: number) => Math.round(ratio * 100);
/** The end pane's share, rounded like the start's. */
const rest = (ratio: number) => Math.round((1 - ratio) * 10_000) / 10_000;

/** Whether the panes are stacked (below the narrow breakpoint). */
function subscribeNarrow(change: () => void) {
  const query = window.matchMedia(`(min-width: ${BREAKPOINTS.narrow}px)`);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}
const isStacked = () =>
  !window.matchMedia(`(min-width: ${BREAKPOINTS.narrow}px)`).matches;

/*
 * Two panes side by side with a draggable divider between them (an
 * editor's form and its live preview). Each pane scrolls on its own. The
 * split is a pair of CSS variables on the body: a drag writes them
 * straight to the DOM on every pointer move, so neither pane re-renders
 * while it moves, and reports the result once, on release.
 *
 * Below 1020 px (`narrow`) the divider goes and the panes stack behind
 * two tabs. Both panes stay mounted in both forms, so the hidden one
 * keeps its state and its scroll position (it is made invisible, not
 * removed or set to display: none).
 *
 * Layout is CSS only, so the first paint is right at every width; the
 * roles follow the width after hydration: tab panels when stacked,
 * named groups side by side.
 *
 * It fills its container, which needs a definite width and height (a
 * page body, a grid cell, a box with a height): in a shrink-to-fit
 * parent (inline-block, a float, an auto-sized absolute box or flex
 * item without a width) the panes collapse, as their content does not
 * size them.
 */
export function SplitPane(props: SplitPaneProps) {
  const {
    label,
    start,
    end,
    ratio,
    defaultRatio = 0.5,
    onRatioChange,
    stackedLabels: text,
    pane: shownPane,
    onPaneChange,
    ...native
  } = props;
  const [own, setOwn] = useState(() => clampRatio(defaultRatio));
  /*
   * Controlled: a reported split stays on screen until the parent renders
   * again (React hands a component re-rendering for its own state the
   * same props object, and a parent's render a new one). A parent that
   * stores the split later (asynchronously) never shows the old split in
   * between; one that renders without taking it snaps back.
   */
  const [held, setHeld] = useState<{
    ratio: number;
    props: SplitPaneProps;
  } | null>(null);
  const current =
    ratio === undefined
      ? own
      : held && held.props === props
        ? held.ratio
        : clampRatio(ratio);
  const [ownTab, setOwnTab] = useState<"start" | "end">("start");
  const tab = shownPane ?? ownTab;
  const setTab = (next: "start" | "end") => {
    if (shownPane === undefined) setOwnTab(next);
    onPaneChange?.(next);
  };
  const stacked = useSyncExternalStore(subscribeNarrow, isStacked, () => false);
  const id = useId();
  const bodyRef = useRef<HTMLDivElement>(null);

  const commit = useCallback(
    (next: number) => {
      if (next === current) return;
      if (ratio === undefined) setOwn(next);
      else setHeld({ ratio: next, props });
      onRatioChange?.(next);
    },
    [current, ratio, onRatioChange, props],
  );

  /** The split on screen without a render (during a drag). */
  const paint = (next: number) => {
    bodyRef.current?.style.setProperty("--split-start", String(next));
    bodyRef.current?.style.setProperty("--split-end", String(rest(next)));
  };

  /** The share for the divider's centre at `centre` (client px). */
  const ratioAt = (centre: number, handle: HTMLElement) => {
    const body = bodyRef.current;
    if (!body) return null;
    const box = body.getBoundingClientRect();
    const width = handle.offsetWidth;
    const room = box.width - width;
    if (room <= 0) return null;
    return clampRatio((centre - box.left - width / 2) / room);
  };

  const tabId = (side: "start" | "end") => `${id}-${side}-tab`;
  const paneId = (side: "start" | "end") => `${id}-${side}`;

  /*
   * A pane is two boxes. The outer one is the flex item, its width
   * exactly its share of the ratio, with inline-size containment, so its
   * content never widens it (a long unbroken value scrolls instead, even
   * when SplitPane sits in a grid or flex item without min-w-0). The
   * inner one scrolls. Neither has padding or margin and nothing paints
   * outside SplitPane's own box: a focused pane draws its ring inside
   * itself, and the content gives the focus rings of controls at its
   * edges their room (padding of its own), so it can sit flush.
   */
  const pane = (side: "start" | "end", content: ReactNode) => {
    const inactive = tab !== side;
    return (
      <div
        data-slot="split-pane-pane"
        data-inactive={inactive || undefined}
        className={cn(
          "flex min-h-0 min-w-0 flex-col contain-inline-size",
          // Stacked: the chosen pane fills the body, the other stays
          // laid out underneath it, invisible (keeps its scroll).
          "max-narrow:flex-1 max-narrow:data-inactive:invisible max-narrow:data-inactive:absolute max-narrow:data-inactive:inset-0",
          // Side by side: the shares from the body's variables.
          "narrow:basis-0",
          side === "start"
            ? "narrow:grow-(--split-start)"
            : "narrow:grow-(--split-end)",
          // Hover looks inside the panes do not flicker during a drag.
          "group-data-dragging/split:pointer-events-none",
        )}
      >
        <div
          id={paneId(side)}
          data-slot="split-pane-scroll"
          role={stacked ? "tabpanel" : "group"}
          aria-labelledby={tabId(side)}
          // A tab stop in both forms: a pane that scrolls must scroll by
          // keyboard too, also when nothing inside it takes the focus
          // (a preview table, a long value).
          tabIndex={stacked && inactive ? undefined : 0}
          inert={stacked && inactive}
          className="min-h-0 flex-1 overflow-auto rounded-small outline-none focus-visible:focus-ring-inset"
        >
          {content}
        </div>
      </div>
    );
  };

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => setTab(value as "start" | "end")}
      data-slot="split-pane"
      className="h-full min-h-0 gap-3 narrow:gap-0"
    >
      <TabsList aria-label={text.label} className="shrink-0 narrow:hidden">
        {/* Stacked below 1020 px, a tablet's width: the tabs are a
            finger's 44 px there too, not only below 720 px. */}
        <TabsTrigger
          value="start"
          id={tabId("start")}
          aria-controls={paneId("start")}
          className="min-h-11"
        >
          {text.startLabel}
        </TabsTrigger>
        <TabsTrigger
          value="end"
          id={tabId("end")}
          aria-controls={paneId("end")}
          className="min-h-11"
        >
          {text.endLabel}
        </TabsTrigger>
      </TabsList>
      <div
        ref={bodyRef}
        data-slot="split-pane-body"
        style={
          {
            "--split-start": String(current),
            "--split-end": String(rest(current)),
          } as CSSProperties
        }
        className={cn(
          "group/split relative flex min-h-0 flex-1 flex-col narrow:flex-row",
          "data-dragging:cursor-col-resize data-dragging:select-none",
        )}
      >
        {pane("start", start)}
        <PaneDivider
          slotPrefix="split-pane"
          label={label}
          controls={paneId("start")}
          value={current}
          valueMin={percent(SPLIT_MIN)}
          valueMax={percent(SPLIT_MAX)}
          announce={(value) => ({
            now: percent(value),
            text: `${percent(value)} %`,
          })}
          valueAfterKey={ratioAfterKey}
          valueAtPointer={ratioAt}
          resetValue={0.5}
          onPreview={paint}
          onDraggingChange={(on) =>
            bodyRef.current?.toggleAttribute("data-dragging", on)
          }
          onCommit={commit}
          className="hidden narrow:flex"
          {...native}
        />
        {pane("end", end)}
      </div>
    </Tabs>
  );
}
