"use client";

/**
 * The leave guard's parts that know nothing of the history: the marker
 * for links that ask on their own, the scopes and layers the guards
 * report to, the question and which clicks leave the page.
 */

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useRef,
  type ReactNode,
} from "react";

import type { Question } from "@/components/confirm-dialog";

/**
 * Marks a link whose click the page handles itself, asking about unsaved
 * changes on its own (an editor's "Back to data", which closes it in
 * place): the guard skips it and does not ask a second time, so the
 * link's own handler must ask (with leaveQuestion) before it leaves.
 */
export const LEAVE_GUARD_SELF = "data-leave-guard-self";

/** Where the guards inside an UnsavedWorkScope say whether they are dirty. */
export const UnsavedWork = createContext<
  ((guard: object, dirty: boolean) => void) | null
>(null);

/**
 * How many layers (flyouts) lie between a guard and its page: a guard of
 * a deeper layer is asked about first at browser Back (see the Back
 * guards, back-guards.ts).
 */
export const GuardLayer = createContext(0);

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
