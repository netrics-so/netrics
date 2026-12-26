"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { BREAKPOINTS, REVIEW_HEIGHT } from "@netrics/ui/lib/breakpoints";

/*
 * Review mode (spec "Phone, below 720 px: review mode"; web UI redesign,
 * stage 5, Task 20): a window narrower than 720 px or lower than 540 px
 * shows the Studio's review mode instead of the editor. The first paint
 * is CSS (the package's `review:` variant), right on a phone; from
 * hydration on, `useReviewModeValue` decides, once per Studio, and the
 * hooks below read it (which tree the client keeps, which keys work,
 * where a problem's link leads). The draft, the history and the
 * unfinished-text registry live above both trees, in `StudioEditor`, so
 * the switch never remounts them.
 *
 * The width rule is immediate. The height rule waits while a field that
 * takes typing has the focus, any such field on the page (the Studio
 * fills it; the shell's search counts too) (fix round 1, M2): an
 * on-screen keyboard that shrinks the window, or a window made short
 * while someone types, does not take the editor away under their
 * fingers; review mode comes once the focus leaves the field, also for
 * another control (a switch, a button).
 */

const WIDE = `(min-width: ${BREAKPOINTS.phone}px)`;
const TALL = `(min-height: ${REVIEW_HEIGHT}px)`;

/** No media queries (a test's window): the editor. */
const canQuery = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function";

/** Input types that take no typing. */
const NOT_TYPED = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** Whether the focus is in a field that takes typing (anywhere on the page). */
export function isTypingFocus(element: Element | null): boolean {
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable) return true;
  if (element instanceof HTMLTextAreaElement) return true;
  return element instanceof HTMLInputElement && !NOT_TYPED.has(element.type);
}

/** The mode the window asks for, from the mode it shows now. */
function nextMode(shown: boolean | null): boolean {
  if (!canQuery()) return false;
  if (!window.matchMedia(WIDE).matches) return true;
  if (window.matchMedia(TALL).matches) return false;
  // Low: review mode, unless the editor shows and someone types.
  if (shown === false && isTypingFocus(document.activeElement)) return false;
  return true;
}

const noSubscribe = () => () => {};

/**
 * The Studio's review mode, decided once (in `StudioEditor`, which
 * provides it): true, false, or null on the server and while hydrating
 * (both trees are in the page then and CSS picks). While `hold` (a dirty
 * guarded layer inside the tree shown: a flyout with typed work), the
 * mode shown stays, so that layer is never unmounted without its discard
 * question; the switch comes once it is clean or closed (fix round 2).
 * When it lets go while a field that takes typing has the focus (the
 * layer is clean again because its text was cleared to retype it), the
 * switch waits until the focus leaves that field (Task 17, fix round 3):
 * nothing unmounts under the person's fingers. The focus leaving is a
 * focusout, a focusin elsewhere, or the field leaving the page with its
 * layer (Enter saves and closes the flyout: browsers send no focusout for
 * a removed element), so the wait cannot stick (Task 22). A new hold ends
 * the wait: its own release decides again.
 */
export function useReviewModeValue(hold = false): boolean | null {
  const hydrating = useSyncExternalStore(
    noSubscribe,
    () => false,
    () => true,
  );
  const [mode, setMode] = useState<boolean>(() => nextMode(null));
  // The hold of the last commit (written in an effect, not in render).
  const held = useRef(hold);
  // Let go while someone types in a field: wait for the focus to leave.
  const waitFocus = useRef(false);
  // Watches the field waited for leaving the page (while waiting only).
  const watch = useRef<MutationObserver | null>(null);
  const stopWaiting = () => {
    waitFocus.current = false;
    watch.current?.disconnect();
    watch.current = null;
  };
  // The window decides again (the listeners' check, set by the effect).
  const recheck = useRef<() => void>(() => {});
  useEffect(() => {
    if (!canQuery()) return;
    // Decided before the state update, whose updater stays pure (React
    // may call it twice): the hold and the wait are read and ended here.
    const update = () => {
      if (held.current) return;
      if (waitFocus.current) {
        if (isTypingFocus(document.activeElement)) return;
        stopWaiting();
      }
      setMode((shown) => nextMode(shown));
    };
    recheck.current = update;
    const lists = [window.matchMedia(WIDE), window.matchMedia(TALL)];
    for (const list of lists) list.addEventListener("change", update);
    // The focus leaving a field may let a low window into review mode;
    // the focus has moved on once the event is over.
    let pending: ReturnType<typeof setTimeout> | null = null;
    const onFocusMove = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(update, 0);
    };
    document.addEventListener("focusout", onFocusMove);
    document.addEventListener("focusin", onFocusMove);
    update();
    return () => {
      for (const list of lists) list.removeEventListener("change", update);
      document.removeEventListener("focusout", onFocusMove);
      document.removeEventListener("focusin", onFocusMove);
      if (pending) clearTimeout(pending);
      recheck.current = () => {};
      stopWaiting();
    };
  }, []);
  // Let go: the window decides again, once no field that takes typing has
  // the focus.
  useEffect(() => {
    const released = held.current && !hold;
    held.current = hold;
    // A wait belongs to the release that started it.
    stopWaiting();
    if (hold || !canQuery()) return;
    const field = document.activeElement;
    if (released && isTypingFocus(field)) {
      waitFocus.current = true;
      if (typeof MutationObserver === "function") {
        const observer = new MutationObserver(() => {
          if (field!.isConnected && document.activeElement === field) return;
          recheck.current();
        });
        observer.observe(document, { childList: true, subtree: true });
        watch.current = observer;
      }
      return;
    }
    setMode((shown) => nextMode(shown));
  }, [hold]);
  return hydrating ? null : mode;
}

const ReviewModeContext = createContext<boolean | null>(null);

/** Provides the Studio's review mode (`useReviewModeValue`). */
export const ReviewModeProvider = ReviewModeContext.Provider;

/**
 * Whether the Studio shows review mode: true, false, or null before
 * hydration (and outside a Studio).
 */
export function useReviewModeState(): boolean | null {
  return useContext(ReviewModeContext);
}

/** Below 720 px wide or 540 px high (false until hydrated). */
export function useReviewMode(): boolean {
  return useReviewModeState() === true;
}
