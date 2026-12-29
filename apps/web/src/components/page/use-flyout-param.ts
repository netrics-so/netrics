"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

import {
  backPageState,
  pageStateFrom,
  releaseHistoryGuard,
} from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";

import { holdRouteRefresh } from "./use-route-refresh";
import { useUrlState } from "./use-url-state";

/*
 * A flyout that is URL state of its page (spec "Flyout as URL state"):
 * `?goal=<id>`, `?new=blank`, `?pair=1`. It can be linked, survives a
 * reload and closes with Back. Opening is a shallow push (a history entry,
 * no navigation); closing goes Back when the page pushed the entry from a
 * state without the flyout (open(), or a ShallowLink to href(); the entry
 * remembers it, also across a reload), and otherwise (a direct load, a
 * link from elsewhere) writes the parameter away in place. A value the page cannot open (an id that no
 * longer exists, `?new=nope`) reads null, is written away in place and
 * told once. The flyout itself is a GuardedFlyout: Back from it with
 * unsaved work asks first (lib/leave-guard). While the parameter is set,
 * a refresh of the route waits until it is gone (useRouteRefresh).
 */

export type FlyoutParam = {
  /** The parameter while the flyout is open; null when closed or invalid. */
  value: string | null;
  /** Opens it: a shallow push of the parameter (and `extra`). */
  open(value: string, extra?: Record<string, string | null>): void;
  /**
   * Closes it: Back when open() made the entry, else a shallow replace
   * that drops the parameter and `also`.
   */
  close(): void;
  /** The URL that opens it, for a ShallowLink (the page's others kept). */
  href(value: string, extra?: Record<string, string | null>): string;
};

/** The parameter first, then `extra`; `extra` never overrides it. */
function withValue(
  name: string,
  value: string,
  extra: Record<string, string | null>,
): Record<string, string | null> {
  return { [name]: value, ...extra, [name]: value };
}

export function useFlyoutParam(
  name: string,
  options: {
    /** Parameters dropped together with it (pair: dashboard, code). */
    also?: readonly string[];
    /** False: the value is dropped by replace and `invalidNotice` told once. */
    valid?: (value: string) => boolean;
    invalidNotice?: string;
  } = {},
): FlyoutParam {
  const url = useUrlState();
  const notify = useNotify();
  const { valid, invalidNotice } = options;
  const alsoKey = (options.also ?? []).join("\u0000");
  const raw = url.get(name);
  const invalid = raw !== null && valid !== undefined && !valid(raw);
  const value = raw === null || invalid ? null : raw;

  // While it is open, the route's refreshes wait for it to close
  // (use-route-refresh.ts, #1378).
  const isOpen = value !== null;
  useEffect(() => (isOpen ? holdRouteRefresh() : undefined), [isOpen]);

  const closing = useMemo<Record<string, null>>(() => {
    const changes: Record<string, null> = { [name]: null };
    for (const other of alsoKey ? alsoKey.split("\u0000") : [])
      changes[other] = null;
    return changes;
  }, [name, alsoKey]);

  // An invalid value: written away in place, told once per value (a
  // second render or Strict Mode's second effect tells nothing more).
  const told = useRef<string | null>(null);
  const { shallow } = url;
  useEffect(() => {
    if (!invalid || raw === null) return;
    if (told.current !== raw) {
      told.current = raw;
      if (invalidNotice) notify({ kind: "error", title: invalidNotice });
    }
    shallow(closing, "replace");
  }, [invalid, raw, invalidNotice, notify, shallow, closing]);

  const open = useCallback(
    (next: string, extra: Record<string, string | null> = {}) =>
      shallow(withValue(name, next, extra), "push"),
    [shallow, name],
  );
  const close = useCallback(() => {
    // Back when the page pushed this state from one without the flyout
    // (open(), or a ShallowLink to href()), also after a reload or a
    // write in place: the entry carries where it came from.
    const from = pageStateFrom();
    if (from !== null && !new URL(from).searchParams.has(name)) {
      backPageState();
      return;
    }
    // Opened by a direct link: written away in place. Unsaved work held
    // an entry of the leave guard's own above the one it opened on (the
    // same URL); off it first, so the entry the page opened on is the one
    // written away, and Back never opens the flyout again (a new goal
    // created, then Back). Without such an entry it goes on at once.
    void releaseHistoryGuard().then(() => shallow(closing, "replace"));
  }, [shallow, closing, name]);
  const { href: hrefOf } = url;
  const href = useCallback(
    (next: string, extra: Record<string, string | null> = {}) =>
      hrefOf(withValue(name, next, extra)),
    [hrefOf, name],
  );
  return useMemo(
    () => ({ value, open, close, href }),
    [value, open, close, href],
  );
}

/**
 * A flyout's close for a list page, once per opening (Back is
 * asynchronous: the flyout's own close and this one must not step back
 * twice), and by itself when the thing it shows has left the list read
 * again (`shown` null while the parameter is set: removed here, or found
 * gone by a request). Give it to the flyout's onOpenChange(false).
 */
export function useCloseWhenGone(
  flyout: FlyoutParam,
  shown: unknown,
): () => void {
  const { value, close } = flyout;
  const closedFor = useRef<string | null>(null);
  if (value === null) closedFor.current = null;
  const closeOnce = useCallback(() => {
    if (value === null || closedFor.current === value) return;
    closedFor.current = value;
    close();
  }, [value, close]);
  const gone = value !== null && (shown === null || shown === undefined);
  useEffect(() => {
    if (gone) closeOnce();
  }, [gone, closeOnce]);
  return closeOnce;
}
