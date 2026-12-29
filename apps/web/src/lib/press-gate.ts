"use client";

import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";

/**
 * How long a step is on screen before a pointer press on its action
 * counts: about a platform's double-click interval, so neither the second
 * click of a double click, nor a slow second click, nor a touch double tap
 * (which may report `detail` 1) that began on the step before lands on the
 * step that replaced it.
 */
export const PRESS_SETTLE_MS = 500;

/**
 * A footer press that is the person's own decision on this step: not the
 * second click of a double click (`detail` > 1), which the browser hit-
 * tests anew after the step changed, so it lands on the next step's
 * button. For the actions that need no settle moment (Back).
 */
export function deliberate(event: MouseEvent<HTMLElement>): boolean {
  return event.detail <= 1;
}

/** A held Enter or Space repeats: only its first press acts. */
export function noRepeat(event: KeyboardEvent<HTMLElement>): void {
  if (event.repeat && (event.key === "Enter" || event.key === " "))
    event.preventDefault();
}

export type PressGate = {
  /** The handlers for the button, spread on it: `{...gate.buttonProps}`. */
  buttonProps: {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    onPointerCancel: () => void;
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  };
  /**
   * On the button: notes whether the press began late enough. A mouse's
   * (or a pen's) press is forgotten in the task after its release: its
   * click, when the button gets one, comes in the same task as the
   * release; a release elsewhere sends the button none.
   */
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  /** On the button: a press the browser took for a scroll is no press. */
  onPointerCancel: () => void;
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
 * never as the second click of a double click (`detail` > 1). A
 * pointer-down still waiting for its click when the step changes (the
 * second tap of a double tap on a button that stays, such as a Continue
 * across steps) counts as early. A keyboard's click (`detail` 0) always
 * counts, and so does assistive technology's click without a pointer-down
 * (`detail` 0 or 1); a pointer-down that never became a click of the
 * button (a scroll, a mouse released elsewhere) is forgotten. A mouse
 * press dragged off the button and back before its release is still the
 * press it began as. A held Enter or Space does not
 * repeat a press. The button is neither disabled
 * nor changed in look meanwhile. Time is the page's monotonic clock
 * (`performance.now`), which a pinned wall clock (a test's) leaves alone.
 *
 *     const gate = usePressGate(step);
 *     <Button {...gate.buttonProps}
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
  // A pointer-down still waiting for its click began on the step before.
  useLayoutEffect(() => {
    shownAt.current = performance.now();
    pointer.current = pointer.current === "none" ? "none" : "early";
  }, [shownKey]);
  /** Each press's own mark: a release forgets only its own press. */
  const press = useRef(0);
  const handlers: PressGate["buttonProps"] = {
    onPointerDown: (event) => {
      pointer.current =
        performance.now() - shownAt.current >= settleMs ? "late" : "early";
      const own = ++press.current;
      // A touch's click may come in a later task than its release (the
      // tap is recognised after it): it keeps its press until the click.
      if (event.pointerType === "touch") return;
      window.addEventListener(
        "pointerup",
        () =>
          setTimeout(() => {
            if (press.current === own) pointer.current = "none";
          }, 0),
        { capture: true, once: true },
      );
    },
    onPointerCancel: () => {
      pointer.current = "none";
    },
    onKeyDown: noRepeat,
  };
  return {
    ...handlers,
    buttonProps: handlers,
    accept: (event) => {
      const seen = pointer.current;
      pointer.current = "none";
      if (event.detail > 1) return false;
      // A keyboard's click: always the person's own.
      if (event.detail === 0) return true;
      // Refused only for a pointer-down seen too early. A click with no
      // pointer-down at all is a keyboard's, or assistive technology's
      // (Firefox's screen-reader click reports detail 1 without one):
      // always the person's own.
      return seen !== "early";
    },
  };
}
