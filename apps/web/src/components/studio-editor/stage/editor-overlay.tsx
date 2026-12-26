"use client";

import { Button } from "@netrics/ui/components/button";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { cn } from "@netrics/ui/lib/cn";
import type {
  CSSProperties,
  KeyboardEvent,
  PointerEvent,
  ReactNode,
  Ref,
} from "react";

import { useT } from "@/lib/i18n/client";
import type { DragHandle } from "@/lib/studio-grid";

/*
 * The Studio's editing overlay (web UI redesign, stage 5, Task 9; spec
 * "The editing overlay"): the group over the canvas, a sibling of
 * `.editor-canvas` in the canvas box, never inside a surface root, drawn
 * with the package's tokens, light and dark. Its resting state (faint grid
 * lines on the free cells, which the wall's `studio-canvas-*` pictures
 * show) keeps the values `tv.css` gave it: 1 px `--canvas-grid`, a 4 px
 * corner. Everything that shows only on hover, focus, selection, a drag, a
 * review flag, a problem or a cut-off label is restyled. Presentation
 * only: the pointer and key code stays in `EditorCanvas`.
 *
 * Each part says its state in attributes, for its styles and its tests:
 * the group `data-moving` while a widget is dragged; a widget `data-selected`, `data-problem`, `data-dragging`, `data-cut`,
 * `data-review`; the drop outline `data-blocked`; a badge `data-kind`.
 */

/** The canvas frame's corner (`.editor-canvas` in tv.css): the overlay's clip. */
const CANVAS_CORNER = "rounded-[10px]";

/**
 * The overlay group over the canvas, at exactly its box, clipped to its
 * corner. `dragging`: a widget is being moved or resized.
 */
export function EditorOverlay({
  ref,
  label,
  dragging,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onLostPointerCapture,
  children,
}: {
  ref: Ref<HTMLDivElement>;
  label: string;
  dragging: boolean;
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLDivElement>) => void;
  onLostPointerCapture: (event: PointerEvent<HTMLDivElement>) => void;
  children: ReactNode;
}) {
  return (
    <div
      ref={ref}
      data-editor-overlay=""
      data-moving={dragging || undefined}
      role="group"
      tabIndex={-1}
      aria-label={label}
      className={cn(
        "group/overlay absolute inset-0 touch-none overflow-hidden outline-none focus-visible:focus-ring-inset",
        CANVAS_CORNER,
        dragging && "cursor-grabbing",
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onLostPointerCapture}
    >
      {children}
    </div>
  );
}

/** A cell of the 12 × 8 grid at rest: a free cell, drawn faintly. */
export function GridLine({ box }: { box: CSSProperties }) {
  return (
    <span
      data-slot="canvas-gridline"
      className="absolute rounded-[4px] border border-(--canvas-grid)"
      style={box}
    />
  );
}

/** A cell of the grid while a widget is dragged: every cell, dashed. */
export function GridCell({ box }: { box: CSSProperties }) {
  return (
    <span
      data-slot="canvas-grid-cell"
      className="absolute rounded-[4px] border border-dashed border-(--canvas-grid-strong)"
      style={box}
    />
  );
}

/** The grid's cells, under the widgets, never under the pointer. */
export function GridLayer({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      {children}
    </div>
  );
}

export type OverlayWidgetState = {
  selected: boolean;
  problem: boolean;
  dragging: boolean;
  cut: boolean;
  review: boolean;
};

/**
 * A widget's button over the canvas: transparent at rest; a 1.5 px ink
 * ring at 60 % on hover (with a 1 px surface halo at 60 %); selected or focused by keyboard, the two-tone
 * ring (2 px ink inside 1 px surface), which reads on light and dark
 * dashboard themes; a problem a 1.5 px dashed warn ring; a cut-off label
 * a warn ring; a widget waiting for review a dashed ring.
 */
export function OverlayWidget({
  id,
  widgetId,
  box,
  state,
  label,
  describedBy,
  onClick,
  onPointerDown,
  onKeyDown,
  children,
}: {
  id: string;
  widgetId: string;
  box: CSSProperties;
  state: OverlayWidgetState;
  label: string;
  describedBy: string;
  onClick: () => void;
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  children?: ReactNode;
}) {
  const { selected, problem, dragging, cut, review } = state;
  return (
    <button
      type="button"
      id={id}
      data-widget-id={widgetId}
      data-selected={selected || undefined}
      data-problem={problem || undefined}
      data-dragging={dragging || undefined}
      data-cut={cut || undefined}
      data-review={review || undefined}
      className={cn(
        "absolute cursor-pointer rounded-[6px] bg-transparent p-0 outline-none",
        "transition-shadow duration-fast ease-standard",
        "group-data-moving/overlay:cursor-grabbing",
        // At rest and on hover.
        cut && !selected && "inset-ring-[1.5px] inset-ring-warn",
        review &&
          !selected &&
          !problem &&
          "outline-[1.5px] -outline-offset-[1.5px] outline-ink/40 outline-dashed",
        // Ink alone vanishes on a dark dashboard in the light admin theme:
        // a faint surface halo outside it, as the selection's ring has.
        "hover:inset-ring-[1.5px] hover:inset-ring-ink/60 hover:ring-1 hover:ring-surface/60",
        // Selected, or focused by keyboard: the two-tone ring.
        "focus-visible:inset-ring-2 focus-visible:inset-ring-ink focus-visible:ring-1 focus-visible:ring-surface",
        selected &&
          "cursor-grab inset-ring-2 ring-1 inset-ring-ink ring-surface hover:inset-ring-2 hover:inset-ring-ink hover:ring-surface",
        problem &&
          "outline-[1.5px] -outline-offset-[1.5px] outline-warn outline-dashed",
        dragging && "opacity-50",
      )}
      style={box}
      aria-pressed={selected}
      aria-label={label}
      aria-describedby={describedBy}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    >
      {children}
    </button>
  );
}

/** Where each of the eight handles sits, and its cursor. */
const HANDLE_PLACE: Record<Exclude<DragHandle, "move">, string> = {
  n: "top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize",
  s: "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 cursor-ns-resize",
  e: "top-1/2 right-0 translate-x-1/2 -translate-y-1/2 cursor-ew-resize",
  w: "top-1/2 left-0 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize",
  ne: "top-0 right-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize",
  sw: "bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize",
  nw: "top-0 left-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize",
  se: "right-0 bottom-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize",
};

/**
 * A resize handle of the selected widget: a 10 px square (surface fill,
 * 1.5 px ink border) centred on an edge or a corner; under a coarse
 * pointer its hit area is 24 × 24 px.
 */
export function OverlayHandle({
  handle,
  onPointerDown,
}: {
  handle: Exclude<DragHandle, "move">;
  onPointerDown: (event: PointerEvent<HTMLSpanElement>) => void;
}) {
  return (
    <span
      data-handle={handle}
      aria-hidden="true"
      className={cn(
        "absolute flex size-2.5 touch-none items-center justify-center pointer-coarse:size-6",
        "before:block before:size-2.5 before:shrink-0 before:rounded-[calc(var(--radius-small)/2)] before:border-[1.5px] before:border-ink before:bg-surface before:content-['']",
        HANDLE_PLACE[handle],
      )}
      onPointerDown={onPointerDown}
    />
  );
}

/**
 * Where a dragged widget would land: a 2 px ink outline (a 1 px surface
 * ring outside it) on ink at 15 %, with its size and place in a small ink
 * label; where it may not go, in warn.
 */
export function DropOutline({
  box,
  blocked,
  label,
}: {
  box: CSSProperties;
  blocked: boolean;
  label: string;
}) {
  return (
    <div
      data-slot="canvas-drop"
      data-blocked={blocked || undefined}
      aria-hidden="true"
      className={cn(
        // The surface ring outside: it reads on dark and light slides.
        "pointer-events-none absolute rounded-[6px] border-2 ring-1 ring-surface",
        blocked ? "border-warn bg-warn/15" : "border-ink bg-ink/15",
      )}
      style={box}
    >
      <span
        data-slot="canvas-readout"
        className={cn(
          "absolute top-1.5 left-1.5 rounded-small px-2 py-0.5 text-sm font-semibold whitespace-nowrap",
          blocked ? "bg-warn text-on-ink" : "bg-ink text-on-ink",
        )}
      >
        {label}
      </span>
    </div>
  );
}

/**
 * A mark on a widget, in the manner of a `StatusChip`: a cut-off label
 * (`cut`, warning) or a widget waiting for review (`review`), at the
 * widget's bottom end; on the selected widget the cut-off hint spells out
 * the fix outside the box (`hint`), below it, or above it near the
 * slide's bottom.
 */
export function OverlayBadge({
  kind,
  above = false,
  children,
}: {
  kind: "cut" | "hint" | "review";
  above?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      data-slot="canvas-badge"
      data-kind={kind}
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inline-flex items-center gap-1.5 px-2.5 py-1 text-start text-xs leading-4 font-semibold",
        "before:size-1.5 before:shrink-0 before:rounded-full before:bg-current",
        // The hint wraps to two lines or more: a box that holds them (a
        // pill would turn into a tall capsule); the one-line marks stay pills.
        kind === "hint"
          ? "items-start rounded-small before:mt-1.25"
          : "rounded-full",
        kind === "review"
          ? "bg-subtle text-ink ring-1 ring-line ring-inset"
          : "bg-warn-tint text-warn",
        kind === "hint"
          ? cn(
              "start-0 z-[2] w-max max-w-80 shadow-raised",
              above ? "bottom-[calc(100%+6px)]" : "top-[calc(100%+6px)]",
            )
          : "end-1.5 bottom-1.5 max-w-[calc(100%-12px)]",
      )}
    >
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/**
 * The empty slide in the primary format (Task 11): the stage's empty
 * state over the middle of the canvas, with "Add widget", which opens the
 * rail's add list; on a canvas lower than 280 px its short form.
 */
export function OverlayEmptyState({
  onAddWidget,
}: {
  onAddWidget: () => void;
}) {
  const t = useT("studio.stage");
  const add = (
    <Button variant="secondary" size="small" icon="plus" onClick={onAddWidget}>
      {t("addWidget")}
    </Button>
  );
  return (
    <div
      data-slot="canvas-empty"
      className="pointer-events-none absolute inset-0 flex items-center justify-center p-2 [container:canvas-empty/size]"
    >
      <div
        className={cn(
          "pointer-events-auto hidden max-w-full min-w-0 items-center gap-2 rounded-card bg-background py-1.5 ps-3 pe-1.5 text-sm shadow-raised",
          // Below 280 px of canvas height (the whole state needs that):
          // the short form, by a container query on the canvas's own
          // height, so the first paint is right (Task 20). The container
          // is this box less its 8 px padding each side: 280 − 16 = 264.
          "[@container_canvas-empty_(height<264px)]:flex",
        )}
      >
        <p className="m-0 min-w-0 truncate font-semibold text-ink">
          {t("emptyTitle")}
        </p>
        {add}
      </div>
      <div
        className={cn(
          "pointer-events-auto max-w-full rounded-card shadow-raised",
          "[@container_canvas-empty_(height<264px)]:hidden",
        )}
      >
        <EmptyState
          icon="plus"
          title={t("emptyTitle")}
          description={t("emptyText")}
          action={add}
        />
      </div>
    </div>
  );
}

/** What an empty slide or page says, over the middle of the canvas. */
export function OverlayEmpty({ children }: { children: ReactNode }) {
  return (
    <p
      data-slot="canvas-empty"
      className="pointer-events-none absolute inset-0 m-0 flex items-center justify-center p-4"
    >
      <span className="rounded-full bg-surface px-3 py-1.5 text-sm text-ink-muted shadow-raised">
        {children}
      </span>
    </p>
  );
}
