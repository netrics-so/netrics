"use client";

/**
 * The guard's extra entry: arming, retiring and releasing it, and the
 * steps past dead extra entries.
 */

import {
  currentIndex,
  deadExtraToken,
  isStep,
  nothingAbove,
  onDeadTwin,
  onSentinel,
  placeOfHere,
  underHere,
  underOf,
  write,
} from "./entries";
import {
  backWaits,
  BASE,
  DOCUMENT,
  FROM,
  memory,
  releaseWaiters,
  SENTINEL,
  STALE,
  stateOf,
  text,
  UNDER,
} from "./model";

/**
 * Arms the guard where the page stands: the current entry becomes the
 * floor (marked) and the extra entry goes above it, which also drops
 * every entry above (Forward from unsaved work would lose it unasked).
 * Standing on a dead extra entry that is still a twin of its floor, with
 * nothing above it, that entry is taken up again as the live one, so a
 * page saved and edited many times keeps one extra entry. Never a
 * traversal and never a URL change: arming happens at a keystroke.
 */
export function armSentinel() {
  if (memory.sentinel) {
    if (onSentinel()) return;
    // Left behind: the router pushed above it (a link to another state).
    // It is history now; what needs guarding is guarded here.
    memory.sentinel = null;
  }
  const href = window.location.href;
  const dead = deadExtraToken();
  if (dead !== null && onDeadTwin() && nothingAbove(dead)) {
    memory.under = underOf(stateOf());
    memory.baseToken = dead;
    const index = currentIndex();
    memory.baseIndex = index === null ? null : index - 1;
    memory.sentinel = { href, token: dead };
    write("replace", { [SENTINEL]: dead, [UNDER]: memory.under });
    memory.lastStale = null;
    return;
  }
  const below = underHere();
  const place = placeOfHere();
  const before = stateOf();
  memory.armed += 1;
  memory.baseToken = `${DOCUMENT}:${memory.armed}`;
  memory.baseIndex = currentIndex();
  memory.under = {
    id: place.id,
    home: place.home,
    from: below ? below.from : text(before?.[FROM]),
    step: isStep(before),
    href,
    twin: dead,
  };
  // The floor keeps its state (Next.js's router state included), marked.
  // No URL: the router then takes it as no navigation at all.
  write("replace", { ...(before ?? {}), [BASE]: memory.baseToken });
  pushSentinel(href);
}

/**
 * No guard needs the sentinel any more (the work was saved or dropped):
 * it is left standing, unmarked as the sentinel, instead of taken back
 * by a Back of the module's own, which would cancel a navigation the
 * save starts. Back from it later goes on past its base by itself.
 */
export function retireSentinel() {
  if (!memory.sentinel) return;
  if (!onSentinel()) {
    memory.sentinel = null;
    return;
  }
  const token = memory.sentinel.token;
  memory.sentinel = null;
  // No URL: no navigation for the router, which may be navigating.
  write("replace", { [STALE]: token, [UNDER]: memory.under });
  memory.lastStale = token;
}

/** The sentinel above the base (the base already marked). */
export function pushSentinel(href: string) {
  // Only the module's marks: Next.js adds its own router state.
  write("push", { [SENTINEL]: memory.baseToken, [UNDER]: memory.under }, href);
  memory.topToken = memory.baseToken;
  memory.sentinel = { href, token: memory.baseToken };
  memory.lastStale = null;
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
  if (memory.releasing) return memory.releasing;
  if (typeof window === "undefined") return Promise.resolve();
  // The live extra entry, or one retired at a save that is still a twin
  // of its floor. Any other entry is a page state: nothing to take back.
  const retired = typeof stateOf()?.[STALE] === "string" && onDeadTwin();
  if (!onSentinel() && !retired) {
    memory.sentinel = null;
    return Promise.resolve();
  }
  memory.sentinel = null;
  memory.releasing = new Promise<void>((resolve) => {
    const done = () => {
      memory.releasing = null;
      resolve();
    };
    if (!memory.listening) {
      // Nobody hears popstate (no guard, no finished flow): a queued own
      // step would wait for a listener and take the reader's next Back
      // for its own. This Back's popstate tells that it is done.
      unheardStep(-1, done);
      return;
    }
    releaseWaiters.add(done);
    memory.ownPops.push(done);
    window.history.back();
  });
  return memory.releasing;
}

/** Forgets the guard's history state (its page is gone). */
export function resetHistoryGuard() {
  for (const wait of backWaits) {
    clearTimeout(wait.timer);
    window.removeEventListener("popstate", wait.onMove);
  }
  backWaits.clear();
  memory.sentinel = null;
  const waiting = memory.ownPops;
  memory.ownPops = [];
  memory.releasing = null;
  // Only what waits for a release is told; a step that would have gone
  // on (past a dead entry, off the page) belongs to the page now gone.
  for (const done of waiting) if (releaseWaiters.has(done)) done();
}

/**
 * For a Back that lands here: on past the floor of the dead extra entry
 * it came from (`via`, its token), which shows nothing new, and so on
 * while that floor was itself a dead extra entry; then `done`.
 */
export function pastTwins(via: string | null, done: () => void = () => {}) {
  return () => {
    if (via === null || stateOf()?.[BASE] !== via) {
      done();
      return;
    }
    memory.ownPops.push(pastTwins(deadExtraToken(), done));
    window.history.back();
  };
}

/** The page stands below the live extra entry's floor (a jump landed). */
export function jumpedBelowFloor(): boolean {
  const index = currentIndex();
  return (
    memory.sentinel !== null &&
    memory.baseIndex !== null &&
    index !== null &&
    index < memory.baseIndex
  );
}

/**
 * A step through the history (`delta`) while nobody hears popstate:
 * `done` runs when it lands. Should a guard register before then, the
 * listener takes it over as one of the module's own steps
 * (syncHistoryListener), so it is never taken for the reader's Back.
 */
export function unheardStep(delta: number, done: () => void = () => {}) {
  const landed = () => {
    window.removeEventListener("popstate", landed);
    if (memory.unheard === landed) memory.unheard = null;
    done();
  };
  memory.unheard = landed;
  window.addEventListener("popstate", landed);
  window.history.go(delta);
}
