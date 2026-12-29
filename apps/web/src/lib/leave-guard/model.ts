"use client";

import type { Finished, HistoryGuard } from "./types";

export type { Finished, HistoryGuard } from "./types";

/**
 * The model of browser Back (the header below), the marks an entry
 * carries and the module's memory, which the other parts share.
 */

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
 * - A jump through the browser's history list past the floor while
 *   dirty is asked about where the browser lets the page hold it (the
 *   Navigation API's cancelable `navigate` event, traverse.ts). Where it
 *   does not (no Navigation API; no user activation since the page last
 *   held a jump; another document), the jump goes through unasked: to
 *   another page the work is gone; to an earlier entry of the same page
 *   the work is still shown, and with the Navigation API the guard is
 *   armed again there, so the next Back asks (without it, the next
 *   untouched Back leaves without a question, and a Forward press after
 *   such a jump can do nothing). Where the work is not shown where it landed
 *   (another tab), the entry armed there is taken back as its guard
 *   goes (registerHistoryGuard).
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
 * - Forward after a page stepped off the guard's entry before it left
 *   (releaseHistoryGuard: a flyout opened by a direct link and closed
 *   after its save, a theme deleted from its editor with unsaved
 *   changes) can reach that entry once: the clean create form, or the
 *   deleted theme's not-found page. Back never does.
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
 * - A Forward pressed within about a millisecond of a finished flow's own
 *   Back step is lost: the flow pairs its own steps with the history
 *   events in the order they come, so that Forward's event is taken for
 *   its step's (it lands where the step went). Pressed later, Forward is
 *   left alone as always.
 *
 * Marks carry a token unique to the document that made them; an earlier
 * document's are read the same way (they say what the entry is), never
 * matched against this document's memory.
 */
export const SENTINEL = "netricsLeaveGuard";
export const BASE = "netricsLeaveGuardBase";
/**
 * Marks an entry the page put above another entry of itself
 * (pushPageState): Back from it stays on the page. Read only where the
 * browser cannot tell what lies below an entry (backLeavesPage).
 */
export const STEP = "netricsPageStep";
/**
 * On an entry pushPageState made: the URL it was pushed from, so a state
 * the page opened (a flyout) can tell, also after a reload or a write in
 * place, that Back closes it (pageStateFrom).
 */
export const FROM = "netricsPageFrom";
/** Every entry the module touches has an id of its own. */
export const ID = "netricsEntryId";
/**
 * The id of the entry where the page's own state began: a page state
 * (pushPageState, or the router's push to the same path) carries the
 * home of the entry it was pushed from. A page guard asks at Back only
 * on its home entry (or one it cannot place): Back from a state above
 * home returns to another state of the same page and loses nothing.
 */
export const HOME = "netricsEntryHome";
/**
 * On a guard's extra entry, sentinel or stale: the marks of the entry
 * below it (its base), so the extra entry tells what it stands for from
 * itself, also after a reload or with the module's memory gone.
 */
export const UNDER = "netricsLeaveGuardUnder";
/**
 * A guard's extra entry it no longer needs (its work was saved) and left
 * standing instead of taking it back: a Back of its own then would be a
 * popstate that cancels the navigation a save often starts (Next.js
 * drops a pending navigation at any popstate). Back from it onto its
 * base goes on past the base by itself; every such entry is known by
 * its own mark, on whatever page and after a reload.
 */
export const STALE = "netricsLeaveGuardStale";
/** This document's marks: unique per load, counted per arming. */
export const DOCUMENT = Math.random().toString(36).slice(2);
export const newId = () => `${DOCUMENT}.${++memory.ids}`;
/** What an extra entry knows of its floor (UNDER). */
export type Under = {
  id: string | null;
  home: string | null;
  from: string | null;
  step: boolean;
  /** The floor's URL when the extra entry was put above it. */
  href: string | null;
  /** The floor is itself a dead extra entry: its token. */
  twin: string | null;
};
export const NO_UNDER: Under = {
  id: null,
  home: null,
  from: null,
  step: false,
  href: null,
  twin: null,
};

/**
 * The module's memory: which extra entry is live and which steps of its
 * own are under way. One object, so that the modules of the leave guard
 * read and write the same values.
 */
export const memory: {
  /** Armings so far (the base tokens' count). */
  armed: number;
  /** Ids given so far (newId). */
  ids: number;
  /** The sentinel the page stands on: its URL and mark. */
  sentinel: { href: string; token: string } | null;
  /** The base below it: its mark and place. */
  baseToken: string;
  baseIndex: number | null;
  /** What the live extra entry knows of its floor. */
  under: Under;
  /**
   * The STALE token of the entry the page stood on before the last
   * traversal (read from that entry): Back from it onto its base is a
   * press that shows nothing new, so the module goes on past the base.
   */
  lastStale: string | null;
  /** Back presses this module makes itself, with what waits for them. */
  ownPops: (() => void)[];
  releasing: Promise<void> | null;
  /**
   * The link whose leave was confirmed and whose click is being repeated:
   * every guard of the page lets it pass (one question for all of them).
   */
  repeating: HTMLAnchorElement | null;
  /**
   * The token of the extra entry the module pushed last, while that entry
   * is still the last of the history: nothing was pushed and nothing
   * traversed since. For browsers without the Navigation API, which
   * cannot tell whether entries lie above the current one.
   */
  topToken: string | null;
  /** When a history guard last turned dirty (HistoryGuard.since). */
  dirtiedLast: number;
  /** The guard being asked about browser Back (one question at a time). */
  askingBack: HistoryGuard | null;
  /** The last popstate was one of the guards' own steps (lastPopWasLeaveGuards). */
  guardsOwnPop: boolean;
  /** The one popstate listener is installed (syncHistoryListener). */
  listening: boolean;
  /** The finished flow, if any (finishPageStates). */
  finished: Finished | null;
  /** The key of a jump through the history list Leave lets through. */
  passingJump: string | null;
  /** The token of an extra entry armed where a refused jump landed. */
  jumpArmed: string | null;
  /**
   * A step back the module takes while nobody hears popstate: what runs
   * when it lands (unheardStep). Handed to the listener as one of the
   * module's own steps if a guard registers before it lands.
   */
  unheard: (() => void) | null;
} = {
  armed: 0,
  ids: 0,
  sentinel: null,
  baseToken: "",
  baseIndex: null,
  under: NO_UNDER,
  lastStale: null,
  ownPops: [],
  releasing: null,
  repeating: null,
  topToken: null,
  dirtiedLast: 0,
  askingBack: null,
  guardsOwnPop: false,
  listening: false,
  finished: null,
  passingJump: null,
  jumpArmed: null,
  unheard: null,
};

/** The own pops that only tell a release it is done (resetHistoryGuard). */
export const releaseWaiters = new WeakSet<() => void>();
/**
 * The waits of a Leave at Back without the Navigation API (leaveAtBack):
 * each one's timer and popstate listener. Cleared with the last guard
 * (resetHistoryGuard): nothing of them may run once the page is gone, in
 * a test not after its environment is torn down (#1267).
 */
export const backWaits = new Set<{
  timer: ReturnType<typeof setTimeout>;
  onMove: () => void;
}>();

export const stateOf = () =>
  (window.history.state as Record<string, unknown> | null) ?? null;
export const text = (value: unknown) =>
  typeof value === "string" ? value : null;

/**
 * What the one popstate listener and the `navigate` listener run
 * (back-pop.ts, traverse.ts): set once by index.ts, so the modules that
 * add the listeners need not import the modules that hold what they run.
 */
/** What runs before index.ts wired the listeners: an import mistake. */
const unwired = () => {
  throw new Error(
    "lib/leave-guard: import from @/lib/leave-guard (index.ts wires its listeners)",
  );
};
export const listeners: {
  pop: () => void;
  navigate: (event: Event) => void;
} = { pop: unwired, navigate: unwired };
