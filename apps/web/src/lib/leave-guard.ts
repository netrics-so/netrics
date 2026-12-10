"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { useConfirmation, type Question } from "@/components/confirm-dialog";
import { useT } from "@/lib/i18n/client";
import { registerLeaveCheck } from "@/lib/leave-check";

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
 * Browser Back (opt-in, `{ history: true }`): Back cannot be cancelled,
 * so while there are unsaved changes the page stands on an extra history
 * entry of its own URL (a sentinel). Back then only leaves the sentinel:
 * the URL stays and nothing changes, and the guard asks. Stay puts the
 * sentinel back; Leave goes back once more, past the page. Once the
 * changes are saved or discarded the sentinel is taken back
 * (releaseHistoryGuard), so no dead entry stays in the history.
 */
const SENTINEL = "netricsLeaveGuard";
/** The current entry is our sentinel. */
let sentinel = false;
/** Back presses this module makes itself, with what waits for them. */
const ownPops: (() => void)[] = [];
let releasing: Promise<void> | null = null;

const onSentinel = () =>
  (window.history.state as Record<string, unknown> | null)?.[SENTINEL] === true;

function armSentinel() {
  if (sentinel) return;
  // Only the marker: Next.js adds its own router state to the entry.
  window.history.pushState({ [SENTINEL]: true }, "", window.location.href);
  sentinel = true;
}

/**
 * Takes the history guard's extra entry back, if the page stands on it;
 * resolves once it is gone. Call before changing the URL in place (a new
 * item's first save) or navigating after a confirmed leave.
 */
export function releaseHistoryGuard(): Promise<void> {
  if (releasing) return releasing;
  if (!sentinel || typeof window === "undefined" || !onSentinel()) {
    sentinel = false;
    return Promise.resolve();
  }
  sentinel = false;
  releasing = new Promise<void>((resolve) => {
    ownPops.push(() => {
      releasing = null;
      resolve();
    });
    window.history.back();
  });
  return releasing;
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
 * With `{ history: true }` browser Back asks too (see the sentinel above):
 * for a page whose editor is URL state on the route it shares with a list.
 */
export function useLeaveGuard(
  dirty: boolean,
  overrideMessage?: string,
  options: { history?: boolean } = {},
): ReactNode {
  const history = options.history === true;
  const t = useT("studio.editor");
  const common = useT("common");
  const { ask, dialog } = useConfirmation();
  const dirtyRef = useRef(dirty);
  /** A leave was confirmed: the sentinel is not put back meanwhile. */
  const leaving = useRef(false);
  dirtyRef.current = dirty;
  const askRef = useRef<() => Promise<boolean>>(null);
  askRef.current = () => {
    const question: Question = {
      title: overrideMessage ?? t("leaveConfirm"),
      confirm: common("leave"),
      cancel: common("stay"),
      destructive: true,
    };
    return ask(question);
  };

  useEffect(() => {
    // The link whose click was confirmed and is being repeated.
    let confirmed: HTMLAnchorElement | null = null;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (dirtyRef.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
    function onPopState(event: PopStateEvent) {
      const own = ownPops.shift();
      if (own) {
        own();
        return;
      }
      if (!sentinel) return;
      if ((event.state as Record<string, unknown> | null)?.[SENTINEL]) return;
      // Back from the sentinel: the same URL, nothing has changed yet.
      sentinel = false;
      if (!dirtyRef.current) return;
      void askRef.current?.().then((leave) => {
        if (!leave) {
          armSentinel();
          return;
        }
        leaving.current = true;
        window.history.back();
      });
    }
    function onClick(event: MouseEvent) {
      if (!dirtyRef.current || event.defaultPrevented) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor === confirmed) return;
      if (!leavesPage(anchor, event, window.location)) return;
      event.preventDefault();
      event.stopPropagation();
      void askRef.current?.().then(async (leave) => {
        if (!leave) return;
        leaving.current = true;
        // Off the sentinel first, so the history keeps no dead entry.
        if (history) await releaseHistoryGuard();
        // After the dialog is gone: the same click again, so the link
        // navigates the way it would have (Next's Link on the client).
        setTimeout(() => {
          if (!anchor.isConnected) {
            window.location.assign(anchor.href);
            return;
          }
          confirmed = anchor;
          try {
            anchor.click();
          } finally {
            confirmed = null;
          }
        }, 0);
      });
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    // One page at a time guards Back (it owns the sentinel's pops).
    if (history) window.addEventListener("popstate", onPopState);
    // Capture: runs before Next's Link handler navigates client-side.
    document.addEventListener("click", onClick, true);
    // Leaving from code: the same question, unless nothing would be lost.
    const unregister = registerLeaveCheck(async () => {
      if (!dirtyRef.current) return true;
      const leave = (await askRef.current?.()) ?? true;
      if (leave && history) {
        leaving.current = true;
        await releaseHistoryGuard();
      }
      return leave;
    });
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState);
      document.removeEventListener("click", onClick, true);
      unregister();
    };
  }, [history]);
  // While dirty the page stands on its sentinel; clean again, it is taken
  // back. After a confirmed leave nothing is armed again.
  useEffect(() => {
    if (!history) return;
    if (dirty) {
      if (!leaving.current) armSentinel();
    } else {
      leaving.current = false;
      void releaseHistoryGuard();
    }
  }, [dirty, history]);
  useEffect(
    () => () => {
      // Gone (another page): its sentinel, if any, is history now.
      if (history) sentinel = false;
    },
    [history],
  );
  return dialog;
}
