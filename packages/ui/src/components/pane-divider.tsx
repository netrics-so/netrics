"use client";

import { useRef, type KeyboardEvent, type PointerEvent } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

/*
 * The draggable divider between two panes, shared by SplitPane (a share
 * of its body) and StageFrame (the inspector's width in px). Internal:
 * not in the package's exports; pages use those two frames.
 *
 * A vertical `role="separator"` that names the pane it sizes
 * (`aria-controls`). It moves by pointer (drag, double click for the
 * reset value) and by keyboard (the arrow keys, Home and End, as the
 * caller's `valueAfterKey` says). A drag shows every move through
 * `onPreview` and its own value attributes, written straight to the DOM
 * so nothing re-renders, and reports the result once, on release:
 * `onCommit` fires once per key, double click or finished drag that
 * changes the value, never per pointer move.
 */

const KEYS = new Set(["ArrowLeft", "ArrowRight", "Home", "End"]);

export type PaneDividerProps = NativeAttributes & {
  /** `data-slot` prefix: `<prefix>-handle`, `-line`, `-grip`. */
  slotPrefix: string;
  /** The separator's accessible name. */
  label: string;
  /** The id of the pane it sizes. */
  controls: string;
  /** The value on screen, in the caller's unit. */
  value: number;
  /** `aria-valuemin` and `aria-valuemax`, as announced. */
  valueMin: number;
  valueMax: number;
  /** A value as announced: `aria-valuenow` and `aria-valuetext`. */
  announce: (value: number) => { now: number; text: string };
  /** The value after a key (the arrow keys, Home, End). */
  valueAfterKey: (value: number, key: string) => number;
  /**
   * The value for the divider's centre at `centre` (client px) during a
   * drag, already within the limits; null leaves the drag where it is.
   */
  valueAtPointer: (centre: number, divider: HTMLElement) => number | null;
  /** The value a double click commits. */
  resetValue: number;
  /** Each move of a drag: show it (CSS variables), do not store it. */
  onPreview: (value: number) => void;
  /** A drag starts or ends (the caller's no-select, cursor). */
  onDraggingChange?: (dragging: boolean) => void;
  /** A new value chosen by the user. */
  onCommit: (value: number) => void;
  /** Out of use for now (a busy frame): no focus, no pointer. */
  inert?: boolean;
  /**
   * Laid over a pane's edge that draws its own line (StageFrame): the
   * hairline and the grip show only on hover, focus and drag.
   */
  overlay?: boolean;
  className?: string;
};

export function PaneDivider(props: PaneDividerProps) {
  const {
    slotPrefix,
    label,
    controls,
    value,
    valueMin,
    valueMax,
    announce,
    valueAfterKey,
    valueAtPointer,
    resetValue,
    onPreview,
    onDraggingChange,
    onCommit,
    inert,
    overlay = false,
    className,
    ...native
  } = props;
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ offset: number; value: number } | null>(null);
  const shown = announce(value);

  const commit = (next: number) => {
    if (next !== value) onCommit(next);
  };

  /** A value on screen without a render (during a drag). */
  const paint = (next: number) => {
    const { now, text } = announce(next);
    ref.current?.setAttribute("aria-valuenow", String(now));
    ref.current?.setAttribute("aria-valuetext", text);
    onPreview(next);
  };

  const setDragging = (on: boolean) => {
    ref.current?.toggleAttribute("data-dragging", on);
    onDraggingChange?.(on);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const handle = event.currentTarget;
    // Not prevented: the press focuses the divider the native way, without
    // the focus-visible ring a pointer user does not need. No text gets
    // selected: the divider is select-none, the caller's body too while
    // dragging, and the captured pointer reaches nothing else.
    handle.setPointerCapture(event.pointerId);
    const box = handle.getBoundingClientRect();
    // Grabbed off-centre, the divider keeps that offset: no jump.
    drag.current = {
      offset: event.clientX - (box.left + box.width / 2),
      value,
    };
    setDragging(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    const handle = ref.current;
    if (!state || !handle) return;
    const next = valueAtPointer(event.clientX - state.offset, handle);
    if (next === null || next === state.value) return;
    state.value = next;
    paint(next);
  };

  const finish = (keep: boolean) => {
    const state = drag.current;
    if (!state) return;
    drag.current = null;
    setDragging(false);
    // Back to what React rendered; the commit renders the new value.
    paint(value);
    if (keep) commit(state.value);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!KEYS.has(event.key)) return;
    event.preventDefault();
    commit(valueAfterKey(value, event.key));
  };

  return (
    <div
      ref={ref}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={valueMin}
      aria-valuemax={valueMax}
      aria-valuenow={shown.now}
      aria-valuetext={shown.text}
      aria-controls={controls}
      tabIndex={0}
      inert={inert}
      data-slot={`${slotPrefix}-handle`}
      {...native}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => finish(true)}
      onPointerCancel={() => finish(false)}
      onLostPointerCapture={() => finish(true)}
      onKeyDown={onKeyDown}
      onDoubleClick={() => commit(resetValue)}
      className={cn(
        "group/handle relative flex w-4 shrink-0 cursor-col-resize touch-none justify-center rounded-small outline-none select-none",
        "focus-visible:focus-ring focus-visible:outline-offset-[-2px]",
        // A wider grip for a finger, never over a pane's scrollbar for a
        // mouse.
        "pointer-coarse:before:absolute pointer-coarse:before:inset-y-0 pointer-coarse:before:-inset-x-2 pointer-coarse:before:content-['']",
        className,
      )}
    >
      {/* The hairline, and a quiet grip in the middle of it. */}
      <span
        aria-hidden="true"
        data-slot={`${slotPrefix}-line`}
        className={cn(
          "absolute inset-y-0 w-px bg-line transition-colors duration-fast ease-standard",
          overlay && "bg-transparent",
          "group-hover/handle:bg-line-strong group-focus-visible/handle:bg-line-strong group-data-dragging/handle:bg-accent",
        )}
      />
      <span
        aria-hidden="true"
        data-slot={`${slotPrefix}-grip`}
        className={cn(
          // --ink-faint: at least 3:1 on the surface in both themes.
          "relative h-8 w-1 self-center rounded-full bg-ink-faint transition-colors duration-fast ease-standard",
          overlay &&
            "opacity-0 transition-[background-color,opacity] group-hover/handle:opacity-100 group-focus-visible/handle:opacity-100 group-data-dragging/handle:opacity-100",
          "group-hover/handle:bg-ink-muted group-focus-visible/handle:bg-ink-muted group-data-dragging/handle:bg-accent",
        )}
      />
    </div>
  );
}
