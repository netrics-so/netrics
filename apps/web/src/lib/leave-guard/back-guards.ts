"use client";

/**
 * The registry of the page's history guards and the one popstate
 * listener they share.
 */

import { onHistoryPop } from "./back-pop";
import {
  deadExtraToken,
  navigationApi,
  placeOfHere,
  underHere,
  write,
} from "./entries";
import { resetHistoryGuard } from "./extra-entry";
import { HOME, memory, stateOf } from "./model";
import { onNavigate } from "./traverse";

/*
 * The page's history guards (useLeaveGuard with `{ history: true }`), any
 * number of them: an editor and a GuardedFlyout over it, each with its
 * own unsaved work. They share the one sentinel, which stands while any
 * of them is dirty, and one popstate listener (the module's), which at a
 * Back onto the base asks the innermost dirty guard: the deepest layer
 * (LeaveGuardLayer), and of one layer the one dirty last. Its Leave
 * closes that layer: a guard of a layer above the page closes in place
 * (onLeaveInPlace), the sentinel staying for the guards still dirty; the
 * page's own guard goes back past the base as it always did. The next
 * Back asks about the next dirty layer.
 */
export type HistoryGuard = {
  depth: number;
  /** When it last became dirty: of one layer, the later is inner. */
  since: number;
  /** Follows the page's entries itself (entryKey): it arms on its own. */
  keyed: boolean;
  /**
   * The id of the entry where what it guards began: where it mounted,
   * or (with entryKey) where its key last changed. Back from a page
   * state above it loses nothing; Back from it does.
   */
  home: string | null;
  dirty: () => boolean;
  leaving: { current: boolean };
  ask: () => Promise<boolean>;
  leaveInPlace: () => (() => void) | undefined;
  alive: boolean;
  /** Ends the watch a Leave that landed on its own page set up. */
  stopWatching: (() => void) | null;
};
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

/**
 * The one popstate listener, while a guard is registered. Registered
 * again, it reads where the page stands now (a stale entry it came back
 * to through a page without guards).
 */
export function syncHistoryListener() {
  const wanted = historyGuards.size > 0 || memory.finished !== null;
  if (wanted === memory.listening) return;
  memory.listening = wanted;
  if (wanted) {
    memory.lastStale = deadExtraToken();
    window.addEventListener("popstate", onHistoryPop);
    navigationApi()?.addEventListener?.("navigate", onNavigate);
  } else {
    window.removeEventListener("popstate", onHistoryPop);
    navigationApi()?.removeEventListener?.("navigate", onNavigate);
    memory.guardsOwnPop = false;
  }
}

export function registerHistoryGuard(guard: HistoryGuard): () => void {
  historyGuards.add(guard);
  syncHistoryListener();
  return () => {
    guard.alive = false;
    guard.stopWatching?.();
    historyGuards.delete(guard);
    // Its question went with it: the next Back may ask again.
    if (memory.askingBack === guard) memory.askingBack = null;
    if (historyGuards.size === 0) {
      // The last one gone (another page): its sentinel, if any, is
      // history now, and nothing may wait on it. Stale entries are known
      // by their own marks, on any page.
      resetHistoryGuard();
    }
    syncHistoryListener();
  };
}

/**
 * The current entry becomes the home of what a guard stands for (its
 * entryKey changed): page states pushed from it share it from now on.
 */
export function homeHere(): string {
  if (underHere()) return placeOfHere().id;
  const { id } = placeOfHere();
  if (stateOf()?.[HOME] !== id)
    write("replace", { ...(stateOf() ?? {}), [HOME]: id });
  return id;
}
