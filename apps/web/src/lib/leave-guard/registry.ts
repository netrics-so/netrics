"use client";

/**
 * The page's history guards and the questions about them: which hold
 * unsaved work, which is the innermost. Reads only the memory.
 */

import { type HistoryGuard, memory } from "./model";

export const historyGuards = new Set<HistoryGuard>();

/**
 * Whether the last popstate was the leave guards' own step: their extra
 * entry taken back or put back at a Back they ask about, or a step past
 * a page state they hold. The page did not move for the reader then, so
 * what reacts to Back and Forward (HashFocus) lets it be.
 */
export function lastPopWasLeaveGuards(): boolean {
  return memory.guardsOwnPop;
}

/** Some guard (of those `which` takes) holds unsaved work to guard. */
export function needsSentinel(
  which: (guard: HistoryGuard) => boolean = () => true,
) {
  for (const guard of historyGuards)
    if (guard.dirty() && !guard.leaving.current && which(guard)) return true;
  return false;
}

/** The innermost dirty guard: deepest layer, then dirty last. */
export function innermostDirty(): HistoryGuard | null {
  let inner: HistoryGuard | null = null;
  let innerLeaving: HistoryGuard | null = null;
  const deeper = (a: HistoryGuard, b: HistoryGuard | null) =>
    !b || a.depth > b.depth || (a.depth === b.depth && a.since > b.since);
  for (const guard of historyGuards) {
    if (!guard.dirty()) continue;
    if (guard.leaving.current) {
      if (deeper(guard, innerLeaving)) innerLeaving = guard;
    } else if (deeper(guard, inner)) inner = guard;
  }
  return inner ?? innerLeaving;
}
