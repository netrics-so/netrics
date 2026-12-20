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
 * never as the second click of a double click (`detail` > 1). A press by
 * keyboard or assistive technology (`detail` 0) always counts, once: a
 * held Enter or Space does not repeat it. The button is neither disabled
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
  const pointerOk = useRef(false);
  // In the commit that shows the step: before any press can reach it.
  useLayoutEffect(() => {
    shownAt.current = performance.now();
    pointerOk.current = false;
  }, [shownKey]);
  return {
    onPointerDown: () => {
      pointerOk.current = performance.now() - shownAt.current >= settleMs;
    },
    onKeyDown: (event) => {
      if (event.repeat && (event.key === "Enter" || event.key === " "))
        event.preventDefault();
    },
    accept: (event) => {
      if (event.detail === 0) return true;
      if (event.detail > 1) return false;
      const ok = pointerOk.current;
      pointerOk.current = false;
      return ok;
    },
  };
}
