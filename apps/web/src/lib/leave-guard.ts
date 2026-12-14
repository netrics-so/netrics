"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { useConfirmation, type Question } from "@/components/confirm-dialog";
import { useT } from "@/lib/i18n/client";
import { announceLeave, registerLeaveCheck } from "@/lib/leave-check";

/**
 * Marks a link whose click the page handles itself, asking about unsaved
 * changes on its own (an editor's "Back to data", which closes it in
 * place): the guard skips it and does not ask a second time, so the
 * link's own handler must ask (with leaveQuestion) before it leaves.
 */
export const LEAVE_GUARD_SELF = "data-leave-guard-self";

/** Where the guards inside an UnsavedWorkScope say whether they are dirty. */
const UnsavedWork = createContext<
  ((guard: object, dirty: boolean) => void) | null
>(null);

/**
 * How many layers (flyouts) lie between a guard and its page: a guard of
 * a deeper layer is asked about first at browser Back (see the Back
 * guards below).
 */
const GuardLayer = createContext(0);

/**
 * Puts the guards inside it one layer above the guards around it (a
 * GuardedFlyout over a page's editor): at browser Back with both dirty,
 * the inner one is asked about first, and its Leave closes it in place.
 */
export function LeaveGuardLayer({ children }: { children: ReactNode }) {
  const depth = useContext(GuardLayer);
  return createElement(GuardLayer, { value: depth + 1 }, children);
}

/**
 * Tells `onChange` whether any leave guard inside it (useLeaveGuard, a
 * GuardedFlyout) has unsaved work: true while one is dirty, false once
 * none is, a guard that unmounts counting as clean. For a page whose
 * part holds work the page cannot keep (Add source: a step's own form),
 * so that its exits that would drop that part (a step link, browser
 * Back) know to ask. The guards inside keep asking as they always do.
 * A scope inside another one keeps its guards to itself: the outer scope
 * does not hear them.
 */
export function UnsavedWorkScope({
  onChange,
  children,
}: {
  onChange: (dirty: boolean) => void;
  children: ReactNode;
}): ReactNode {
  const dirtyGuards = useRef(new Set<object>());
  const changed = useRef(onChange);
  changed.current = onChange;
  const report = useCallback((guard: object, dirty: boolean) => {
    const set = dirtyGuards.current;
    const before = set.size > 0;
    if (dirty) set.add(guard);
    else set.delete(guard);
    if (set.size > 0 !== before) changed.current(set.size > 0);
  }, []);
  return createElement(UnsavedWork, { value: report }, children);
}

/**
 * The question about unsaved changes, as the guard asks it (Leave, Stay):
 * a page that asks on its own before leaving (a close of its own, a link
 * marked LEAVE_GUARD_SELF) asks this, so both read the same.
 */
export function leaveQuestion(
  title: string,
  common: (key: "leave" | "stay") => string,
): Question {
  return {
    title,
    confirm: common("leave"),
    cancel: common("stay"),
    destructive: true,
  };
}

/**
 * Whether a click on `anchor` leaves the page in this tab: same-origin
 * links to another page (not a new tab, a download or an in-page anchor).
 */
export function leavesPage(
  anchor: { href: string; target: string; hasAttribute(name: string): boolean },
  event: {
    button: number;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
  },
  location: { href: string; origin: string },
): boolean {
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    (anchor.target && anchor.target !== "_self") ||
    anchor.hasAttribute("download")
  ) {
    return false;
  }
  const url = new URL(anchor.href, location.href);
  const here = new URL(location.href);
  if (url.origin !== location.origin) {
    // Another site still unloads this page; beforeunload asks then.
    return false;
  }
  return url.pathname !== here.pathname || url.search !== here.search;
}

/*
 * Browser Back (opt-in, `{ history: true }`). Back cannot be cancelled,
 * so while there are unsaved changes the page stands on an extra history
 * entry of its own URL (the sentinel) above the entry it was on (the
 * base, marked). Back then only steps from the sentinel down to the base:
 * the same URL, nothing changes. In that same popstate the guard puts the
 * sentinel back and asks. A further Back while it asks again only steps
 * off the sentinel (which is put back again), so the page never leaves
 * its own URL while the question is open, whatever lies below the base
 * (another route of the app, another site). The router sees every one of
 * these pops (its popstate listener was added first and runs first), but
 * each lands on this page's own URL, so nothing unmounts. Stay keeps the
 * sentinel; Leave goes back past the base. Once the changes are saved or
 * discarded the sentinel is taken back (releaseHistoryGuard), so no dead
 * entry stays.
 *
 * A router refresh rewrites the current entry's state (Next.js keeps no
 * custom state then), so the sentinel is also known by the module's
 * record, its URL and, where the browser has the Navigation API, its
 * index; its mark is put back after a render. Marks carry a token unique
 * to this document, so an earlier document's marks never match.
 */
const SENTINEL = "netricsLeaveGuard";
const BASE = "netricsLeaveGuardBase";
/**
 * Marks an entry the page put above another entry of itself
 * (pushPageState): Back from it stays on the page. Read only where the
 * browser cannot tell what lies below an entry (backLeavesPage).
 */
const STEP = "netricsPageStep";
/**
 * On an entry pushPageState made: the URL it was pushed from, so a state
 * the page opened (a flyout) can tell, also after a reload or a write in
 * place, that Back closes it (pageStateFrom).
 */
const FROM = "netricsPageFrom";
/** Every entry the module touches has an id of its own. */
const ID = "netricsEntryId";
/**
 * The id of the entry where the page's own state began: a page state
 * (pushPageState, or the router's push to the same path) carries the
 * home of the entry it was pushed from. A page guard asks at Back only
 * on its home entry (or one it cannot place): Back from a state above
 * home returns to another state of the same page and loses nothing.
 */
const HOME = "netricsEntryHome";
/**
 * On a guard's extra entry, sentinel or stale: the marks of the entry
 * below it (its base), so the extra entry tells what it stands for from
 * itself, also after a reload or with the module's memory gone.
 */
const UNDER = "netricsLeaveGuardUnder";
/**
 * A guard's extra entry it no longer needs (its work was saved) and left
 * standing instead of taking it back: a Back of its own then would be a
 * popstate that cancels the navigation a save often starts (Next.js
 * drops a pending navigation at any popstate). Back from it onto its
 * base goes on past the base by itself; every such entry is known by
 * its own mark, on whatever page and after a reload.
 */
const STALE = "netricsLeaveGuardStale";
/** This document's marks: unique per load, counted per arming. */
const DOCUMENT = Math.random().toString(36).slice(2);
let armed = 0;
let ids = 0;
const newId = () => `${DOCUMENT}.${++ids}`;
/** What an extra entry knows of its base (UNDER). */
type Under = {
  id: string | null;
  home: string | null;
  from: string | null;
  step: boolean;
};
/** The sentinel the page stands on: its URL and mark. */
let sentinel: { href: string; token: string } | null = null;
/** The base below it: its mark and place. */
let baseToken = "";
let baseIndex: number | null = null;
/** A step back off a dead extra entry, to arm below it, is under way. */
let arming = false;
/** The base's marks as it was armed. */
let under: Under = { id: null, home: null, from: null, step: false };
/**
 * The STALE token of the entry the page stood on before the last
 * traversal (read from that entry): Back from it onto its base is a
 * press that shows nothing new, so the module goes on past the base.
 */
let lastStale: string | null = null;
/** The own pops that only tell a release it is done (resetHistoryGuard). */
const releaseWaiters = new WeakSet<() => void>();
/** Back presses this module makes itself, with what waits for them. */
let ownPops: (() => void)[] = [];
let releasing: Promise<void> | null = null;
/**
 * The guard is stepping off its extra entry itself (it lets go, or a
 * leave was confirmed): the sentinel is forgotten already, but until the
 * history has moved the page still stands on that entry.
 */
let steppingOff = false;
/**
 * The link whose leave was confirmed and whose click is being repeated:
 * every guard of the page lets it pass (one question for all of them).
 */
let repeating: HTMLAnchorElement | null = null;

const stateOf = () =>
  (window.history.state as Record<string, unknown> | null) ?? null;
const text = (value: unknown) => (typeof value === "string" ? value : null);

/*
 * The module's marks outlive the router's own writes. Next.js replaces
 * the current entry's state with router state only at every soft
 * navigation that replaces it (a router refresh, `router.replace`), and
 * would drop these marks (and any page's own, Data & measures' opener).
 * `history.replaceState` is wrapped once: a write that carries Next's
 * state (`__NA`) and stays on the same path keeps every key of the entry
 * that is not Next's. Next's own push to the same path (`router.push` to
 * another search) becomes a page state of the page: an id, its home and
 * where it came from. The module's own writes pass as they are
 * (`writing`). A wrapper, not a map keyed by the Navigation API's entry
 * key: the marks stay in the entry itself, so they survive a reload and
 * work in browsers without that API too.
 */
/**
 * What the one wrapper shares with the module instance that installed it
 * last: whether the module is writing, and how it reads an entry's home.
 * Kept on `history` itself, so a second instance of this module (a hot
 * reload, a test's fresh module) takes it over instead of leaving the
 * first instance's flag behind.
 */
type Shared = { writing: boolean; homeOfHere: () => string | null };
const SHARED = Symbol.for("netrics.leaveGuard.history");
function shared(): Shared | null {
  if (typeof window === "undefined") return null;
  const history = window.history as History & { [SHARED]?: Shared };
  return history[SHARED] ?? null;
}
/**
 * The module's keys an entry keeps through in-place writes. STEP is the
 * one a router write may take away: an entry that lost it counts as one
 * Back leaves from (a question too many, never one too few).
 */
const MODULE_KEYS = [SENTINEL, BASE, FROM, ID, HOME, UNDER, STALE];
function samePath(url: string | URL | null | undefined): boolean {
  if (url === null || url === undefined) return true;
  try {
    return (
      new URL(String(url), window.location.href).pathname ===
      window.location.pathname
    );
  } catch {
    return false;
  }
}
function ownKeys(state: Record<string, unknown> | null, withStep = false) {
  const kept: Record<string, unknown> = {};
  for (const key of withStep ? [...MODULE_KEYS, STEP] : MODULE_KEYS)
    if (state?.[key] !== undefined) kept[key] = state[key];
  return kept;
}
function keepMarks() {
  if (typeof window === "undefined") return;
  const history = window.history as History & { [SHARED]?: Shared };
  const existing = history[SHARED];
  if (existing) {
    // Installed by an earlier instance: this one takes the hooks over.
    existing.writing = false;
    existing.homeOfHere = homeOfHere;
    return;
  }
  const state: Shared = { writing: false, homeOfHere };
  history[SHARED] = state;
  const replace = history.replaceState.bind(history);
  const push = history.pushState.bind(history);
  history.replaceState = function (data, unused, url) {
    if (
      !state.writing &&
      (data as Record<string, unknown> | null)?.__NA === true &&
      samePath(url)
    )
      data = { ...ownKeys(stateOf()), ...(data as object) };
    return replace(data, unused, url);
  };
  history.pushState = function (data, unused, url) {
    if (
      !state.writing &&
      (data as Record<string, unknown> | null)?.__NA === true &&
      samePath(url)
    ) {
      const home = state.homeOfHere();
      data = {
        ...(data as object),
        [STEP]: true,
        [FROM]: window.location.href,
        [ID]: newId(),
        ...(home ? { [HOME]: home } : {}),
      };
    }
    return push(data, unused, url);
  };
}
keepMarks();

/** The module's own history writes: the wrapper lets them pass. */
function write(
  kind: "push" | "replace",
  data: Record<string, unknown> | null,
  url?: string,
) {
  const flags = shared();
  if (flags) flags.writing = true;
  try {
    if (kind === "push") window.history.pushState(data, "", url);
    else if (url === undefined) window.history.replaceState(data, "");
    else window.history.replaceState(data, "", url);
  } finally {
    if (flags) flags.writing = false;
  }
}

/** A history entry as the Navigation API tells it. */
export type HistoryEntryBelow = { sameDocument: boolean; url: string | null };

/** The Navigation API, where the browser has it. */
function navigationApi() {
  return (
    window as unknown as {
      navigation?: {
        currentEntry?: { index: number } | null;
        entries?: () => HistoryEntryBelow[];
        addEventListener?: (type: string, listener: () => void) => void;
        removeEventListener?: (type: string, listener: () => void) => void;
      };
    }
  ).navigation;
}

/** The Navigation API's place in the history, where the browser has it. */
function currentIndex(): number | null {
  const index = navigationApi()?.currentEntry?.index;
  return typeof index === "number" && index >= 0 ? index : null;
}

/** Whether an entry marks itself as put above another entry of its page. */
function isStep(state: Record<string, unknown> | null): boolean {
  // A guard's extra entry left in the history is one too: it was put
  // above its base, an entry of the same page.
  return (
    state?.[STEP] === true ||
    typeof state?.[SENTINEL] === "string" ||
    typeof state?.[STALE] === "string"
  );
}

/** An extra entry's record of its base. */
function underOf(state: Record<string, unknown> | null): Under {
  const value = (state?.[UNDER] ?? {}) as Record<string, unknown>;
  return {
    id: text(value.id),
    home: text(value.home),
    from: text(value.from),
    step: value.step === true,
  };
}

/** The current entry's id and home; an entry without them gets them. */
function placeOfHere(): { id: string; home: string } {
  const below = underHere();
  if (below?.id) return { id: below.id, home: below.home ?? below.id };
  const state = stateOf();
  const id = text(state?.[ID]);
  if (id) return { id, home: text(state?.[HOME]) ?? id };
  const fresh = newId();
  write("replace", { ...(state ?? {}), [ID]: fresh, [HOME]: fresh });
  return { id: fresh, home: fresh };
}

/**
 * On a guard's extra entry (the live sentinel, or a stale one): what it
 * knows of the entry below it. Null on any other entry.
 */
function underHere(): Under | null {
  if (sentinel && onSentinel()) return under;
  const state = stateOf();
  return typeof state?.[STALE] === "string" ? underOf(state) : null;
}

/** The home the current entry shares, without marking it. */
function homeOfHere(): string | null {
  const below = underHere();
  if (below) return below.home ?? below.id;
  const state = stateOf();
  return text(state?.[HOME]) ?? text(state?.[ID]);
}

/**
 * The page stands on the base: by the history's index where the browser
 * tells it, else by the base's mark, else by the sentinel's URL without
 * the sentinel's mark (the router may have rewritten the base's state).
 */
function onBase(): boolean {
  if (!baseToken) return false;
  const index = currentIndex();
  if (index !== null && baseIndex !== null) return index === baseIndex;
  const state = stateOf();
  if (state?.[BASE] === baseToken) return true;
  return (
    !!sentinel &&
    window.location.href === sentinel.href &&
    state?.[SENTINEL] !== sentinel.token
  );
}

/** The page stands on the sentinel. */
function onSentinel(): boolean {
  if (!sentinel) return false;
  const index = currentIndex();
  if (index !== null && baseIndex !== null) return index === baseIndex + 1;
  if (stateOf()?.[SENTINEL] === sentinel.token) return true;
  return (
    window.location.href === sentinel.href && stateOf()?.[BASE] !== baseToken
  );
}

/** The current entry is a stale extra entry (any page's, by its mark). */
function isStaleEntry(): boolean {
  return typeof stateOf()?.[STALE] === "string";
}

/**
 * Marks the current entry as the base and puts the sentinel above it.
 * Standing on a stale extra entry, that entry becomes the sentinel again
 * (no second extra entry above it).
 */
function armSentinel() {
  if (sentinel) {
    if (onSentinel()) return;
    // Left behind: the router pushed above it (a link to another state).
    // It is history now; what needs guarding is guarded here.
    sentinel = null;
  }
  if (deadExtraToken() !== null) {
    // Standing on a dead extra entry (stale, or a sentinel left behind):
    // a twin of the entry below it. Guard that entry instead, so no twin
    // stays below the new sentinel and what lies above it goes now (as
    // at any arming), not later at a Stay.
    if (arming) return;
    arming = true;
    ownPops.push(() => {
      arming = false;
      if (needsSentinel()) armSentinel();
    });
    window.history.back();
    return;
  }
  const href = window.location.href;
  const place = placeOfHere();
  const before = stateOf();
  armed += 1;
  baseToken = `${DOCUMENT}:${armed}`;
  baseIndex = currentIndex();
  under = {
    id: place.id,
    home: place.home,
    from: text(before?.[FROM]),
    step: isStep(before),
  };
  // The base keeps its state (Next.js's router state included), marked.
  // No URL: the router then takes it as no navigation at all.
  write("replace", { ...(before ?? {}), [BASE]: baseToken });
  pushSentinel(href);
}

/**
 * No guard needs the sentinel any more (the work was saved or dropped):
 * it is left standing, unmarked as the sentinel, instead of taken back
 * by a Back of the module's own, which would cancel a navigation the
 * save starts. Back from it later goes on past its base by itself.
 */
function retireSentinel() {
  if (!sentinel) return;
  if (!onSentinel()) {
    sentinel = null;
    return;
  }
  const token = sentinel.token;
  sentinel = null;
  // No URL: no navigation for the router, which may be navigating.
  write("replace", { [STALE]: token, [UNDER]: under });
  lastStale = token;
}

/** The sentinel above the base (the base already marked). */
function pushSentinel(href: string) {
  // Only the markers: Next.js adds its own router state to the entry.
  write("push", { [SENTINEL]: baseToken }, href);
  sentinel = { href, token: baseToken };
  lastStale = null;
  steppingOff = false;
}

/**
 * Takes the history guard's extra entry back (or a stale one), if the
 * page stands on it; resolves once it is gone. Call before changing the
 * URL in place with the guard still dirty (a new item's first save) or
 * when closing in place. A guard that turns clean needs no call, also
 * when a navigation follows at once: it retires its entry without a
 * traversal (retireSentinel), so nothing undoes that navigation.
 */
export function releaseHistoryGuard(): Promise<void> {
  if (releasing) return releasing;
  if (typeof window === "undefined") return Promise.resolve();
  if (!onSentinel() && !isStaleEntry()) {
    sentinel = null;
    return Promise.resolve();
  }
  sentinel = null;
  steppingOff = true;
  releasing = new Promise<void>((resolve) => {
    const done = () => {
      releasing = null;
      resolve();
    };
    releaseWaiters.add(done);
    ownPops.push(done);
    window.history.back();
  });
  return releasing;
}

/**
 * A new history entry for another state of the same page (a wizard's
 * next step), in place of `history.pushState(null, "", href)`. Standing
 * on the guard's extra entry (or a stale one), that entry becomes the
 * new one (replaced, and the guard forgets it), so walking back never
 * meets a twin of the page; the guard arms again wherever the new state
 * needs it.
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
  if (sentinel && onSentinel()) {
    sentinel = null;
    write("replace", state, href);
    // A guard that does not follow the page's entries (no entryKey: an
    // editor under a flyout that opens) still holds its work here: it is
    // guarded again on the new entry. Keyed guards arm themselves.
    queueMicrotask(() => {
      if (needsSentinel((guard) => !guard.keyed)) armSentinel();
    });
  } else if (isStaleEntry()) {
    // The stale extra entry becomes the new state: no twin below it.
    write("replace", state, href);
  } else {
    write("push", state, href);
  }
  lastStale = null;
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
  if (sentinel && onSentinel())
    sentinel = { ...sentinel, href: window.location.href };
  for (const moved of [...positionListeners]) moved();
}

/**
 * Back to the entry below, in place of `history.back()`, for a page that
 * closes a state it pushed itself (a flyout opened by useFlyoutParam).
 * Standing on the guard's extra entry (or a stale one), it goes past it
 * and the entry it stands for, so the Back is not taken for a Back to
 * ask about; a guard still dirty is guarded again where the page lands.
 */
export function backPageState(): void {
  const extra = (sentinel && onSentinel()) || isStaleEntry();
  if (extra) {
    sentinel = null;
    steppingOff = true;
    ownPops.push(() => {
      if (needsSentinel()) armSentinel();
    });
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

/**
 * The page stands on the guard's extra entry: the sentinel it holds, or
 * the one it is stepping off until the history has moved.
 */
function onExtraEntry(): boolean {
  if (sentinel !== null) return onSentinel();
  if (isStaleEntry()) return true;
  return steppingOff && stateOf()?.[SENTINEL] === baseToken;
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
  const stepBelow = (underHere() ?? under).step;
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

/** Forgets the guard's history state (its page is gone). */
function resetHistoryGuard() {
  sentinel = null;
  steppingOff = false;
  arming = false;
  const waiting = ownPops;
  ownPops = [];
  releasing = null;
  // Only what waits for a release is told; a step that would have gone
  // on (past a dead entry, off the page) belongs to the page now gone.
  for (const done of waiting) if (releaseWaiters.has(done)) done();
}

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
type HistoryGuard = {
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
};
const historyGuards = new Set<HistoryGuard>();
let dirtiedLast = 0;
/** The guard being asked about browser Back (one question at a time). */
let askingBack: HistoryGuard | null = null;
/** The last popstate was one of the guards' own steps (see below). */
let guardsOwnPop = false;

/**
 * Whether the last popstate was the leave guards' own step: their extra
 * entry taken back or put back at a Back they ask about, or a step past
 * a page state they hold. The page did not move for the reader then, so
 * what reacts to Back and Forward (HashFocus) lets it be.
 */
export function lastPopWasLeaveGuards(): boolean {
  return guardsOwnPop;
}

/** Some guard (of those `which` takes) holds unsaved work to guard. */
function needsSentinel(which: (guard: HistoryGuard) => boolean = () => true) {
  for (const guard of historyGuards)
    if (guard.dirty() && !guard.leaving.current && which(guard)) return true;
  return false;
}

/** The innermost dirty guard: deepest layer, then dirty last. */
function innermostDirty(): HistoryGuard | null {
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
 * The token of the current entry if it is an extra entry no guard holds
 * any more: a stale one, or a sentinel left behind by a Leave (reached
 * again by Forward). Back from it onto its base shows nothing new.
 */
function deadExtraToken(): string | null {
  const state = stateOf();
  const stale = text(state?.[STALE]);
  if (stale) return stale;
  const left = text(state?.[SENTINEL]);
  return left && left !== sentinel?.token ? left : null;
}

/** Back once more, on past every base of a dead extra entry below. */
function skipPast(via: string | null) {
  ownPops.push(() => {
    const landed = deadExtraToken();
    if (via !== null && stateOf()?.[BASE] === via) {
      skipPast(landed);
      return;
    }
    lastStale = landed;
  });
  window.history.back();
}

/**
 * The one popstate listener, while a guard is registered. Registered
 * again, it reads where the page stands now (a stale entry it came back
 * to through a page without guards).
 */
let listening = false;
function syncHistoryListener() {
  const wanted = historyGuards.size > 0;
  if (wanted === listening) return;
  listening = wanted;
  if (wanted) {
    lastStale = deadExtraToken();
    window.addEventListener("popstate", onHistoryPop);
  } else {
    window.removeEventListener("popstate", onHistoryPop);
    guardsOwnPop = false;
  }
}

/**
 * Development only: the dirty guard the module last stepped past without
 * a question, until the next history move. If it unmounts meanwhile, the
 * step dropped its component and its work, which a page whose guard is
 * not mounted where its state is should never see: say so, loudly, and
 * throw nothing. A guard that asked (leaving) is not this case.
 */
let quietlyStepped: HistoryGuard | null = null;

function registerHistoryGuard(guard: HistoryGuard): () => void {
  historyGuards.add(guard);
  syncHistoryListener();
  return () => {
    if (
      process.env.NODE_ENV !== "production" &&
      quietlyStepped === guard &&
      guard.dirty() &&
      !guard.leaving.current
    ) {
      quietlyStepped = null;
      console.error(
        "leave guard: a dirty guard unmounted right after a Back the module took without asking; its unsaved work is gone. Mount useLeaveGuard where its state is, or pass entryKey (lib/leave-guard.ts).",
      );
    }
    guard.alive = false;
    historyGuards.delete(guard);
    // Its question went with it: the next Back may ask again.
    if (askingBack === guard) askingBack = null;
    if (historyGuards.size === 0) {
      // The last one gone (another page): its sentinel, if any, is
      // history now, and nothing may wait on it. Stale entries are known
      // by their own marks, on any page.
      resetHistoryGuard();
    }
    syncHistoryListener();
  };
}

function onHistoryPop() {
  // The history has moved: a step off the extra entry has landed.
  steppingOff = false;
  // A move after the quiet step's own landing ends the tripwire's watch.
  if (process.env.NODE_ENV !== "production" && ownPops.length === 0)
    quietlyStepped = null;
  guardsOwnPop = false;
  const cameFromStale = lastStale;
  lastStale = deadExtraToken();
  const own = ownPops.shift();
  if (own) {
    guardsOwnPop = true;
    own();
    return;
  }
  if (cameFromStale !== null && stateOf()?.[BASE] === cameFromStale) {
    // Back from a stale extra entry onto its base: the same page, so a
    // press that would show nothing new; on past the base (and past
    // the next one too, where that base was itself a stale entry).
    guardsOwnPop = true;
    skipPast(deadExtraToken());
    return;
  }
  if (!sentinel) return;
  if (!onBase()) {
    // Left otherwise (a jump through the history list): it is history.
    if (!onSentinel()) sentinel = null;
    return;
  }
  // Back from the sentinel onto the base: the same URL. The sentinel
  // goes back at once, so a further Back while the question is open
  // only steps off it again.
  const href = sentinel.href;
  sentinel = null;
  const target = innermostDirty();
  if (!target) return;
  guardsOwnPop = true;
  if (target.depth === 0 && aboveHome(target)) {
    // Back from a state of the page above where its work began (a tab, a
    // clean flyout): on to the state below, which loses nothing, guarded
    // again there.
    quietStep(target, text(stateOf()?.[STALE]));
    return;
  }
  pushSentinel(href);
  if (askingBack) return;
  askingBack = target;
  void target.ask().then((leave) => {
    if (askingBack === target) askingBack = null;
    if (!target.alive || !leave) return;
    const close = target.depth > 0 ? target.leaveInPlace() : undefined;
    if (close) {
      closeLayer(target, close);
      return;
    }
    leaveAtBack(target, href);
  });
}

/**
 * The current entry becomes the home of what a guard stands for (its
 * entryKey changed): page states pushed from it share it from now on.
 */
function homeHere(): string {
  if (underHere()) return placeOfHere().id;
  const { id } = placeOfHere();
  if (stateOf()?.[HOME] !== id)
    write("replace", { ...(stateOf() ?? {}), [HOME]: id });
  return id;
}

/**
 * Back from a state above the guard's home onto the one below it. Where
 * it leaves a stale twin (`twin`, the token of the dead extra entry it
 * stood on), the entry below is that twin's base, the same view: on past
 * it too while that is still above home, so the press shows something.
 */
function quietStep(guard: HistoryGuard, twin: string | null) {
  // The development tripwire: a guard that is gone right after a step
  // the module took without a question lost its work (see below).
  if (process.env.NODE_ENV !== "production" && guard.dirty())
    quietlyStepped = guard;
  ownPops.push(() => {
    const state = stateOf();
    if (
      twin !== null &&
      state?.[BASE] === twin &&
      text(state?.[HOME]) === guard.home &&
      text(state?.[ID]) !== guard.home
    ) {
      quietStep(guard, text(state?.[STALE]));
      return;
    }
    if (needsSentinel()) armSentinel();
  });
  window.history.back();
}

/** The base is a state of the page above the guard's home entry. */
function aboveHome(guard: HistoryGuard): boolean {
  return (
    guard.home !== null && under.home === guard.home && under.id !== guard.home
  );
}

/**
 * Leave chosen for a layer above the page (a flyout): it closes in place.
 * The sentinel stays while another guard is still dirty; else it is taken
 * back first, so the history keeps no dead entry.
 */
function closeLayer(target: HistoryGuard, close: () => void) {
  target.leaving.current = true;
  const others = needsSentinel((guard) => guard !== target);
  if (others) {
    close();
    return;
  }
  void releaseHistoryGuard().then(() => {
    if (target.alive) close();
  });
}

/** Leave chosen for the page's own guard: past the base. */
function leaveAtBack(target: HistoryGuard, href: string) {
  target.leaving.current = true;
  // Where it lands may still be a state of the same page (the guard
  // asked on an entry it could not place, or after a reload on a page
  // state): on past every entry that shares the base's home, so the
  // reader is really off the page its work was on.
  const family = under.home ?? under.id;
  const path = new URL(href, window.location.href).pathname;
  const offThePage = () => {
    const state = stateOf();
    const ofThePage =
      family !== null && text(state?.[HOME] ?? state?.[ID]) === family;
    // A dead extra entry of the page (a left-behind sentinel, a stale
    // one) is a twin of a state of it: on past it too.
    const deadTwin =
      deadExtraToken() !== null && window.location.pathname === path;
    if (!ofThePage && !deadTwin) return;
    ownPops.push(offThePage);
    window.history.back();
  };
  // Past the base: from the sentinel, two entries back.
  const index = currentIndex();
  if (index !== null && baseIndex !== null) {
    if (baseIndex === 0) {
      stayInPlace(target, href);
      return;
    }
    sentinel = null;
    steppingOff = true;
    ownPops.push(offThePage);
    window.history.go(baseIndex - 1 - index);
    return;
  }
  // Without the Navigation API: a traversal that goes nowhere within a
  // moment means there was no entry below.
  const step = onSentinel() ? -2 : -1;
  sentinel = null;
  steppingOff = true;
  let moved = false;
  const onMove = () => (moved = true);
  window.addEventListener("popstate", onMove, { once: true });
  ownPops.push(offThePage);
  window.history.go(step);
  setTimeout(() => {
    window.removeEventListener("popstate", onMove);
    if (moved) return;
    // Nowhere to go: the pop it waited for never comes.
    ownPops = ownPops.filter((pop) => pop !== offThePage);
    if (target.alive) stayInPlace(target, href);
  }, 500);
}

/** Leave with nothing below: close in place, or keep guarding. */
function stayInPlace(target: HistoryGuard, href: string) {
  sentinel = { href, token: baseToken };
  steppingOff = false;
  const close = target.leaveInPlace();
  if (!close) {
    target.leaving.current = false;
    return;
  }
  void releaseHistoryGuard().then(() => {
    if (target.alive) close();
  });
}

/**
 * Asks before unsaved changes are lost (ADR 0015: explicit Save, no
 * autosave). The contract: every dirty editor registers one while it has
 * unsaved changes, a Flyout included (GuardedFlyout does it for its
 * `dirty` flyout); otherwise a link, the palette or signing out would drop
 * the changes without a question. Leaving by a link in the app asks in the app's own dialog
 * (#798) and follows the link on "Leave"; a reload or closing the tab can
 * only be asked by the browser (beforeunload). Leaving from code (the
 * command palette, signing out) asks the same through lib/leave-check
 * (`confirmLeave()`), registered here. Render the returned dialog.
 * With `{ history: true }` browser Back asks too (see the sentinel above).
 *
 * Three rules for pages (packages/ui README, "Page patterns"):
 * 1. Every in-page URL change goes through this module
 *    (`useUrlState().shallow`, `ShallowLink`, `useFlyoutParam`,
 *    `pushPageState` / `replacePageState`), never a raw
 *    `history.pushState` / `replaceState`. Create and edit happen in a
 *    `GuardedFlyout` opened by `useFlyoutParam`.
 * 2. A dirty editor registers `useLeaveGuard(dirty, …, { history: true })`
 *    where it is mounted: Back between states pushed after that entry
 *    never asks, Back from that entry asks, Leave leaves the page. Only a
 *    component mounted for the whole route that shows a different thing
 *    per URL passes `entryKey`.
 * 3. A save may navigate at once (`router.push`, `replace`, `refresh`):
 *    never step back or release the guard yourself after a save; turning
 *    clean is enough.
 */
export function useLeaveGuard(
  dirty: boolean,
  overrideMessage?: string,
  options: {
    history?: boolean;
    /**
     * With `history`: Leave chosen at a browser Back when nothing lies
     * below the page (it is the tab's first entry). The guard steps off
     * its sentinel, then calls this to close the page's view in place
     * (an editor onto its list). Without it the guard keeps guarding.
     */
    onLeaveInPlace?: () => void;
    /**
     * With `history`, for a page of several states in the URL (a
     * wizard's steps): which entry the guard stands for. When it changes
     * while dirty, the guard stands for the entry the page is on now: an
     * earlier leave is forgotten, an extra entry the page no longer
     * stands on is let go, and the guard arms again here.
     */
    entryKey?: string | null;
  } = {},
): ReactNode {
  const history = options.history === true;
  const leaveInPlace = useRef(options.onLeaveInPlace);
  leaveInPlace.current = options.onLeaveInPlace;
  const keyed = options.entryKey !== undefined;
  const t = useT("studio.editor");
  const common = useT("common");
  const { ask, dialog } = useConfirmation();
  const dirtyRef = useRef(dirty);
  // Inside an UnsavedWorkScope: say whether this guard holds unsaved work.
  const report = useContext(UnsavedWork);
  // Inside a LeaveGuardLayer (a flyout): asked about before the page.
  const depth = useContext(GuardLayer);
  const self = useRef({});
  useEffect(() => {
    report?.(self.current, dirty);
  }, [report, dirty]);
  useEffect(() => {
    const guard = self.current;
    return () => report?.(guard, false);
  }, [report]);
  /** A leave was confirmed: the sentinel is not put back meanwhile. */
  const leaving = useRef(false);
  dirtyRef.current = dirty;
  const askRef = useRef<() => Promise<boolean>>(null);
  askRef.current = () =>
    ask(leaveQuestion(overrideMessage ?? t("leaveConfirm"), common));

  // With `history`: one of the page's history guards (see above), for
  // the module's one popstate listener.
  const record = useRef<HistoryGuard | null>(null);
  useEffect(() => {
    if (!history) return;
    const guard: HistoryGuard = {
      depth,
      since: 0,
      keyed,
      // The entry it is mounted on: Back between the states pushed above
      // it loses nothing; Back from it asks. A guard mounted on only some
      // states of a route (one form per `?tab=`) asks there too; one
      // mounted again on a later state (a reload) asks one Back early.
      home: placeOfHere().id,
      dirty: () => dirtyRef.current,
      leaving,
      ask: async () => (await askRef.current?.()) ?? false,
      leaveInPlace: () => leaveInPlace.current,
      alive: true,
    };
    record.current = guard;
    const unregister = registerHistoryGuard(guard);
    return () => {
      record.current = null;
      unregister();
    };
  }, [history, depth, keyed]);

  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      // A leave already confirmed in the app is not asked again.
      if (dirtyRef.current && !(history && leaving.current)) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
    function onClick(event: MouseEvent) {
      if (!dirtyRef.current || event.defaultPrevented) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      // The confirmed link being repeated passes; so does a link whose
      // page asks on its own (LEAVE_GUARD_SELF).
      if (anchor === repeating || anchor.hasAttribute(LEAVE_GUARD_SELF)) return;
      if (!leavesPage(anchor, event, window.location)) return;
      event.preventDefault();
      event.stopPropagation();
      void askRef.current?.().then(async (leave) => {
        if (!leave) return;
        // Every dirty guard of the page hears it (this one included: off
        // its sentinel first, so the history keeps no dead entry).
        await announceLeave();
        // After the dialog is gone: the same click again, so the link
        // navigates the way it would have (Next's Link on the client).
        setTimeout(() => {
          if (!anchor.isConnected) {
            window.location.assign(anchor.href);
            return;
          }
          repeating = anchor;
          try {
            anchor.click();
          } finally {
            repeating = null;
          }
        }, 0);
      });
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    // Capture: runs before Next's Link handler navigates client-side.
    document.addEventListener("click", onClick, true);
    // Leaving from code: the same question, unless nothing would be lost.
    // One question for all dirty guards (lib/leave-check).
    const unregister = registerLeaveCheck({
      dirty: () => dirtyRef.current,
      ask: async () => (await askRef.current?.()) ?? true,
      left: async () => {
        leaving.current = true;
        if (history) await releaseHistoryGuard();
      },
    });
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
      unregister();
    };
  }, [history]);
  // While any history guard is dirty the page stands on the sentinel;
  // once none is, it is taken back. After a confirmed leave nothing is
  // armed again for this guard until it is clean once more (for every
  // caller: a page that stays after a leave asks again at its next
  // unsaved change).
  const entryKey = options.entryKey;
  const guardedEntry = useRef(entryKey);
  useEffect(() => {
    const moved = !Object.is(guardedEntry.current, entryKey);
    guardedEntry.current = entryKey;
    const guard = record.current;
    // What it guards begins where its key changed (dirty or not).
    if (history && moved && guard && !(sentinel && onSentinel()))
      guard.home = homeHere();
    if (dirty) {
      if (guard && guard.since === 0) guard.since = ++dirtiedLast;
      if (history && moved) {
        // Another entry to guard: what was left behind is not this one.
        leaving.current = false;
        if (sentinel && !onSentinel()) sentinel = null;
      }
      if (history && !leaving.current) armSentinel();
    } else {
      if (guard) guard.since = 0;
      leaving.current = false;
      // Let go only once no other guard of the page needs it; left
      // standing (retired), so a navigation the save starts goes on.
      if (history && !needsSentinel()) retireSentinel();
    }
  }, [dirty, history, entryKey]);
  // A router refresh may have rewritten the sentinel's state: mark it again.
  useEffect(() => {
    if (!history || !sentinel || stateOf()?.[SENTINEL] === sentinel.token)
      return;
    if (window.location.href === sentinel.href && !onBase())
      window.history.replaceState(
        { ...(stateOf() ?? {}), [SENTINEL]: sentinel.token },
        "",
        sentinel.href,
      );
  });
  return dialog;
}
