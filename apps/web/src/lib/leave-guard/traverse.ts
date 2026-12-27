"use client";

/**
 * A jump through the browser's history list (a long press on Back, the
 * history menu) to an entry below the guard's floor while a guard holds
 * unsaved work. One Back from the extra entry lands on the floor and is
 * asked about there (back-pop.ts); a jump past the floor would leave the
 * work unasked.
 *
 * With the Navigation API a traversal within the document fires a
 * `navigate` event first, which the page may cancel: the jump is held
 * and the innermost dirty guard asked. Stay: nothing moved. Leave: the
 * same jump again, let through, and the guards that held work count as
 * left (as after a Leave at Back: one that goes on working on its page
 * is armed again then).
 *
 * The browser may refuse the hold (the event is not cancelable: no user
 * activation since the page last held one, or a traversal to another
 * document). The jump then goes through; where it lands on the page's
 * own path with the work still shown, the guard is armed again there
 * (onHistoryPop, `jumpedBelowFloor`), so the next Back asks. Without the
 * Navigation API nothing tells a jump from a Back (the known limit).
 */

import { landed } from "./back-pop";
import { navigationApi, onSentinel } from "./entries";
import { armSentinel } from "./extra-entry";
import { memory } from "./model";
import { historyGuards, innermostDirty, needsSentinel } from "./registry";

/** The Navigation API's `navigate` event, as far as the guard reads it. */
type NavigateEvent = Event & {
  navigationType?: string;
  destination?: { index: number; key: string } | null;
};

/** A traversal the reader started that would land below the floor. */
function jumpsPastFloor(index: number): boolean {
  return (
    memory.sentinel !== null &&
    memory.baseIndex !== null &&
    index < memory.baseIndex &&
    memory.ownPops.length === 0 &&
    needsSentinel()
  );
}

export function onNavigate(event: Event) {
  const navigate = event as NavigateEvent;
  const destination = navigate.destination;
  if (navigate.navigationType !== "traverse" || !destination) return;
  if (memory.passingJump === destination.key) {
    memory.passingJump = null;
    return;
  }
  if (!jumpsPastFloor(destination.index) || !navigate.cancelable) return;
  const target = innermostDirty();
  if (!target) return;
  navigate.preventDefault();
  if (memory.askingBack) return;
  memory.askingBack = target;
  void target.ask().then((leave) => {
    if (memory.askingBack === target) memory.askingBack = null;
    if (!target.alive || !leave) return;
    leaveByJump(destination.key);
  });
}

/** Leave chosen for a jump: the same jump, let through. */
function leaveByJump(key: string) {
  const navigation = navigationApi();
  if (!navigation?.traverseTo) return;
  // The extra entry the page stands on; gone if the reader moved while
  // the question was open (the jump still goes, as chosen).
  const was = memory.sentinel;
  const path = new URL(was?.href ?? window.location.href, window.location.href)
    .pathname;
  // The guards this jump leaves; one that was leaving already stays so.
  const left = [...historyGuards].filter(
    (guard) => guard.dirty() && !guard.leaving.current,
  );
  for (const guard of left) guard.leaving.current = true;
  memory.sentinel = null;
  const arrived = () => {
    for (const guard of left) if (guard.alive) landed(guard, path);
  };
  memory.ownPops.push(arrived);
  memory.passingJump = key;
  navigation.traverseTo(key)?.finished?.catch(() => {
    // The jump did not happen after all (the entry is gone, another
    // navigation came first): nothing waits for it, and the work that
    // is still shown is guarded as before.
    memory.passingJump = null;
    memory.ownPops = memory.ownPops.filter((pop) => pop !== arrived);
    for (const guard of left) if (guard.alive) guard.leaving.current = false;
    if (was && memory.sentinel === null) {
      memory.sentinel = was;
      if (!onSentinel()) memory.sentinel = null;
    }
    if (needsSentinel()) armSentinel();
  });
}
