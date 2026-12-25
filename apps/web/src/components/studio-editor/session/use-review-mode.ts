"use client";

import { useSyncExternalStore } from "react";

import { EDITING_QUERY } from "@netrics/ui/lib/breakpoints";

/*
 * Review mode (spec "Phone, below 720 px: review mode"; web UI redesign,
 * stage 5, Task 20): a window narrower than 720 px or lower than 540 px
 * shows the Studio's review mode instead of the editor. What shows is
 * CSS (the package's `review:` variant), right at the first paint; these
 * hooks decide behaviour only (which of the two the client keeps
 * mounted, which keys work, where a problem's link leads). The draft, the
 * history and the unfinished-text registry live above both, in
 * `StudioEditor`, so the switch never remounts them.
 */

/** No media queries (a test's window): the editor. */
const canQuery = () => typeof window.matchMedia === "function";

function subscribe(change: () => void) {
  if (!canQuery()) return () => {};
  const list = window.matchMedia(EDITING_QUERY);
  list.addEventListener("change", change);
  return () => list.removeEventListener("change", change);
}

const inReview = () => canQuery() && !window.matchMedia(EDITING_QUERY).matches;

/** Unknown on the server and while hydrating. */
const unknown = () => null;

/**
 * Whether the window shows review mode: true, false, or null before
 * hydration (the server's paint and the first client render, which show
 * both the editor and review mode and let CSS pick).
 */
export function useReviewModeState(): boolean | null {
  return useSyncExternalStore(subscribe, inReview, unknown);
}

/** Below 720 px wide or 540 px high (false until hydrated). */
export function useReviewMode(): boolean {
  return useReviewModeState() === true;
}
