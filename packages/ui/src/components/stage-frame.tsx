"use client";

import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from "react";

import { IconButton } from "#components/icon-button";
import { PaneDivider } from "#components/pane-divider";
import { BREAKPOINTS } from "#lib/breakpoints";
import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { clampWidth, widthAfterKey } from "#lib/split-ratio";

/*
 * The frame of an editor that works on a picture (spec "The editor
 * frame"): a bar on top, one optional banner under it, and three regions
 * below it: the rail at the start (a <nav>), the stage in the middle (a
 * <section>) and the inspector at the end (an <aside>). It lays out,
 * sizes, scrolls, collapses and turns the inspector into a bottom sheet;
 * it knows nothing of what the editor edits.
 *
 * By the window's width (the package's breakpoints):
 *
 *   from 1,440 px (xwide)   rail 208 px, collapsible; stage padding 24 px;
 *                           inspector docked, its width the caller's
 *                           (inspectorWidthLimits, 352 px by default),
 *                           resized by a divider, collapsible
 *   1,020 to 1,439 (narrow) rail compact, 88 px, collapsible; stage
 *                           padding 16 px; inspector docked at its
 *                           minimum width, no divider, collapsible
 *   720 to 1,019 (phone)    rail compact, not collapsible; the inspector
 *                           a bottom sheet over the stage's lower part
 *   below 720 px            one column: rail, stage, inspector
 *
 * The stage's content is never narrower than 360 px from 1,440 px up:
 * the inspector shrinks to its minimum first, then the rail goes
 * compact. Nothing scrolls sideways; each region scrolls on its own.
 *
 * Layout is CSS (media queries, container units), so the first paint is
 * right at every width; what the width decides beyond looks (the hook,
 * `inert`, the divider's room) follows after hydration. The inspector
 * keeps its place in the React tree in every layout (docked and sheet
 * differ by classes and attributes only), so nothing in it remounts when
 * the window crosses a breakpoint: a half-typed field survives.
 *
 * It fills its container, which needs a definite width and height (as
 * SplitPane's): the frame is a size container for its regions.
 */

export type StageSheet = "peek" | "half" | "full";

/** ≥ 1,440 | 1,020 to 1,439 | 720 to 1,019 | below 720 px. */
export type StageFrameLayout = "wide" | "narrow" | "sheet" | "stack";

export type StageFrameProps = NativeAttributes & {
  /** The editor's top bar (its toolbar, the caller's), 56 px high. */
  bar: ReactNode;
  /** One Banner, between the bar and the regions. */
  banner?: ReactNode;
  rail: ReactNode;
  stage: ReactNode;
  inspector: ReactNode;
  /** The regions' landmark names: the <nav>, <section> and <aside>. */
  railLabel: string;
  stageLabel: string;
  inspectorLabel: string;
  /** Controlled; the caller renders the toggles in its bar. */
  railCollapsed: boolean;
  onRailCollapsedChange: (collapsed: boolean) => void;
  inspectorCollapsed: boolean;
  onInspectorCollapsedChange: (collapsed: boolean) => void;
  /**
   * The docked inspector's width from 1,440 px, in px, controlled; the
   * divider reports a new one once per key, double click or finished
   * drag (the caller keeps it, in a cookie say).
   */
  inspectorWidth: number;
  onInspectorWidthChange: (px: number) => void;
  /** `[min, max]` in px (the Studio's `[304, 480]`); min is the width from 1,020 px. */
  inspectorWidthLimits: readonly [number, number];
  /** The sheet's detent (720 to 1,019 px), controlled. */
  sheet: StageSheet;
  onSheetChange: (sheet: StageSheet) => void;
  /** Beside the sheet's handle (the selection's name). */
  sheetTitle: ReactNode;
  labels: {
    /** The divider's name. */
    divider: string;
    /** The sheet's handle: it cycles the detents. */
    sheetHandle: string;
    sheetExpand: string;
    sheetCollapse: string;
  };
  /**
   * The rail, stage and inspector are `inert` (a save in flight); the
   * bar and the banner stay live.
   */
  busy?: boolean;
};

/** The rail's widths in px: from 1,440 px, and compact. */
const RAIL_WIDE = 208;
const RAIL_COMPACT = 88;
/** The stage's least content width, and its padding from 1,440 px. */
const STAGE_MIN = 360;
const STAGE_PAD_WIDE = 24;
/** A double click on the divider. */
const INSPECTOR_DEFAULT = 352;
/** The sheet: peek's height, what full leaves above it, a drag's threshold. */
const SHEET_PEEK = 72;
const SHEET_FULL_GAP = 112;
/** What full leaves above it inside the regions (the stage's head). */
const SHEET_STAGE_HEAD = 56;
const DRAG_THRESHOLD = 4;

const QUERIES = [BREAKPOINTS.phone, BREAKPOINTS.narrow, BREAKPOINTS.xwide].map(
  (px) => `(min-width: ${px}px)`,
);

function subscribeLayout(change: () => void) {
  const lists = QUERIES.map((query) => window.matchMedia(query));
  for (const list of lists) list.addEventListener("change", change);
  return () => {
    for (const list of lists) list.removeEventListener("change", change);
  };
}

function windowLayout(): StageFrameLayout {
  const [phone, narrow, xwide] = QUERIES.map(
    (query) => window.matchMedia(query).matches,
  );
  if (!phone) return "stack";
  if (!narrow) return "sheet";
  return xwide ? "wide" : "narrow";
}

const serverLayout = (): StageFrameLayout => "wide";

type LayoutValue = { layout: StageFrameLayout; compactRail: boolean };

const LayoutContext = createContext<LayoutValue | null>(null);

/**
 * The frame's layout, for the regions' behaviour (where the focus goes,
 * which popover opens, review mode below 720 px), inside a StageFrame.
 * Right only after hydration (the server renders "wide"): what looks
 * different per layout is drawn with CSS, by the named containers
 * `stage-rail`, `stage-bar` and `stage-inspector` and the breakpoints
 * (README "Stage frame").
 */
export function useStageFrameLayout(): LayoutValue {
  const value = useContext(LayoutContext);
  if (!value)
    throw new Error("useStageFrameLayout is used inside a StageFrame only.");
  return value;
}

/** The detent nearest to a height, by the frame's heights. */
function nearestSheet(
  height: number,
  heights: Record<StageSheet, number>,
): StageSheet {
  let best: StageSheet = "peek";
  for (const sheet of ["half", "full"] as const)
    if (Math.abs(heights[sheet] - height) < Math.abs(heights[best] - height))
      best = sheet;
  return best;
}

export function StageFrame(props: StageFrameProps): ReactElement {
  const {
    bar,
    banner,
    rail,
    stage,
    inspector,
    railLabel,
    stageLabel,
    inspectorLabel,
    railCollapsed,
    onRailCollapsedChange,
    inspectorCollapsed,
    onInspectorCollapsedChange,
    inspectorWidth,
    onInspectorWidthChange,
    inspectorWidthLimits: limits,
    sheet,
    onSheetChange,
    sheetTitle,
    labels,
    busy = false,
    ...native
  } = props;
  const layout = useSyncExternalStore(
    subscribeLayout,
    windowLayout,
    serverLayout,
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLButtonElement>(null);
  const inspectorId = useId();
  const contentId = useId();

  // The frame's own width (its container's), for the room of the wide
  // panels. Unknown (null) until measured, and for a box with no width.
  const [frameWidth, setFrameWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const take = (px: number) => setFrameWidth(px > 0 ? px : null);
    take(root.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) take(entry.contentRect.width);
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  const [min, max] = limits;
  const railRoom = railCollapsed ? 0 : RAIL_WIDE;
  const stageRoom = STAGE_MIN + 2 * STAGE_PAD_WIDE;
  // The divider lies over the inspector's edge: it takes no width.
  const inspectorRoom = inspectorCollapsed ? 0 : min;
  // From 1,440 px: too narrow for the wide rail, the narrowest inspector
  // and the stage, the rail goes compact (the inspector stays at its
  // minimum).
  const squeezed =
    layout === "wide" &&
    frameWidth !== null &&
    frameWidth < railRoom + inspectorRoom + stageRoom;
  const compactRail = layout === "narrow" || layout === "sheet" || squeezed;
  // The widest inspector that leaves the stage its room.
  const widest = squeezed
    ? min
    : frameWidth === null
      ? max
      : clampWidth(frameWidth - railRoom - stageRoom, [min, max]);
  const shownWidth = clampWidth(inspectorWidth, [min, widest]);
  const sheetLayout = layout === "sheet";
  const peeking = sheetLayout && sheet === "peek";

  // CSS does the same sum for the first paint (before measuring).
  const inspectorCss = squeezed
    ? `${min}px`
    : `clamp(${min}px, calc(100cqw - ${railRoom + stageRoom}px), ${clampWidth(inspectorWidth, limits)}px)`;
  const style = {
    "--stage-rail": `${squeezed ? RAIL_COMPACT : RAIL_WIDE}px`,
    "--stage-inspector-min": `${min}px`,
    "--stage-inspector": inspectorCss,
  } as CSSProperties;

  const value = useMemo(() => ({ layout, compactRail }), [layout, compactRail]);

  // The element in the frame that last had the focus, kept while the
  // browser drops the focus because the breakpoint's CSS hid it (a
  // collapsed region at the new width): that CSS applies before the
  // frame hears of the change. Left for nothing while it still showed (a
  // press on an empty spot), or for something outside the frame, it is
  // forgotten. A caller's own focus handlers still run (fix round 1, M1).
  const lastFocus = useRef<HTMLElement | null>(null);
  const own = native as {
    onFocus?: (event: FocusEvent<HTMLDivElement>) => void;
    onBlur?: (event: FocusEvent<HTMLDivElement>) => void;
  };
  const onFocusIn = (event: FocusEvent<HTMLDivElement>) => {
    own.onFocus?.(event);
    lastFocus.current = event.target as HTMLElement;
  };
  const onFocusOut = (event: FocusEvent<HTMLDivElement>) => {
    own.onBlur?.(event);
    const element = event.target as HTMLElement;
    const next = event.relatedTarget as Node | null;
    if (next !== null) {
      if (!rootRef.current?.contains(next)) lastFocus.current = null;
      return;
    }
    const showing =
      typeof element.checkVisibility === "function"
        ? element.checkVisibility()
        : true;
    if (showing) lastFocus.current = null;
  };
  // A region opened for the focus it held gets it back once it shows.
  const refocus = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const element = refocus.current;
    if (!element) return;
    if (
      (railCollapsed && railRef.current?.contains(element)) ||
      (inspectorCollapsed && asideRef.current?.contains(element))
    )
      return;
    refocus.current = null;
    if (element.isConnected && document.activeElement !== element)
      element.focus();
  }, [railCollapsed, inspectorCollapsed]);

  // A region the frame hides as the window crosses a breakpoint never
  // takes the focus (and a half-typed field) with it: a collapsed rail or
  // inspector holding the focus opens again (the tablet showed it, the
  // sheet has no collapsed state), and a focused divider below 1,440 px
  // hands the focus to the inspector.
  const shown = useRef(layout);
  useLayoutEffect(() => {
    if (shown.current === layout) return;
    shown.current = layout;
    // A focus kept for a region that did not open is not given later.
    refocus.current = null;
    // Dropped by the browser as the region hid: its last focus, which
    // gets the focus back once its region opens.
    const focused = document.activeElement;
    const dropped = !focused || focused === document.body;
    const active = dropped ? lastFocus.current : focused;
    if (!active?.isConnected) return;
    if (
      layout !== "wide" &&
      active.getAttribute("data-slot") === "stage-frame-handle" &&
      asideRef.current?.contains(active)
    )
      asideRef.current.focus();
    if (layout !== "wide" && layout !== "narrow") return;
    const reopen = (change: (collapsed: boolean) => void) => {
      if (dropped) refocus.current = active as HTMLElement;
      change(false);
    };
    if (railCollapsed && railRef.current?.contains(active))
      reopen(onRailCollapsedChange);
    if (inspectorCollapsed && asideRef.current?.contains(active))
      reopen(onInspectorCollapsedChange);
  }, [
    layout,
    railCollapsed,
    inspectorCollapsed,
    onRailCollapsedChange,
    onInspectorCollapsedChange,
  ]);

  // A peeking sheet's content is inert: the focus inside it goes to the
  // handle instead of being lost (Escape does this too).
  useLayoutEffect(() => {
    if (!peeking) return;
    const content = contentRef.current;
    if (content && content.contains(document.activeElement))
      handleRef.current?.focus();
  }, [peeking]);

  /* The divider: the inspector's width from 1,440 px. */
  const previewWidth = (px: number) =>
    rootRef.current?.style.setProperty(
      "--stage-inspector",
      px === shownWidth ? inspectorCss : `${px}px`,
    );
  const widthAt = (centre: number) => {
    const aside = asideRef.current;
    if (!aside) return null;
    const right = aside.getBoundingClientRect().right;
    // The divider is centred on the inspector's start edge.
    return clampWidth(right - centre, [min, widest]);
  };

  /* The sheet's handle: Enter, Space and a click cycle; a drag settles. */
  const descending = useRef(false);
  const cycle = () => {
    const next: StageSheet =
      sheet === "peek"
        ? "half"
        : sheet === "full"
          ? "half"
          : descending.current
            ? "peek"
            : "full";
    descending.current = sheet === "full";
    onSheetChange(next);
  };
  const sheetDrag = useRef<{
    y: number;
    height: number;
    full: number;
    moved: boolean;
  } | null>(null);
  const afterDrag = useRef(false);

  const sheetHeights = (): Record<StageSheet, number> => {
    const frame = rootRef.current?.getBoundingClientRect().height ?? 0;
    const body = bodyRef.current?.getBoundingClientRect().height ?? 0;
    return {
      peek: SHEET_PEEK,
      half: frame / 2,
      full: Math.min(frame - SHEET_FULL_GAP, body - SHEET_STAGE_HEAD),
    };
  };

  const onHandlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    afterDrag.current = false;
    if (event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    sheetDrag.current = {
      y: event.clientY,
      height: asideRef.current?.getBoundingClientRect().height ?? SHEET_PEEK,
      full: sheetHeights().full,
      moved: false,
    };
  };
  const onHandlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const state = sheetDrag.current;
    const aside = asideRef.current;
    if (!state || !aside) return;
    const moved = state.y - event.clientY;
    if (!state.moved && Math.abs(moved) < DRAG_THRESHOLD) return;
    state.moved = true;
    aside.toggleAttribute("data-dragging", true);
    const height = Math.min(
      Math.max(state.height + moved, SHEET_PEEK),
      Math.max(state.full, SHEET_PEEK),
    );
    aside.style.height = `${Math.round(height)}px`;
  };
  const endSheetDrag = (keep: boolean) => {
    const state = sheetDrag.current;
    const aside = asideRef.current;
    sheetDrag.current = null;
    if (!state?.moved || !aside) return;
    const height = aside.getBoundingClientRect().height;
    const shown = Number.parseFloat(aside.style.height) || height;
    aside.style.height = "";
    aside.toggleAttribute("data-dragging", false);
    afterDrag.current = true;
    if (!keep) return;
    const next = nearestSheet(shown, sheetHeights());
    descending.current = false;
    if (next !== sheet) onSheetChange(next);
  };
  const onHandleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    // Handled here, not by the click the key would make: one step per key.
    event.preventDefault();
    cycle();
  };
  const onHandleClick = () => {
    if (afterDrag.current) {
      afterDrag.current = false;
      return;
    }
    cycle();
  };

  const onInspectorKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!sheetLayout || event.key !== "Escape" || event.defaultPrevented)
      return;
    // Not from a popup opened inside (a Select's list): that Escape
    // closes the popup only.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (sheet !== "peek") onSheetChange("peek");
    descending.current = false;
    handleRef.current?.focus();
  };

  const placement =
    layout === "sheet" ? "sheet" : layout === "stack" ? "column" : "docked";

  return (
    <LayoutContext.Provider value={value}>
      <div
        {...native}
        ref={rootRef}
        data-slot="stage-frame"
        data-layout={layout}
        aria-busy={busy || undefined}
        onFocus={onFocusIn}
        onBlur={onFocusOut}
        style={style}
        className={cn(
          "group/frame flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden [container-type:size]",
          "data-dragging:cursor-col-resize data-dragging:select-none",
        )}
      >
        <div
          data-slot="stage-frame-bar"
          className="@container/stage-bar flex min-h-14 min-w-0 shrink-0 items-center border-b border-line bg-surface px-3 phone:px-4"
        >
          {bar}
        </div>
        {banner ? (
          <div
            data-slot="stage-frame-banner"
            className="shrink-0 px-4 py-3 xwide:px-6"
          >
            {banner}
          </div>
        ) : null}
        <div
          ref={bodyRef}
          data-slot="stage-frame-body"
          className={cn(
            "relative flex min-h-0 min-w-0 flex-1",
            // One column below 720 px: the regions one under the other,
            // the frame's body scrolls.
            "max-phone:flex-col max-phone:overflow-auto max-phone:overscroll-contain",
          )}
        >
          <nav
            ref={railRef}
            aria-label={railLabel}
            data-slot="stage-frame-rail"
            data-compact={compactRail || undefined}
            data-collapsed={railCollapsed || undefined}
            inert={busy}
            className={cn(
              // A named container: rows draw their compact form by its
              // width (`@max-[159px]/stage-rail:`), right at first paint.
              "@container/stage-rail flex min-h-0 min-w-0 shrink-0 flex-col overflow-auto overscroll-contain bg-surface",
              "max-phone:overflow-visible max-phone:border-b max-phone:border-line-soft",
              "phone:border-e phone:border-line-soft",
              "phone:w-22 xwide:w-(--stage-rail)",
              // Collapsible from 1,020 px; the tablet keeps its rail.
              "narrow:data-collapsed:hidden",
            )}
          >
            {rail}
          </nav>
          <section
            aria-label={stageLabel}
            data-slot="stage-frame-stage"
            data-sheet={sheet}
            inert={busy || (sheetLayout && sheet === "full")}
            className={cn(
              "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-auto overscroll-contain bg-subtle p-4 xwide:p-6",
              "max-phone:flex-none max-phone:overflow-visible",
              // Over the sheet: it ends at the sheet's top edge, at full
              // it keeps half's size behind it.
              "phone:max-narrow:mb-[calc(4.5rem+env(safe-area-inset-bottom))] phone:max-narrow:data-[sheet=full]:mb-[50cqh] phone:max-narrow:data-[sheet=half]:mb-[50cqh]",
              "phone:max-narrow:transition-[margin] phone:max-narrow:duration-base phone:max-narrow:ease-standard",
            )}
          >
            {stage}
          </section>
          <aside
            ref={asideRef}
            id={inspectorId}
            aria-label={inspectorLabel}
            data-slot="stage-frame-inspector"
            data-placement={placement}
            data-sheet={sheet}
            data-collapsed={inspectorCollapsed || undefined}
            inert={busy}
            tabIndex={-1}
            onKeyDown={onInspectorKeyDown}
            className={cn(
              // A named container for the inspector's content.
              "@container/stage-inspector relative flex min-h-0 min-w-0 flex-col bg-surface outline-none",
              "max-phone:shrink-0 max-phone:border-t max-phone:border-line-soft",
              // 720 to 1,019 px: a sheet over the stage's lower part, the
              // rail beside it.
              "phone:max-narrow:absolute phone:max-narrow:right-0 phone:max-narrow:bottom-0 phone:max-narrow:z-10",
              "phone:max-narrow:left-22",
              // Its shadow only above it, never on the rail beside it.
              "phone:max-narrow:rounded-t-layer phone:max-narrow:border-t phone:max-narrow:border-line phone:max-narrow:shadow-layer phone:max-narrow:[clip-path:inset(-32px_0_0_0)]",
              "phone:max-narrow:pb-[env(safe-area-inset-bottom)] phone:max-narrow:h-[calc(4.5rem+env(safe-area-inset-bottom))] phone:max-narrow:data-[sheet=half]:h-[50cqh] phone:max-narrow:data-[sheet=full]:h-[min(calc(100cqh-112px),calc(100%-56px))]",
              "phone:max-narrow:transition-[height] phone:max-narrow:duration-base phone:max-narrow:ease-standard data-dragging:transition-none",
              // Docked from 1,020 px.
              "narrow:shrink-0 narrow:border-s narrow:border-line-soft narrow:w-(--stage-inspector-min) xwide:w-(--stage-inspector)",
              "narrow:data-collapsed:hidden",
            )}
          >
            <PaneDivider
              slotPrefix="stage-frame"
              label={labels.divider}
              controls={inspectorId}
              value={shownWidth}
              valueMin={min}
              valueMax={widest}
              announce={(px) => ({ now: px, text: `${px} px` })}
              valueAfterKey={(px, key) => widthAfterKey(px, key, [min, widest])}
              valueAtPointer={widthAt}
              resetValue={clampWidth(INSPECTOR_DEFAULT, [min, widest])}
              onPreview={previewWidth}
              onDraggingChange={(on) =>
                rootRef.current?.toggleAttribute("data-dragging", on)
              }
              onCommit={onInspectorWidthChange}
              overlay
              // Over the inspector's start edge, straddling it: no width of
              // its own, so the stage keeps every pixel.
              className="absolute inset-y-0 -left-[9px] z-10 hidden xwide:flex"
            />
            <div
              data-slot="stage-frame-sheet-head"
              className="hidden shrink-0 flex-col phone:max-narrow:flex"
            >
              <button
                ref={handleRef}
                type="button"
                aria-label={labels.sheetHandle}
                aria-controls={contentId}
                aria-expanded={sheet !== "peek"}
                data-slot="stage-frame-sheet-handle"
                onKeyDown={onHandleKeyDown}
                onClick={onHandleClick}
                onPointerDown={onHandlePointerDown}
                onPointerMove={onHandlePointerMove}
                onPointerUp={() => endSheetDrag(true)}
                onPointerCancel={() => endSheetDrag(false)}
                onLostPointerCapture={() => endSheetDrag(true)}
                className={cn(
                  "group/sheet-handle flex h-6 w-full cursor-grab touch-none items-end justify-center rounded-t-layer outline-none select-none",
                  "focus-visible:focus-ring-inset active:cursor-grabbing",
                )}
              >
                <span
                  aria-hidden="true"
                  className="h-1 w-9 rounded-full bg-ink-faint transition-colors duration-fast ease-standard group-hover/sheet-handle:bg-ink-muted group-focus-visible/sheet-handle:bg-ink-muted"
                />
              </button>
              <div className="flex min-h-11 min-w-0 items-center gap-2 ps-4 pe-2 pb-1">
                <div className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                  {sheetTitle}
                </div>
                <IconButton
                  variant="ghost"
                  icon="chevron-down"
                  label={
                    sheet === "peek" ? labels.sheetExpand : labels.sheetCollapse
                  }
                  aria-controls={contentId}
                  // Its name changes with the state; it says the state too,
                  // as the handle above does.
                  aria-expanded={sheet !== "peek"}
                  onClick={() => {
                    descending.current = false;
                    onSheetChange(sheet === "peek" ? "half" : "peek");
                  }}
                  className={cn(
                    "[&_svg]:transition-transform [&_svg]:duration-base [&_svg]:ease-standard",
                    sheet === "peek" && "[&_svg]:rotate-180",
                  )}
                />
              </div>
            </div>
            <div
              ref={contentRef}
              id={contentId}
              data-slot="stage-frame-inspector-body"
              inert={peeking}
              className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain max-phone:flex-none max-phone:overflow-visible"
            >
              {inspector}
            </div>
          </aside>
        </div>
      </div>
    </LayoutContext.Provider>
  );
}
