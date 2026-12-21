"use client";

import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
} from "react";

/**
 * How long a step is on screen before a pointer press on its action
 * counts: about a platform's double-click interval, so neither the second
 * click of a double click, nor a slow second click, nor a touch double tap
 * (which may report `detail` 1) that began on the step before lands on the
 * step that replaced it.
 */
export const PRESS_SETTLE_MS = 500;

export type PressGate = {
  /** On the button: notes whether the press began late enough. */
  onPointerDown: () => void;
  /** On the button: a held key's repeats do not press again. */
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  /** In its click handler: whether this click is the person's own. */
  accept: (event: MouseEvent<HTMLElement>) => boolean;
};

/**
 * A gate for the action of a step that just appeared (a wizard's
 * "Create dashboard", or the Continue that leads to such a step): a
 * pointer press counts only when its pointer-down came at least
 * `settleMs` after `shownKey` last changed (the step was shown), and
 * never as the second click of a double click (`detail` > 1). A click
 * with no pointer-down before it (a keyboard's, `detail` 0; assistive
 * technology's, `detail` 0 or 1) always counts, once: a held Enter or
 * Space does not repeat it. The button is neither disabled
 * nor changed in look meanwhile. Time is the page's monotonic clock
 * (`performance.now`), which a pinned wall clock (a test's) leaves alone.
 *
 *     const gate = usePressGate(step);
 *     <Button onPointerDown={gate.onPointerDown} onKeyDown={gate.onKeyDown}
 *       onClick={(event) => gate.accept(event) && create()} />
 */
export function usePressGate(
  shownKey: unknown,
  settleMs: number = PRESS_SETTLE_MS,
): PressGate {
  const shownAt = useRef(0);
  /** A pointer-down on the button since the step showed, and its time. */
  const pointer = useRef<"none" | "early" | "late">("none");
  // In the commit that shows the step: before any press can reach it.
  useLayoutEffect(() => {
    shownAt.current = performance.now();
    pointer.current = "none";
  }, [shownKey]);
  return {
    onPointerDown: () => {
      pointer.current =
        performance.now() - shownAt.current >= settleMs ? "late" : "early";
    },
    onKeyDown: (event) => {
      if (event.repeat && (event.key === "Enter" || event.key === " "))
        event.preventDefault();
    },
    accept: (event) => {
      const seen = pointer.current;
      pointer.current = "none";
      if (event.detail > 1) return false;
      // Refused only for a pointer-down seen too early. A click with no
      // pointer-down at all is a keyboard's, or assistive technology's
      // (Firefox's screen-reader click reports detail 1 without one):
      // always the person's own.
      return seen !== "early";
    },
  };
}
