"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useSyncExternalStore,
} from "react";

import { BREAKPOINTS, REVIEW_HEIGHT } from "@netrics/ui/lib/breakpoints";

import { isTypingFocus } from "@/lib/studio-keys";

/*
 * Review mode (spec "Phone, below 720 px: review mode"): a window narrower than
 * 720 px or lower than 540 px shows the Studio's review mode instead of the
 * editor. The first paint is CSS (the package's `review:` variant), right on a
 * phone; from hydration on, `useReviewModeValue` decides, once per Studio, and
 * the hooks below read it (which tree the client keeps, which keys work, where
 * a problem's link leads). The draft, the history and the unfinished-text
 * registry live above both trees, in `useStudioValue`, so the switch never
 * remounts them.
 *
 * The width rule is immediate. The height rule waits while a field that
 * takes typing has the focus, any such field on the page (the Studio
 * fills it; the shell's search counts too): an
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
 * What the wait for a typing focus watches: the field's own top-level
 * block (the layer it is in, portalled to the body) and the body's
 * children (the layer leaving), not every change of the page.
 */
function watchField(field: Element, onChange: () => void): MutationObserver {
  let root = field;
  while (root.parentElement && root.parentElement !== document.body)
    root = root.parentElement;
  const observer = new MutationObserver(onChange);
  observer.observe(root, { childList: true, subtree: true });
  observer.observe(document.body, { childList: true });
  return observer;
}

/**
 * The Studio's review mode, decided once (in `StudioEditor`, which
 * provides it): true, false, or null on the server and while hydrating
 * (both trees are in the page then and CSS picks). While `hold` (a dirty
 * guarded layer inside the tree shown: a flyout with typed work), the
 * mode shown stays, so that layer is never unmounted without its discard
 * question; the switch comes once it is clean or closed. The hold is read
 * as it renders: a window change that comes in the same batch as a new
 * hold (before the hold is committed) cannot switch past it.
 * When it lets go while a field that takes typing has the focus (the
 * layer is clean again because its text was cleared to retype it), the
 * switch waits until the focus leaves that field:
 * nothing unmounts under the person's fingers. The focus leaving is a
 * focusout, a focusin elsewhere, or the field leaving the page with its
 * layer (Enter saves and closes the flyout: browsers send no focusout for
 * a removed element), so the wait cannot stick. A new hold ends
 * the wait: its own release decides again.
 */
export function useReviewModeValue(hold = false): boolean | null {
  const hydrating = useSyncExternalStore(
    noSubscribe,
    () => false,
    () => true,
  );
  // The mode shown. Each decision is made as the Studio renders, by this
  // render's reducer: it reads the hold of this render, so a window change
  // that comes with a new hold, before it is committed, keeps the mode.
  const [mode, decide] = useReducer(
    (shown: boolean) => (hold ? shown : nextMode(shown)),
    null,
    nextMode,
  );
  // The hold as the listeners read it: written as it commits, before any
  // event can come after it.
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
    // The listeners' own check, before the decision: a hold they know of
    // and the wait are read, and the wait ended, here.
    const update = () => {
      if (held.current) return;
      if (waitFocus.current) {
        if (isTypingFocus(document.activeElement)) return;
        stopWaiting();
      }
      decide();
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
  // the focus. In a layout effect, so the listeners read the new hold
  // from the commit on.
  useLayoutEffect(() => {
    const released = held.current && !hold;
    held.current = hold;
    // A wait belongs to the release that started it.
    stopWaiting();
    if (hold || !canQuery()) return;
    const field = document.activeElement;
    if (released && field && isTypingFocus(field)) {
      waitFocus.current = true;
      if (typeof MutationObserver === "function")
        watch.current = watchField(field, () => {
          if (field.isConnected && document.activeElement === field) return;
          recheck.current();
        });
      return;
    }
    decide();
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
