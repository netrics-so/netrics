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
 * so while a page holds unsaved work it stands on an extra history entry
 * above the entry it was on. Back then only steps between two entries
 * that show the same thing, and the module asks.
 *
 * THE MODEL. What an entry is, it says itself (its `history.state`),
 * so a reload, the router and a second copy of this module all read the
 * same. The module's memory holds only which extra entry is live and
 * which steps of its own are under way.
 *
 * Entries
 * - page state: any entry of a page. May carry ID, HOME, FROM (the URL
 *   it was pushed from) and STEP. A state pushed on the same path
 *   (pushPageState, or the router's push) takes the home of the entry it
 *   was pushed from, where that entry carries an id; else it starts a
 *   home of its own. The states that share a home are a family: the
 *   chain of pushes from one entry of the page, whichever tab, filter
 *   or flyout each shows.
 * - floor: a page state a guard armed on. BASE holds a token.
 * - extra: the entry the module pushed above a floor. SENTINEL (STALE
 *   once its work was saved) holds the floor's token, UNDER the floor's
 *   id, home, from and URL. It stands for its floor: the id, the home,
 *   pageStateFrom and backLeavesPage answer for the floor.
 *   - live: the one the module remembers (`sentinel`). At most one.
 *   - dead: every other one (saved, left, its page gone, reloaded).
 *     In the code the live extra entry is the `sentinel`, its floor the
 *     base.
 *   - twin: a dead extra entry whose URL is still its floor's. A dead
 *     one whose URL was changed in place (a saved flyout moved to what
 *     it made) is a page state of its own, except that Back from it
 *     still goes on past its floor.
 * - a floor that is itself a dead extra entry: a guard armed on a dead
 *   extra entry that is no twin, that has entries above it or, without
 *   the Navigation API, that an earlier load made. The entry then
 *   carries both kinds of mark (STALE or SENTINEL with UNDER, and BASE
 *   with the new token); the extra entry above it says so (UNDER.twin
 *   holds the dead token). Below it lies its own floor, which shows
 *   nothing new: whatever passes the one passes the other.
 *
 * Invariants (between events, with no step of the module under way)
 * 1. An extra entry lies directly above its floor and was pushed from
 *    it, so both belong to one document, also after a reload.
 * 2. When armed, the live extra entry and its floor show the same URL:
 *    Back from it changes nothing on the page. The exception: a write
 *    in place on the live extra entry (replacePageState, the router's
 *    replace: a filter typed while dirty) changes its URL and not its
 *    floor's; the module follows it and pushes the new URL again at
 *    Back (see the limits).
 * 3. Work that is unsaved and was not left stands on the live extra
 *    entry or on an entry of the page's path above it (a state the
 *    router pushed, an in-page anchor). The extra entry stays live
 *    there, however many entries lie above, until the work is saved or
 *    left, the entry is taken over (pushPageState) or the page stands
 *    on another path. No entry of another page lies above the work
 *    (Forward cannot leave it).
 * 4. The module moves through the history only inside a Back the reader
 *    pressed (a finished flow's walk included, finishPageStates), a
 *    Leave, or a close the page asked for (backPageState,
 *    releaseHistoryGuard). Typing, saving, Stay and the router's writes
 *    never move it and never change the URL.
 * 5. The module runs no timer to judge what the page shows. (One timer
 *    remains: without the Navigation API, a Leave whose Back goes
 *    nowhere within 500 ms had nothing below it.)
 *
 * Events
 * - arm (a guard turns dirty, or its entryKey changes): the entry
 *   becomes a floor and an extra entry is pushed above it, which drops
 *   every entry above. On a dead twin with nothing above it, that entry
 *   is live again instead (no new entry).
 * - turn clean: the live extra entry is dead (STALE). Nothing moves, so
 *   a navigation the save starts is never cancelled.
 * - save, then navigate: a push leaves the dead extra entry below; the
 *   router's replace or refresh keeps its marks (the wrapper below) and
 *   may change its URL.
 * - the router pushes above the live extra entry (a tab set through the
 *   router while dirty), any number of times: nothing; the extra entry
 *   stays live below. Back onto those entries and onto the extra entry
 *   itself changes nothing.
 * - Back from the live extra entry onto its floor: the innermost dirty
 *   guard is asked and the extra entry is pushed again at once. A page
 *   guard whose floor is a state pushed after the entry it was mounted
 *   on is not asked: the module steps on to the state below and arms
 *   there.
 * - Back from a dead extra entry onto its floor: the same view twice,
 *   so the module steps on, once per twin.
 * - Stay: nothing; the extra entry is back already.
 * - Leave, for a layer (a flyout): it steps off the extra entry and
 *   closes in place.
 * - Leave, for a page guard (leaveAtBack): Back past the floor, then on,
 *   one entry at a time, while the entry it lands on is on the page's
 *   path and is one of: a state of the floor's family (its HOME, or its
 *   ID where it has no HOME, is the floor's home); a dead extra entry
 *   that stands for such a state (by its UNDER); the floor of a dead
 *   extra entry just passed (its BASE is that entry's token). It stops
 *   on the first other entry. That is the floor's whole family of
 *   states, not only the state that was shown: every tab, filter and
 *   flyout state in the chain of pushes the floor belongs to.
 * - after a Leave that stopped on the page's own path: the guard that
 *   asked may be about to unmount (a form on one tab, however late the
 *   page renders) or may stay with its work (an entry of the page the
 *   module could not place). Nothing is decided then. The Leave stands
 *   as consent to lose the work as it was; only when the reader goes on
 *   working there (a key, a pointer press, an input) with that guard
 *   still mounted and dirty does it guard again, armed at that moment.
 *   (Should that guard unmount after all, the entry it armed is dead,
 *   like any saved one.)
 * - Forward onto a dead extra entry: nothing (the same view twice).
 * - reload: the memory is gone, every extra entry is dead, the marks
 *   stay.
 * - the router's own writes: a replace on the same path keeps the
 *   marks; a push on the same path becomes a page state of the family.
 * - a Back while a flow is finished (finishPageStates: a wizard shows
 *   Done for what it made), every guard clean, landing on an earlier
 *   state of the flow's family: on past every state of that family, one
 *   Back of the module's own each, as a Leave goes; it stops on the
 *   first entry. Its listener runs while a flow is finished, guards or
 *   none. Forward, a dirty guard, a released flow: nothing.
 *
 * Known limits (also in packages/ui/README.md), each with what the
 * reader sees
 * - Stay drops Forward entries above the guard's extra entry. After the
 *   router pushed a state above it while dirty and the reader came back
 *   and answered Stay, Forward goes nowhere. URL, place and work stay.
 * - Back between a page's own states while dirty (a wizard's step back)
 *   arms the guard again on the earlier state, and the extra entry it
 *   pushes drops the Forward entries above: Forward goes nowhere. The
 *   work stays; the step is reached again by its own button.
 * - Back from a saved entry on a page without a mounted guard shows the
 *   same view once more. The module listens only while a guard is
 *   mounted; so one Back press seems to do nothing. The same after a
 *   raw `history.replaceState` dropped the marks.
 * - A write in place on the live extra entry (a filter typed while
 *   dirty): at Back the URL is the floor's for the length of one event
 *   handler, then the extra entry's again. The reader sees nothing if
 *   the page reads its URL through `useSearchParams` or
 *   `subscribePageState`; a part that reads `location` synchronously in
 *   a popstate listener of its own renders the old URL once. A page
 *   that swaps what a still dirty editor shows by such a write releases
 *   the guard first (releaseHistoryGuard).
 * - A save that replaces the route (the router's replace to another
 *   path) drops the marks: Back from the new page shows the old page's
 *   clean form once, as after a push.
 * - Without the Navigation API, typing after a reload on a saved entry
 *   adds one entry (nothing tells that none lies above): Forward and
 *   Back then show the same view once more.
 * - Leave goes past every state of the page that shares the floor's
 *   history (its family), so it may land before the tab or filter the
 *   reader came from: a form on one tab reached from another tab that
 *   held a guard lands on the page before; an item editor opened over a
 *   filtered list lands on the list without a filter that was pushed
 *   above it (a filter written in place stays).
 * - A Leave that lands on an entry of the page the module cannot place
 *   (made before the module loaded, or by a raw write): the editor is
 *   still shown with its work. Untouched, the next Back leaves without
 *   a second question. After such a Leave the guard arms again on a
 *   key, a pointer press, an `input` event, or the form turning clean
 *   and then dirty; not on focus alone, and not when code changes a
 *   form that stays dirty (that change goes with the next untouched
 *   Back).
 * - A key press or a click while a slow page still shows the form just
 *   left arms the guard for it once more; the form then unmounts and
 *   one entry is left: one Back shows the same view once.
 * - A jump through the browser's history list while dirty is not asked
 *   about (Back cannot be cancelled, and the module only learns of it
 *   afterwards). To another page: the work is gone. To an earlier entry
 *   of the same page: the work is still shown and the next untouched
 *   Back leaves without a question. A Forward press after such a jump
 *   can do nothing.
 * - Without the Navigation API, a Leave whose traversal takes over
 *   500 ms (a slow full load of an earlier document's page) is taken
 *   for having nothing below: `onLeaveInPlace` runs as well, and the
 *   reader lands one entry further back.
 * - Without the Navigation API, a router entry above the work that
 *   shows the floor's URL (a tab link back to the first tab) is taken
 *   for the floor: the question comes one Back early. Stay keeps
 *   everything.
 * - Forward after a Leave can reach a state the reader saved past: the
 *   clean create form of a flyout that had moved to what it made.
 * - A finished flow, without the Navigation API (older Safari and
 *   Firefox; every engine the app supports ships it now), tells Back
 *   from Forward by its entries' ids, which only entries of one load
 *   compare. A reload on Done is fine (Done and its steps were made by
 *   the same load); a reload in the middle of the flow costs one extra
 *   Back press (the first re-anchors, the next walks).
 * - A finished flow's walk stops on the first entry: with the Navigation
 *   API the first same-origin entry of the tab (a page of another site
 *   below the wizard stops it too, one more press goes on); without it
 *   the step that finds nothing below is given up after a moment.
 *
 * Marks carry a token unique to the document that made them; an earlier
 * document's are read the same way (they say what the entry is), never
 * matched against this document's memory.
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
/** What an extra entry knows of its floor (UNDER). */
type Under = {
  id: string | null;
  home: string | null;
  from: string | null;
  step: boolean;
  /** The floor's URL when the extra entry was put above it. */
  href: string | null;
  /** The floor is itself a dead extra entry: its token. */
  twin: string | null;
};
const NO_UNDER: Under = {
  id: null,
  home: null,
  from: null,
  step: false,
  href: null,
  twin: null,
};
/** The sentinel the page stands on: its URL and mark. */
let sentinel: { href: string; token: string } | null = null;
/** The base below it: its mark and place. */
let baseToken = "";
let baseIndex: number | null = null;
/** What the live extra entry knows of its floor. */
let under: Under = NO_UNDER;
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
 * The waits of a Leave at Back without the Navigation API (leaveAtBack):
 * each one's timer and popstate listener. Cleared with the last guard
 * (resetHistoryGuard): nothing of them may run once the page is gone, in
 * a test not after its environment is torn down (#1267).
 */
const backWaits = new Set<{
  timer: ReturnType<typeof setTimeout>;
  onMove: () => void;
}>();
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
type Shared = {
  writing: boolean;
  homeOfHere: () => string | null;
  /** The router wrote the current entry (its URL may have changed). */
  replaced: () => void;
  /** Somebody pushed an entry. */
  pushed: () => void;
};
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
    existing.replaced = followSentinel;
    existing.pushed = pushedHere;
    return;
  }
  const state: Shared = {
    writing: false,
    homeOfHere,
    replaced: followSentinel,
    pushed: pushedHere,
  };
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
    replace(data, unused, url);
    if (!state.writing) state.replaced();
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
    push(data, unused, url);
    state.pushed();
  };
}
keepMarks();

/**
 * The live extra entry's URL was changed in place: the guard keeps the
 * new one, so after a Back question the page and its URL still agree.
 */
function followSentinel() {
  if (sentinel && onSentinel())
    sentinel = { ...sentinel, href: window.location.href };
}

/**
 * The token of the extra entry the module pushed last, while that entry
 * is still the last of the history: nothing was pushed and nothing
 * traversed since. For browsers without the Navigation API, which
 * cannot tell whether entries lie above the current one.
 */
let topToken: string | null = null;
function notOnTop() {
  topToken = null;
}
/**
 * Somebody pushed an entry: it is not on top, and a finished flow stands
 * on the new entry (not from a popstate listener: the flow compares the
 * entry a traversal lands on with the one it left).
 */
function pushedHere() {
  notOnTop();
  if (finished) standHere(finished);
}
if (typeof window !== "undefined")
  window.addEventListener("popstate", notOnTop);

/**
 * No entry lies above the extra entry `token` the page stands on, so
 * Forward goes nowhere: told by the Navigation API, else by the
 * module's own record.
 */
function nothingAbove(token: string): boolean {
  const index = currentIndex();
  const entries = navigationApi()?.entries?.();
  if (index !== null && entries) return entries.length - 1 === index;
  return topToken === token;
}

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
    href: text(value.href),
    twin: text(value.twin),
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
 * On a guard's extra entry, live or dead: what it knows of the entry
 * below it. Null on any other entry.
 */
function underHere(): Under | null {
  if (sentinel && onSentinel()) return under;
  return deadExtraToken() === null ? null : underOf(stateOf());
}

/**
 * The page stands on a dead extra entry that still shows what its floor
 * shows (its URL was not changed in place since): a twin of the floor,
 * so it can stand for it. One whose URL changed is a page state of its
 * own; only Back from it still goes on past its floor.
 */
function onDeadTwin(): boolean {
  return (
    deadExtraToken() !== null &&
    underOf(stateOf()).href === window.location.href
  );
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

/** The page stands on an entry of `href`'s path. */
function onPathOf(href: string): boolean {
  return (
    new URL(href, window.location.href).pathname === window.location.pathname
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

/**
 * Arms the guard where the page stands: the current entry becomes the
 * floor (marked) and the extra entry goes above it, which also drops
 * every entry above (Forward from unsaved work would lose it unasked).
 * Standing on a dead extra entry that is still a twin of its floor, with
 * nothing above it, that entry is taken up again as the live one, so a
 * page saved and edited many times keeps one extra entry. Never a
 * traversal and never a URL change: arming happens at a keystroke.
 */
function armSentinel() {
  if (sentinel) {
    if (onSentinel()) return;
    // Left behind: the router pushed above it (a link to another state).
    // It is history now; what needs guarding is guarded here.
    sentinel = null;
  }
  const href = window.location.href;
  const dead = deadExtraToken();
  if (dead !== null && onDeadTwin() && nothingAbove(dead)) {
    under = underOf(stateOf());
    baseToken = dead;
    const index = currentIndex();
    baseIndex = index === null ? null : index - 1;
    sentinel = { href, token: dead };
    write("replace", { [SENTINEL]: dead, [UNDER]: under });
    lastStale = null;
    return;
  }
  const below = underHere();
  const place = placeOfHere();
  const before = stateOf();
  armed += 1;
  baseToken = `${DOCUMENT}:${armed}`;
  baseIndex = currentIndex();
  under = {
    id: place.id,
    home: place.home,
    from: below ? below.from : text(before?.[FROM]),
    step: isStep(before),
    href,
    twin: dead,
  };
  // The floor keeps its state (Next.js's router state included), marked.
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
  // Only the module's marks: Next.js adds its own router state.
  write("push", { [SENTINEL]: baseToken, [UNDER]: under }, href);
  topToken = baseToken;
  sentinel = { href, token: baseToken };
  lastStale = null;
}

/**
 * Steps back off the guard's extra entry (the live one, or one retired
 * at a save that is still a twin of its floor), if the page stands on
 * it; resolves once the page stands on the floor. For two cases only: a
 * page that closes its editor in place, and a page that swaps what a
 * still dirty editor shows by an in-place URL change (a new item's first
 * save in the custom API builder). Never after a save that turned the
 * guard clean: that needs no call, also when a navigation follows at
 * once, and a Back here would cancel that navigation.
 */
export function releaseHistoryGuard(): Promise<void> {
  if (releasing) return releasing;
  if (typeof window === "undefined") return Promise.resolve();
  // The live extra entry, or one retired at a save that is still a twin
  // of its floor. Any other entry is a page state: nothing to take back.
  const retired = typeof stateOf()?.[STALE] === "string" && onDeadTwin();
  if (!onSentinel() && !retired) {
    sentinel = null;
    return Promise.resolve();
  }
  sentinel = null;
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
  const live = sentinel !== null && onSentinel();
  write(live || onDeadTwin() ? "replace" : "push", state, href);
  if (live) {
    sentinel = null;
    // A guard that does not follow the page's entries (no entryKey: an
    // editor under a flyout that opens) still holds its work here: it is
    // guarded again on the new entry. Keyed guards arm themselves.
    queueMicrotask(() => {
      if (needsSentinel((guard) => !guard.keyed)) armSentinel();
    });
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
  if (below) {
    sentinel = null;
    ownPops.push(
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
  if (sentinel !== null) return onSentinel();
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
  for (const wait of backWaits) {
    clearTimeout(wait.timer);
    window.removeEventListener("popstate", wait.onMove);
  }
  backWaits.clear();
  sentinel = null;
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
  /** Ends the watch a Leave that landed on its own page set up. */
  stopWatching: (() => void) | null;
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

/**
 * For a Back that lands here: on past the floor of the dead extra entry
 * it came from (`via`, its token), which shows nothing new, and so on
 * while that floor was itself a dead extra entry; then `done`.
 */
function pastTwins(via: string | null, done: () => void = () => {}) {
  return () => {
    if (via === null || stateOf()?.[BASE] !== via) {
      done();
      return;
    }
    ownPops.push(pastTwins(deadExtraToken(), done));
    window.history.back();
  };
}

/**
 * The one popstate listener, while a guard is registered. Registered
 * again, it reads where the page stands now (a stale entry it came back
 * to through a page without guards).
 */
let listening = false;
function syncHistoryListener() {
  const wanted = historyGuards.size > 0 || finished !== null;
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

function registerHistoryGuard(guard: HistoryGuard): () => void {
  historyGuards.add(guard);
  syncHistoryListener();
  return () => {
    guard.alive = false;
    guard.stopWatching?.();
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
  guardsOwnPop = false;
  const cameFromStale = lastStale;
  lastStale = deadExtraToken();
  const own = ownPops.shift();
  if (own) {
    guardsOwnPop = true;
    // A finished flow follows where the module's own steps lead (its own
    // steps place it themselves), so a later Forward is never taken for a
    // Back.
    const flow = finished;
    const flowsOwn = !!flow && flow.pops.has(own);
    own();
    if (flow && !flowsOwn && finished === flow) standHere(flow);
    return;
  }
  if (finished && finishedFlowPop(finished)) {
    // A Back from a finished flow (finishPageStates) onto one of its
    // earlier states: on past every state of the page, as Leave goes.
    guardsOwnPop = true;
    return;
  }
  if (cameFromStale !== null && stateOf()?.[BASE] === cameFromStale) {
    // Back from a stale extra entry onto its base: the same page, so a
    // press that would show nothing new; on past the base (and past
    // the next one too, where that base was itself a stale entry).
    guardsOwnPop = true;
    pastTwins(cameFromStale)();
    return;
  }
  if (!sentinel) return;
  if (!onBase()) {
    // Somewhere else on the page's own path (a state the router pushed
    // above the extra entry, an in-page anchor): the work is still here
    // and the extra entry still guards it, live. On another path the
    // page is left (a jump through the history list): it is history.
    if (!onSentinel() && !onPathOf(sentinel.href)) sentinel = null;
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
    quietStep(target, deadExtraToken());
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
  ownPops.push(() => {
    const state = stateOf();
    if (
      twin !== null &&
      state?.[BASE] === twin &&
      text(state?.[HOME]) === guard.home &&
      text(state?.[ID]) !== guard.home
    ) {
      quietStep(guard, deadExtraToken());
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

/**
 * Leave chosen for the page's own guard: Back past the floor, and on past
 * every entry below it that still shows what was asked about: a state of
 * the same page (it shares the floor's home), a dead extra entry that
 * stands for one, and the floor of a dead extra entry it passed.
 */
function leaveAtBack(target: HistoryGuard, href: string) {
  target.leaving.current = true;
  const family = under.home ?? under.id;
  const path = new URL(href, window.location.href).pathname;
  const offThePage = (passed: string | null) => () => {
    const state = stateOf();
    const onPath = window.location.pathname === path;
    const dead = deadExtraToken();
    // A dead extra entry stands for its floor: a state of the page when
    // its floor was one.
    const identity = dead === null ? NO_UNDER : underOf(state);
    const twinOfPassed = passed !== null && state?.[BASE] === passed;
    const ofThePage =
      onPath &&
      family !== null &&
      text(state?.[HOME] ?? state?.[ID] ?? identity.home ?? identity.id) ===
        family;
    if (!twinOfPassed && !ofThePage) {
      landed(target, path);
      return;
    }
    ownPops.push(offThePage(dead));
    window.history.back();
  };
  // The floor itself may be a dead extra entry: its floor is a twin too.
  const first = offThePage(under.twin);
  // Past the floor: from the extra entry, two entries back.
  const index = currentIndex();
  if (index !== null && baseIndex !== null) {
    if (baseIndex === 0) {
      stayInPlace(target, href);
      return;
    }
    sentinel = null;
    ownPops.push(first);
    window.history.go(baseIndex - 1 - index);
    return;
  }
  // Without the Navigation API: a traversal that goes nowhere within a
  // moment means there was no entry below.
  const step = onSentinel() ? -2 : -1;
  sentinel = null;
  let moved = false;
  const onMove = () => (moved = true);
  window.addEventListener("popstate", onMove, { once: true });
  ownPops.push(first);
  window.history.go(step);
  const wait = {
    onMove,
    timer: setTimeout(() => {
      backWaits.delete(wait);
      window.removeEventListener("popstate", onMove);
      if (moved) return;
      // Nowhere to go: the pop it waited for never comes.
      ownPops = ownPops.filter((pop) => pop !== first);
      if (target.alive) stayInPlace(target, href);
    }, 500),
  };
  backWaits.add(wait);
}

/**
 * Where a Leave landed. On another path the page is left. On the page's
 * own path the guard that asked may still be mounted with its work (an
 * entry of the page the module could not place), or about to unmount (a
 * form on one tab, however late the page renders the tab before). No
 * timer can tell the two apart, and none tries: the Leave stands as the
 * reader's consent to lose the work as it was. Only if the reader goes
 * on working there (a key, a pointer press, an input), with that guard
 * still mounted and dirty on its page, does it guard again, armed at
 * that moment like any arming.
 */
function landed(target: HistoryGuard, path: string) {
  if (window.location.pathname !== path) return;
  const stop = () => {
    for (const type of WORKING)
      document.removeEventListener(type, resume, true);
    if (target.stopWatching === stop) target.stopWatching = null;
  };
  const resume = () => {
    stop();
    if (
      !target.alive ||
      !target.dirty() ||
      !target.leaving.current ||
      window.location.pathname !== path ||
      ownPops.length > 0
    )
      return;
    target.leaving.current = false;
    armSentinel();
  };
  target.stopWatching?.();
  target.stopWatching = stop;
  for (const type of WORKING) document.addEventListener(type, resume, true);
}
/** What tells that the reader goes on working on the page. */
const WORKING = ["keydown", "pointerdown", "input"] as const;

/** Leave with nothing below: close in place, or keep guarding. */
function stayInPlace(target: HistoryGuard, href: string) {
  sentinel = { href, token: baseToken };
  const close = target.leaveInPlace();
  if (!close) {
    target.leaving.current = false;
    return;
  }
  void releaseHistoryGuard().then(() => {
    if (target.alive) close();
  });
}

/*
 * A finished flow (finishPageStates). A wizard whose steps are states of
 * one page (`?step=`) ends on a state that shows what it made (Done);
 * every earlier state of the page would show that same Done again once
 * the flow is finished, so the reader's Back from it would seem to do
 * nothing, once per step. While a flow is marked finished, a Back the
 * reader pressed that lands on an earlier state of its page's family
 * goes on past every state of that family (the walk Leave makes at Back,
 * leaveAtBack) to the entry before the page.
 *
 * Its five rules, each a test (leave-guard-finished.test.tsx):
 * 1. It only carries on a Back the reader pressed; it never moves by
 *    itself.
 * 2. It never acts on Forward: it acts only when the entry landed on lies
 *    below the one the page stood on, told by the Navigation API's index,
 *    else by the entries' own ids (`${DOCUMENT}.${n}`, counted up as
 *    entries are made, so of one document a smaller n is older). Where
 *    neither tells (no Navigation API and entries of another load), it
 *    does nothing.
 * 3. It never acts while any guard of the page holds unsaved work: that
 *    guard's own rules decide Back then.
 * 4. It never outlives its flow: releasing the flow drops its queued
 *    steps, and each step checks that its flow is still the current one.
 * 5. It never steps back from the first entry: with the Navigation API
 *    the walk stops at index 0; without it a step that finds nothing
 *    below (no popstate within a moment) is dropped.
 */
type Finished = {
  /** The family (home) of the page's states. */
  family: string;
  /** The page's path. */
  path: string;
  /** The entry that shows the finished flow. */
  id: string;
  /** Where the page stood last: its index (Navigation API) and id. */
  at: { index: number | null; id: string | null };
  /** Its queued steps and their give-up timers. */
  pops: Set<() => void>;
  timers: Set<ReturnType<typeof setTimeout>>;
};
let finished: Finished | null = null;

/** The current entry's id, as its own state or its extra entry tells. */
function idHere(): string | null {
  const state = stateOf();
  const dead = deadExtraToken();
  return text(state?.[ID]) ?? (dead === null ? null : underOf(state).id);
}

/** The page stands on a state of the finished flow's family. */
function onFinishedFamily(flow: Finished): boolean {
  if (window.location.pathname !== flow.path) return false;
  const state = stateOf();
  const dead = deadExtraToken();
  const identity = dead === null ? NO_UNDER : underOf(state);
  const id = text(state?.[ID]) ?? identity.id;
  return (text(state?.[HOME]) ?? id ?? identity.home) === flow.family;
}

/** An id's place among the entries one load made; null: not ours. */
function ordinal(id: string | null): { load: string; n: number } | null {
  const at = id?.lastIndexOf(".") ?? -1;
  if (!id || at < 0) return null;
  const n = Number(id.slice(at + 1));
  return Number.isInteger(n) ? { load: id.slice(0, at), n } : null;
}

/**
 * The entry the page landed on lies below the one it stood on (a Back):
 * by the Navigation API's index, else by the ids of one load; false when
 * neither can tell.
 */
function landedBelow(flow: Finished): boolean {
  const index = currentIndex();
  if (index !== null && flow.at.index !== null) return index < flow.at.index;
  const here = ordinal(idHere());
  const before = ordinal(flow.at.id);
  return !!here && !!before && here.load === before.load && here.n < before.n;
}

/** Remembers where the page stands now, for the next traversal. */
function standHere(flow: Finished) {
  flow.at = { index: currentIndex(), id: idHere() };
}

/** Lets go of a flow: no step of it may act any more. */
function dropFlow(flow: Finished) {
  for (const timer of flow.timers) clearTimeout(timer);
  flow.timers.clear();
  if (flow.pops.size) ownPops = ownPops.filter((pop) => !flow.pops.has(pop));
  flow.pops.clear();
  if (finished === flow) finished = null;
}

/**
 * A traversal while a flow is finished, before the guards look at it:
 * true when it was the flow's (a Back it carries on). Rule 2: only a
 * Back; rule 3: not while a guard holds unsaved work.
 */
function finishedFlowPop(flow: Finished): boolean {
  const back = landedBelow(flow);
  if (
    !back ||
    sentinel !== null ||
    needsSentinel() ||
    !onFinishedFamily(flow)
  ) {
    standHere(flow);
    return false;
  }
  stepPastFamily(flow);
  return true;
}

/**
 * One step of the walk past the flow's family: a Back of the module's
 * own, queued as the flow's, given up when nothing lies below (rule 5).
 * Each step checks first that its flow is still the finished one and
 * that no guard turned dirty meanwhile (rules 3 and 4).
 */
function stepPastFamily(flow: Finished) {
  if (finished !== flow) return;
  // Where this step leaves from: its traversal must land below it.
  standHere(flow);
  if (currentIndex() === 0) return;
  let moved = false;
  const step = () => {
    moved = true;
    flow.pops.delete(step);
    if (finished !== flow) return;
    // Rule 2 for a queued step too: a traversal that did not land below
    // (a Forward pressed while the step waited) is not its Back.
    const back = landedBelow(flow);
    if (!back || needsSentinel() || !onFinishedFamily(flow)) {
      standHere(flow);
      return;
    }
    stepPastFamily(flow);
  };
  flow.pops.add(step);
  ownPops.push(step);
  if (currentIndex() === null) {
    // Without the Navigation API: a Back that goes nowhere within a
    // moment found nothing below; its step is dropped.
    const timer = setTimeout(() => {
      flow.timers.delete(timer);
      if (moved) return;
      flow.pops.delete(step);
      ownPops = ownPops.filter((pop) => pop !== step);
      standHere(flow);
    }, 500);
    flow.timers.add(timer);
  }
  window.history.back();
}

/**
 * Marks the flow on the page's current entry as finished (a wizard made
 * what it set up and shows it, its Done step): from now on, until the
 * returned function is called, the reader's Back from it leaves the page
 * in one press, past every state the page pushed on the way (its steps),
 * to the entry before the page. Call it on the entry that shows the
 * finished flow; call the returned function when the flow is no longer
 * finished (a new one starts) or the page unmounts (useFinishedPageStates
 * does both). Without effect while a guard holds unsaved work.
 */
export function finishPageStates(): () => void {
  if (typeof window === "undefined") return () => {};
  if (finished) dropFlow(finished);
  const { id, home } = placeOfHere();
  const flow: Finished = {
    family: home,
    path: window.location.pathname,
    id,
    at: { index: currentIndex(), id },
    pops: new Set(),
    timers: new Set(),
  };
  finished = flow;
  syncHistoryListener();
  // A document left for the back/forward cache takes no step along: a
  // step still queued then would take the next traversal after a
  // restore for its own. Restored, the flow stands where the page is.
  const onPageHide = () => {
    for (const timer of flow.timers) clearTimeout(timer);
    flow.timers.clear();
    if (flow.pops.size) ownPops = ownPops.filter((pop) => !flow.pops.has(pop));
    flow.pops.clear();
  };
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted && finished === flow) standHere(flow);
  };
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("pageshow", onPageShow);
  return () => {
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("pageshow", onPageShow);
    dropFlow(flow);
    syncHistoryListener();
  };
}

/**
 * finishPageStates for a component: while `done` (a wizard's Done step is
 * shown for what it made), Back leaves the page in one press.
 */
export function useFinishedPageStates(done: boolean): void {
  useEffect(() => (done ? finishPageStates() : undefined), [done]);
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
 * For implementers, in three sentences:
 * - Put `useLeaveGuard(dirty, …, { history: true })` in the component
 *   that holds the work and keep that component mounted across every
 *   state the page pushes (no `key` by tab, no skeleton swap); change
 *   the URL only through the module's helpers or the router on the same
 *   path, never a raw `history.pushState` / `replaceState`.
 * - After a save, just turn clean and navigate as you like; never call
 *   `releaseHistoryGuard` or step back after a save, and use `entryKey`
 *   only for a component that stays mounted while the URL changes what
 *   it shows (a wizard's step, Data & measures' model).
 * - Leave from a page guard goes back past every state of the page that
 *   led to the form, so a test should expect the page or the list
 *   before it, not the previous tab or a pushed filter, and a
 *   `GuardedFlyout` always closes in place.
 *
 * The three rules for pages, in full (packages/ui README, "Page
 * patterns"):
 * 1. Every URL change a page makes itself goes through this module
 *    (`useUrlState().shallow`, `ShallowLink`, `useFlyoutParam`,
 *    `pushPageState` / `replacePageState`), never a raw
 *    `history.pushState` / `replaceState`. Next links, `RouteTabs` and
 *    `router.push` / `replace` to the same path are fine too: the module
 *    marks them. Create and edit happen in a `GuardedFlyout` opened by
 *    `useFlyoutParam`, its form keyed by the parameter; after a create
 *    that keeps the flyout open, move it to the new item by replacing
 *    its parameter.
 * 2. A dirty editor registers `useLeaveGuard(dirty, …, { history: true })`
 *    in the component that holds the work, and that component stays
 *    mounted across the states pushed above it (do not key it by tab or
 *    swap it for a loading skeleton). Back between states pushed after
 *    the entry it mounted on never asks, Back from that entry asks.
 *    Leave goes back past where the guard was mounted and past the
 *    earlier states of the same page that led there, so it may land
 *    before the tab or filter the reader came from (a whole-page editor
 *    leaves its page; a form on one tab leaves the form and lands on the
 *    tab before or on the page before; an item editor opened over a
 *    filtered list lands on the list without a filter that was pushed
 *    above it, while a filter written in place stays); a
 *    `GuardedFlyout` closes in place. Only a component that stays
 *    mounted while the URL changes what it holds passes `entryKey`
 *    (Data & measures' workspace, a wizard's `?step=`).
 * 3. A save may navigate at once (`router.push`, `replace`, `refresh`):
 *    turning clean is enough. Never step back or call
 *    `releaseHistoryGuard` after a save.
 * The accepted limits: "Known limits" in this file's header and in the
 * README.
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
      stopWatching: null,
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
        { ...(stateOf() ?? {}), [SENTINEL]: sentinel.token, [UNDER]: under },
        "",
        sentinel.href,
      );
  });
  return dialog;
}
