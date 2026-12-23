"use client";

import { afterFocusReturn } from "@netrics/ui/lib/final-focus";
import { useRouter } from "next/navigation";
import { useCallback } from "react";

/*
 * The one way to read a route's server components again
 * (`router.refresh()`) from the app's pages (#1378).
 *
 * A refresh writes the new router tree only into the current history
 * entry. While a flyout that is URL state of its page is open
 * (useFlyoutParam: `?member=`, `?onscreens=`, …), that entry is the
 * flyout's own, pushed above the list's; the entry below keeps the tree
 * from before. Closing the flyout goes Back onto it, and from then on the
 * router's state no longer follows the URL: opening a flyout by URL state
 * does nothing until a reload.
 *
 * So a refresh asked for while such a layer is open is owed, not run: it
 * runs once, after every URL-state layer has closed and the layers have
 * given the focus back (afterFocusReturn), on the entry the person is
 * then on. Several owed refreshes are one. A periodic refresh (a timer)
 * is skipped while a layer is open: the next tick after it closes reads
 * the page anyway. With no URL-state layer open a refresh runs at once,
 * inside the caller's transition if it has one.
 *
 * A flyout that needs fresh data while it stays open reads that data
 * itself (the goal's conflict reads the goal, "Show on screens" reads the
 * screens); the route's refresh is for the page behind it.
 *
 * Raw `router.refresh()` is not used anywhere else under
 * `apps/web/src` but in the files the guard test allows
 * (use-route-refresh.test.tsx).
 */

/** The URL-state layers open now, one token each (useFlyoutParam). */
const open = new Set<symbol>();
/** The refresh owed for when they have closed, if any. */
let owed: (() => void) | null = null;
/** Cancels the wait for the focus to come back, if one runs. */
let waiting: (() => void) | null = null;

function settle(): void {
  if (open.size > 0 || owed === null) return;
  waiting?.();
  waiting = afterFocusReturn(() => {
    waiting = null;
    // A layer opened again meanwhile: still owed, for its close.
    if (open.size > 0) return;
    const run = owed;
    owed = null;
    run?.();
  });
}

/**
 * Marks a URL-state layer as open until the returned function is called
 * (useFlyoutParam, while its parameter is set). Refreshes asked for
 * meanwhile wait for every such layer to close.
 */
export function holdRouteRefresh(): () => void {
  const token = Symbol("url-state layer");
  open.add(token);
  return () => {
    if (!open.delete(token)) return;
    settle();
  };
}

/** Whether a URL-state layer is open now. */
export function routeRefreshHeld(): boolean {
  return open.size > 0;
}

export type RouteRefresh = (options?: {
  /**
   * A timer's refresh: skipped, not owed, while a URL-state layer is
   * open.
   */
  periodic?: boolean;
}) => void;

/**
 * Reads the route again: at once, or once after the URL-state layers
 * open now have closed (see above). Stable across renders.
 */
export function useRouteRefresh(): RouteRefresh {
  const router = useRouter();
  return useCallback(
    (options = {}) => {
      if (open.size === 0) {
        router.refresh();
        return;
      }
      if (options.periodic) return;
      owed = () => router.refresh();
    },
    [router],
  );
}
