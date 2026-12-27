"use client";

/**
 * A page's own states in the history (pushPageState and its kin) and
 * whether Back leaves the page; used by code that guards nothing too.
 */

import { useSyncExternalStore } from "react";

import {
  currentIndex,
  deadExtraToken,
  followSentinel,
  type HistoryEntryBelow,
  homeOfHere,
  isStep,
  navigationApi,
  onDeadTwin,
  onSentinel,
  ownKeys,
  samePath,
  underHere,
  write,
} from "./entries";
import { armSentinel, pastTwins, unheardStep } from "./extra-entry";
import { FROM, HOME, ID, memory, newId, stateOf, STEP, text } from "./model";
import { needsSentinel } from "./registry";

/**
 * A new history entry for another state of the same page (a wizard's
 * next step), in place of `history.pushState(null, "", href)`. Standing
 * on the live extra entry, or on a dead one that is still a twin of its
 * floor, that entry becomes the new one (replaced), so walking back
 * never meets a twin of the page; the guard arms again wherever the new
 * state needs it. A dead extra entry whose URL was changed in place (a
 * saved flyout moved to what it made) is a state of its own: the new
 * entry goes above it.
 */
export function pushPageState(
  href: string,
  /** The page's own marks for the new entry (Data & measures' opener). */
  marks: Record<string, unknown> = {},
): void {
  // Marked as a state of the page (STEP), with where it was pushed from
  // (FROM) and the home it shares (HOME); the router adds its own state.
  const id = newId();
  const state = {
    ...marks,
    [STEP]: true,
    [FROM]: window.location.href,
    [ID]: id,
    // A state of the same page shares its home; another path starts one.
    [HOME]: samePath(href) ? (homeOfHere() ?? id) : id,
  };
  const live = memory.sentinel !== null && onSentinel();
  write(live || onDeadTwin() ? "replace" : "push", state, href);
  if (live) {
    memory.sentinel = null;
    // A guard that does not follow the page's entries (no entryKey: an
    // editor under a flyout that opens) still holds its work here: it is
    // guarded again on the new entry. Keyed guards arm themselves.
    queueMicrotask(() => {
      if (needsSentinel((guard) => !guard.keyed)) armSentinel();
    });
  }
  memory.lastStale = null;
  for (const moved of [...positionListeners]) moved();
}

/**
 * Changes the current entry's URL in place (a search typed into the
 * page), in place of `history.replaceState(null, "", href)`. Every mark
 * of the entry stays; on the guard's extra entry the guard keeps its new
 * URL, so after a Back question the page and its URL still agree.
 */
export function replacePageState(href: string): void {
  const before = stateOf();
  const kept = ownKeys(before, true);
  write("replace", Object.keys(kept).length > 0 ? kept : null, href);
  followSentinel();
  for (const moved of [...positionListeners]) moved();
}

/**
 * Back to the entry below, in place of `history.back()`, for a page that
 * closes a state it pushed itself (a flyout opened by useFlyoutParam).
 * Standing on a guard's extra entry, live or dead, it goes past it and
 * the entry it stands for (and past that one's twin floor, where it was
 * a dead extra entry itself), so the Back is not taken for a Back to ask
 * about; a guard still dirty is guarded again where the page lands.
 */
export function backPageState(): void {
  const below = underHere();
  if (below && !memory.listening) {
    // Nobody hears popstate: no own step is queued (it would take the
    // reader's next Back for its own); past the extra entry and the
    // entry it stands for, as below, without the walk past twins.
    memory.sentinel = null;
    unheardStep(-2);
    return;
  }
  if (below) {
    memory.sentinel = null;
    memory.ownPops.push(
      pastTwins(below.twin, () => {
        if (needsSentinel()) armSentinel();
      }),
    );
    window.history.go(-2);
    return;
  }
  window.history.back();
}

/**
 * The URL the current page state was pushed from (pushPageState, or the
 * router's push to the same path), or null for an entry the page did not
 * push (a direct load). On the guard's extra entry, its base's. It
 * survives a reload, in-place writes and the router's refresh, so a
 * flyout opened by a link or before a reload still knows that Back
 * closes it (useFlyoutParam's close).
 */
export function pageStateFrom(): string | null {
  if (typeof window === "undefined") return null;
  const below = underHere();
  return below ? below.from : text(stateOf()?.[FROM]);
}

/**
 * Whether browser Back from an entry leaves the page, by the entry below
 * it (the Navigation API's): it leaves when nothing lies below, when what
 * lies below is another document (Back loads it anew) or another path
 * (another page of the app). An entry of the same document and path is
 * the same page in another state: the router keeps the page mounted
 * across its search parameters, so Back onto it loses nothing.
 */
export function backLeavesFrom(
  below: HistoryEntryBelow | null | undefined,
  pathname: string,
  samePage: SamePage = (url) => url.pathname === pathname,
): boolean {
  if (!below || !below.sameDocument || below.url === null) return true;
  try {
    return !samePage(new URL(below.url));
  } catch {
    return true;
  }
}

/**
 * Whether an entry's URL shows the page that asks (backLeavesPage). The
 * default is its path; a page that shares its path with others (a
 * definition's Builder tab beside its Connections and History tabs, which
 * another `?tab=` unmounts) narrows it.
 */
export type SamePage = (url: URL) => boolean;

/** The page stands on a guard's extra entry, live or dead. */
function onExtraEntry(): boolean {
  if (memory.sentinel !== null) return onSentinel();
  return deadExtraToken() !== null;
}

/**
 * Whether browser Back, from where the page stands now, leaves the page
 * (and so drops what the page holds in memory), for a page of several
 * states in the URL (Add source's steps), whose Back between states
 * loses nothing. Read from the history as it is at the call: nothing is
 * remembered about how the page was entered, so a full load, a link in
 * the app, a reload, Back or Forward into the page all read the same.
 * On the guard's extra entry the answer is the one for the entry it
 * stands for, also while the guard steps off it.
 *
 * Where the browser has the Navigation API, the entry below tells
 * (backLeavesFrom). Without it, the entry's own mark does: an entry the
 * page put above another of its own (pushPageState) stays, any other
 * counts as leaving. So an entry whose mark is lost (a router refresh
 * rewrites the entry it is on) or that the router pushed itself asks
 * once too often there, never too seldom.
 */
export function backLeavesPage(samePage?: SamePage): boolean {
  if (typeof window === "undefined") return true;
  const onExtra = onExtraEntry();
  const index = currentIndex();
  const entries = navigationApi()?.entries?.();
  if (index !== null && entries) {
    const at = onExtra ? index - 1 : index;
    return backLeavesFrom(entries[at - 1], window.location.pathname, samePage);
  }
  const stepBelow = (underHere() ?? memory.under).step;
  return !(onExtra ? stepBelow : isStep(stateOf()));
}

/** Told when the page's place in the history may have changed. */
const positionListeners = new Set<() => void>();
/**
 * Calls `changed` (after a microtask) whenever the page's place in the
 * history or its URL may have changed: a traversal, the router's push or
 * replace, pushPageState and replacePageState. For a page that reads its
 * own URL state from `location` (the custom API builder's `?step=`).
 */
export function subscribePageState(changed: () => void): () => void {
  return subscribePosition(changed);
}
function subscribePosition(changed: () => void): () => void {
  let subscribed = true;
  // After the caller's own work is done: the router writes the history
  // while React commits, and React takes no update from inside that.
  const moved = () =>
    queueMicrotask(() => {
      if (subscribed) changed();
    });
  positionListeners.add(moved);
  // Every push, replace and traversal, by whoever made it.
  const navigation = navigationApi();
  navigation?.addEventListener?.("currententrychange", moved);
  window.addEventListener("popstate", moved);
  return () => {
    subscribed = false;
    positionListeners.delete(moved);
    navigation?.removeEventListener?.("currententrychange", moved);
    window.removeEventListener("popstate", moved);
  };
}

/**
 * backLeavesPage for a render, kept current: the page renders again when
 * the answer changes, whoever moved the history (the router, the guard,
 * the browser), also when its URL stays the same. On the server and
 * while hydrating, Back counts as leaving.
 */
export function useBackLeavesPage(samePage?: SamePage): boolean {
  return useSyncExternalStore(
    subscribePosition,
    () => backLeavesPage(samePage),
    () => true,
  );
}
