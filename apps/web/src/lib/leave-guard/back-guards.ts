"use client";

/**
 * The registry of the page's history guards and the one popstate
 * listener they share.
 */

import {
  deadExtraToken,
  navigationApi,
  onSentinel,
  placeOfHere,
  underHere,
  write,
} from "./entries";
import { releaseHistoryGuard, resetHistoryGuard } from "./extra-entry";
import {
  type HistoryGuard,
  HOME,
  listeners,
  memory,
  SENTINEL,
  stateOf,
} from "./model";
import { historyGuards, needsSentinel } from "./registry";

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
/** The listeners as added and removed: what they run, set by index.ts. */
const onPop = () => listeners.pop();
const onNavigateEvent = (event: Event) => listeners.navigate(event);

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
    const unheard = memory.unheard;
    if (unheard) {
      // A step of the module's own is on its way: the listener takes it
      // over, and the entry it leaves is not one the reader came from.
      window.removeEventListener("popstate", unheard);
      memory.unheard = null;
      memory.ownPops.push(unheard);
      memory.lastStale = null;
    } else memory.lastStale = deadExtraToken();
    window.addEventListener("popstate", onPop);
    navigationApi()?.addEventListener?.("navigate", onNavigateEvent);
  } else {
    window.removeEventListener("popstate", onPop);
    navigationApi()?.removeEventListener?.("navigate", onNavigateEvent);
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
    // An extra entry armed where a refused jump landed, for work that
    // may not be shown there after all (its form goes as the page
    // renders): decided once the commit's mounts are in (a form of the
    // destination registers in the same commit), see takeBackJumpEntry.
    const token = memory.jumpArmed;
    const href = memory.sentinel?.href;
    if (
      token !== null &&
      memory.sentinel?.token === token &&
      href === window.location.href &&
      onSentinel()
    ) {
      memory.jumpArmed = null;
      queueMicrotask(() => takeBackJumpEntry(token, href));
    }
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
 * Takes back the extra entry armed where a refused jump landed (`token`,
 * at `href`), where the page still stands on it, its URL unchanged, and
 * no guard there holds work: no Back then shows the same view twice. A
 * guard that holds work there keeps it as its extra entry.
 */
function takeBackJumpEntry(token: string, href: string) {
  if (stateOf()?.[SENTINEL] !== token || window.location.href !== href) return;
  if (needsSentinel()) return;
  // Live again for the release (the last guard's going forgot it).
  memory.sentinel = { href, token };
  if (!onSentinel()) {
    memory.sentinel = null;
    return;
  }
  void releaseHistoryGuard();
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
