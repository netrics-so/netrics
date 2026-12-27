"use client";

/** The leave guard hook: links, beforeunload, leaving from code, Back. */

import { useContext, useEffect, useRef, type ReactNode } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { useT } from "@/lib/i18n/client";
import { announceLeave, registerLeaveCheck } from "@/lib/leave-check";

import {
  type HistoryGuard,
  homeHere,
  needsSentinel,
  registerHistoryGuard,
} from "./back-guards";
import {
  GuardLayer,
  LEAVE_GUARD_SELF,
  leaveQuestion,
  leavesPage,
  UnsavedWork,
} from "./contexts";
import { onBase, onSentinel, placeOfHere } from "./entries";
import {
  armSentinel,
  releaseHistoryGuard,
  retireSentinel,
} from "./extra-entry";
import { memory, SENTINEL, stateOf, UNDER } from "./model";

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
 * With `{ history: true }` browser Back asks too (see the model, model.ts).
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
 * The accepted limits: "Known limits" in model.ts's header and in the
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
      if (anchor === memory.repeating || anchor.hasAttribute(LEAVE_GUARD_SELF))
        return;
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
          memory.repeating = anchor;
          try {
            anchor.click();
          } finally {
            memory.repeating = null;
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
    if (history && moved && guard && !(memory.sentinel && onSentinel()))
      guard.home = homeHere();
    if (dirty) {
      if (guard && guard.since === 0) guard.since = ++memory.dirtiedLast;
      if (history && moved) {
        // Another entry to guard: what was left behind is not this one.
        leaving.current = false;
        if (memory.sentinel && !onSentinel()) memory.sentinel = null;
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
    if (
      !history ||
      !memory.sentinel ||
      stateOf()?.[SENTINEL] === memory.sentinel.token
    )
      return;
    if (window.location.href === memory.sentinel.href && !onBase())
      window.history.replaceState(
        {
          ...(stateOf() ?? {}),
          [SENTINEL]: memory.sentinel.token,
          [UNDER]: memory.under,
        },
        "",
        memory.sentinel.href,
      );
  });
  return dialog;
}
