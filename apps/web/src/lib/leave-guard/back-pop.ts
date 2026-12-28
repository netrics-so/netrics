"use client";

/**
 * What the one popstate listener does: the question at Back, Stay, and
 * Leave for a layer or for the page.
 */

import {
  currentIndex,
  deadExtraToken,
  onBase,
  onPathOf,
  onSentinel,
  standHere,
  underOf,
} from "./entries";
import {
  armSentinel,
  jumpedBelowFloor,
  pastTwins,
  pushSentinel,
  releaseHistoryGuard,
} from "./extra-entry";
import { finishedFlowPop } from "./finished";
import {
  backWaits,
  BASE,
  type HistoryGuard,
  HOME,
  ID,
  memory,
  NO_UNDER,
  stateOf,
  text,
} from "./model";
import { innermostDirty, needsSentinel } from "./registry";

export function onHistoryPop() {
  memory.guardsOwnPop = false;
  const cameFromStale = memory.lastStale;
  memory.lastStale = deadExtraToken();
  const own = memory.ownPops.shift();
  if (own) {
    memory.guardsOwnPop = true;
    // A finished flow follows where the module's own steps lead (its own
    // steps place it themselves), so a later Forward is never taken for a
    // Back.
    const flow = memory.finished;
    const flowsOwn = !!flow && flow.pops.has(own);
    own();
    if (flow && !flowsOwn && memory.finished === flow) standHere(flow);
    return;
  }
  if (memory.finished && finishedFlowPop(memory.finished)) {
    // A Back from a finished flow (finishPageStates) onto one of its
    // earlier states: on past every state of the page, as Leave goes.
    memory.guardsOwnPop = true;
    return;
  }
  if (cameFromStale !== null && stateOf()?.[BASE] === cameFromStale) {
    // Back from a stale extra entry onto its base: the same page, so a
    // press that would show nothing new; on past the base (and past
    // the next one too, where that base was itself a stale entry).
    memory.guardsOwnPop = true;
    pastTwins(cameFromStale)();
    return;
  }
  if (!memory.sentinel) return;
  if (jumpedBelowFloor()) {
    // A jump through the history list past the floor that the browser
    // would not hold (traverse.ts). On the page's own path the work is
    // still shown: guarded again here, so the next Back asks. On another
    // path the page is left.
    const onPage = onPathOf(memory.sentinel.href);
    memory.sentinel = null;
    if (onPage && needsSentinel()) {
      armSentinel();
      // Taken back if the work turns out not to be shown here after all
      // (its guard goes as the page renders: registerHistoryGuard).
      // (armSentinel set the sentinel: read past the narrowing above.)
      const armed = (memory as { sentinel: { token: string } | null }).sentinel;
      memory.jumpArmed = armed?.token ?? null;
    }
    return;
  }
  if (!onBase()) {
    // Somewhere else on the page's own path (a state the router pushed
    // above the extra entry, an in-page anchor): the work is still here
    // and the extra entry still guards it, live. On another path the
    // page is left (a jump through the history list): it is history.
    if (!onSentinel() && !onPathOf(memory.sentinel.href))
      memory.sentinel = null;
    return;
  }
  // Back from the sentinel onto the base: the same URL. The sentinel
  // goes back at once, so a further Back while the question is open
  // only steps off it again.
  const { href, token } = memory.sentinel;
  memory.sentinel = null;
  const target = innermostDirty();
  memory.guardsOwnPop = true;
  if (!target) {
    // Nothing is unsaved any more, but the extra entry was not retired
    // yet: a guard turns clean as the page renders and retires it in an
    // effect after that render, and the Back came between the two. It
    // was dead already, so on past the base as from a retired one, not
    // a press that shows nothing.
    pastTwins(token)();
    return;
  }
  if (target.depth === 0 && aboveHome(target)) {
    // Back from a state of the page above where its work began (a tab, a
    // clean flyout): on to the state below, which loses nothing, guarded
    // again there.
    quietStep(target, deadExtraToken());
    return;
  }
  pushSentinel(href);
  if (memory.askingBack) return;
  memory.askingBack = target;
  void target.ask().then((leave) => {
    if (memory.askingBack === target) memory.askingBack = null;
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
 * Back from a state above the guard's home onto the one below it. Where
 * it leaves a stale twin (`twin`, the token of the dead extra entry it
 * stood on), the entry below is that twin's base, the same view: on past
 * it too while that is still above home, so the press shows something.
 */
function quietStep(guard: HistoryGuard, twin: string | null) {
  memory.ownPops.push(() => {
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
    guard.home !== null &&
    memory.under.home === guard.home &&
    memory.under.id !== guard.home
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
  const family = memory.under.home ?? memory.under.id;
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
    memory.ownPops.push(offThePage(dead));
    window.history.back();
  };
  // The floor itself may be a dead extra entry: its floor is a twin too.
  const first = offThePage(memory.under.twin);
  // Past the floor: from the extra entry, two entries back.
  const index = currentIndex();
  if (index !== null && memory.baseIndex !== null) {
    if (memory.baseIndex === 0) {
      stayInPlace(target, href);
      return;
    }
    memory.sentinel = null;
    memory.ownPops.push(first);
    window.history.go(memory.baseIndex - 1 - index);
    return;
  }
  // Without the Navigation API: a traversal that goes nowhere within a
  // moment means there was no entry below.
  const step = onSentinel() ? -2 : -1;
  memory.sentinel = null;
  let moved = false;
  const onMove = () => (moved = true);
  window.addEventListener("popstate", onMove, { once: true });
  memory.ownPops.push(first);
  window.history.go(step);
  const wait = {
    onMove,
    timer: setTimeout(() => {
      backWaits.delete(wait);
      window.removeEventListener("popstate", onMove);
      if (moved) return;
      // Nowhere to go: the pop it waited for never comes.
      memory.ownPops = memory.ownPops.filter((pop) => pop !== first);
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
export function landed(target: HistoryGuard, path: string) {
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
      memory.ownPops.length > 0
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
  memory.sentinel = { href, token: memory.baseToken };
  const close = target.leaveInPlace();
  if (!close) {
    target.leaving.current = false;
    return;
  }
  void releaseHistoryGuard().then(() => {
    if (target.alive) close();
  });
}
