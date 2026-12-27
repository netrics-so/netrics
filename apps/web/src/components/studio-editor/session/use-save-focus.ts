"use client";

import { afterFocusReturn } from "@netrics/ui/lib/final-focus";
import { useEffect, useLayoutEffect, useRef } from "react";

/** The attribute the Studio's banner carries (its focus). */
export const STUDIO_BANNER = "data-studio-banner";

/** The element with the focus; null for the body (nothing has it). */
function focused(): HTMLElement | null {
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body
    ? active
    : null;
}

/** Whether `element` can take the focus where it is now. */
function canFocus(element: HTMLElement): boolean {
  return (
    element.isConnected &&
    !element.closest("[inert]") &&
    !element.matches(":disabled")
  );
}

/**
 * The focus across a save (#1457's Studio half): while `frozen` (a save or
 * a load runs and the rail, the stage and the inspector are inert), the
 * browser takes the focus from the field that had it, Cmd/Ctrl+S from a
 * text field included. The element that had it when `frozen` turned true
 * is remembered; when `frozen` turns false it gets the focus back if it is
 * still in the page and can take it, else `fallback` runs (the heading).
 * Only when the focus was lost (the body): a place it went to meanwhile
 * stands, the banner of a refused save among them (it takes the focus to
 * say why). A banner's Try again that goes with a good answer leaves the
 * focus on the body: the heading then. It waits for a question closing now (Load theirs over
 * unsaved changes) to give the focus back first.
 */
export function useSaveFocus(frozen: boolean, fallback: () => void): void {
  const before = useRef<HTMLElement | null>(null);
  const was = useRef(frozen);
  const latestFallback = useRef(fallback);
  useEffect(() => {
    latestFallback.current = fallback;
  });
  // Before the browser moves the focus out of the inert regions.
  useLayoutEffect(() => {
    if (frozen && !was.current) before.current = focused();
  }, [frozen]);
  useEffect(() => {
    const thawed = was.current && !frozen;
    was.current = frozen;
    if (!thawed) return;
    const element = before.current;
    before.current = null;
    return afterFocusReturn(() => {
      const active = focused();
      if (active && active !== element) return;
      if (element && canFocus(element)) {
        element.focus({ preventScroll: true });
        if (document.activeElement === element) return;
      }
      latestFallback.current();
    });
  }, [frozen]);
}
