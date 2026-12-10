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
 * entry of its own URL (the sentinel), and the entry below it (the base)
 * is marked. Back then only leaves the sentinel: the URL stays, nothing
 * changes, and the guard asks. While it asks, every further Back or
 * Forward is absorbed (Next.js never sees it) and walked back to the
 * base, so the answer acts from there: Stay puts the sentinel back, Leave
 * goes back exactly once, past the page. Once the changes are saved or
 * discarded the sentinel is taken back (releaseHistoryGuard), so no dead
 * entry stays. The router sees those extra pops too (its listener came
 * first): while the question is open the page holds what it shows
 * (historyQuestionOpen), so the draft stays mounted until the walk back
 * restores its URL.
 *
 * A router refresh rewrites the current entry's state (Next.js keeps no
 * custom state then), so the sentinel is also known by its URL and the
 * module's own record, and its mark is put back after a render.
 */
const SENTINEL = "netricsLeaveGuard";
const BASE = "netricsLeaveGuardBase";
/** The sentinel the page stands on (or above which it asks): its URL and mark. */
let sentinel: { href: string; token: number } | null = null;
/** The mark of the entry below the sentinel, its URL and its place. */
let baseToken = 0;
let baseHref = "";
let baseIndex: number | null = null;
/** Back presses this module makes itself, with what waits for them. */
let ownPops: (() => void)[] = [];
let releasing: Promise<void> | null = null;
/** The guard asks about browser Back right now. */
let questionOpen = false;

/**
 * Whether the guard is asking about a browser Back: a page holds what it
 * shows meanwhile (the URL may pass over other entries while it walks
 * back to the base).
 */
export function historyQuestionOpen(): boolean {
  return questionOpen;
}

const stateOf = () =>
  (window.history.state as Record<string, unknown> | null) ?? null;
/** The Navigation API's place in the history, where the browser has it. */
function currentIndex(): number | null {
  const navigation = (
    window as unknown as {
      navigation?: { currentEntry?: { index: number } | null };
    }
  ).navigation;
  const index = navigation?.currentEntry?.index;
  return typeof index === "number" && index >= 0 ? index : null;
}

/**
 * Where the page stands relative to the base: by the history's index
 * where the browser tells it, else by the entries' marks and URL (an
 * unmarked entry of the base's URL is the base: the router may have
 * rewritten its state).
 */
function place(): "base" | "sentinel" | "before" | "after" {
  const index = currentIndex();
  if (index !== null && baseIndex !== null)
    return index === baseIndex
      ? "base"
      : index === baseIndex + 1
        ? "sentinel"
        : index < baseIndex
          ? "before"
          : "after";
  const state = stateOf();
  if (baseToken > 0 && state?.[SENTINEL] === baseToken) return "sentinel";
  if (baseToken > 0 && state?.[BASE] === baseToken) return "base";
  return window.location.href === baseHref ? "base" : "before";
}
const onBase = () => baseToken > 0 && place() === "base";

function armSentinel() {
  if (sentinel) return;
  const href = window.location.href;
  baseToken += 1;
  baseHref = href;
  baseIndex = currentIndex();
  // The base keeps its state (Next.js's router state included), marked.
  window.history.replaceState(
    { ...(stateOf() ?? {}), [BASE]: baseToken },
    "",
    href,
  );
  // Only the marker: Next.js adds its own router state to the entry.
  window.history.pushState({ [SENTINEL]: baseToken }, "", href);
  sentinel = { href, token: baseToken };
}

/** The page stands on the sentinel (by its mark, or its URL above the base). */
function onSentinel(): boolean {
  if (!sentinel) return false;
  if (currentIndex() !== null && baseIndex !== null)
    return place() === "sentinel";
  if (stateOf()?.[SENTINEL] === sentinel.token) return true;
  return (
    window.location.href === sentinel.href && stateOf()?.[BASE] !== baseToken
  );
}

/**
 * Takes the history guard's extra entry back, if the page stands on it;
 * resolves once it is gone. Call before changing the URL in place (a new
 * item's first save) or navigating after a confirmed leave.
 */
export function releaseHistoryGuard(): Promise<void> {
  if (releasing) return releasing;
  if (typeof window === "undefined" || !onSentinel()) {
    sentinel = null;
    return Promise.resolve();
  }
  sentinel = null;
  releasing = new Promise<void>((resolve) => {
    ownPops.push(() => {
      releasing = null;
      resolve();
    });
    window.history.back();
  });
  return releasing;
}

/** Forgets the guard's history state (its page is gone). */
function resetHistoryGuard() {
  sentinel = null;
  const waiting = ownPops;
  ownPops = [];
  releasing = null;
  for (const done of waiting) done();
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
  /** Browser Back is being asked about. */
  const asking = useRef(false);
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
      // A leave already confirmed in the app is not asked again.
      if (dirtyRef.current && !leaving.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
    /** The answer given while a correction was still under way. */
    let answered: boolean | null = null;
    /** Unmounted, a cancelled question changes no history. */
    let alive = true;
    function finish(leave: boolean) {
      if (!alive) return;
      asking.current = false;
      questionOpen = false;
      answered = null;
      if (!leave) {
        armSentinel();
        return;
      }
      leaving.current = true;
      // To the router: one entry back, past the page.
      window.history.back();
    }
    /** Steps taken back toward the base for one question (a stop gap). */
    let steps = 0;
    /** While asking: walks an absorbed Back or Forward back to the base. */
    function correct() {
      const where = place();
      if (where === "base") {
        if (answered !== null) finish(answered);
        return;
      }
      if (++steps > 20) return;
      const index = currentIndex();
      const step =
        index !== null && baseIndex !== null
          ? baseIndex - index
          : where === "before"
            ? 1
            : -1;
      // After this popstate: a traversal started inside its dispatch is
      // dropped by Chromium.
      setTimeout(() => window.history.go(step), 0);
    }
    function onPopState(event: PopStateEvent) {
      const own = ownPops.shift();
      if (own) {
        event.stopImmediatePropagation();
        own();
        return;
      }
      if (asking.current) {
        event.stopImmediatePropagation();
        correct();
        return;
      }
      if (!sentinel || !onBase()) {
        // Left otherwise (a jump through the history list): it is history.
        if (sentinel && !onSentinel()) sentinel = null;
        return;
      }
      // Back from the sentinel: the same URL, nothing has changed.
      event.stopImmediatePropagation();
      sentinel = null;
      if (!dirtyRef.current) return;
      asking.current = true;
      questionOpen = true;
      steps = 0;
      void askRef.current?.().then((leave) => {
        if (onBase()) finish(leave);
        else answered = leave;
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
    // Capturing: before the router's own listener, which it may stop.
    if (history)
      window.addEventListener("popstate", onPopState, { capture: true });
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
      alive = false;
      if (asking.current) questionOpen = false;
      asking.current = false;
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState, { capture: true });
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
  useEffect(
    () => () => {
      // Gone (another page): its sentinel, if any, is history now, and
      // nothing may wait on it.
      if (history) resetHistoryGuard();
    },
    [history],
  );
  return dialog;
}
