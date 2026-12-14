"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

import { backPageState } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";

import { useUrlState } from "./use-url-state";

/*
 * A flyout that is URL state of its page (spec "Flyout as URL state"):
 * `?goal=<id>`, `?new=blank`, `?pair=1`. It can be linked, survives a
 * reload and closes with Back. Opening is a shallow push (a history entry,
 * no navigation); closing goes Back when this hook made the entry, and
 * otherwise (a direct load, a reload, a link from elsewhere) writes the
 * parameter away in place. A value the page cannot open (an id that no
 * longer exists, `?new=nope`) reads null, is written away in place and
 * told once. The flyout itself is a GuardedFlyout: Back from it with
 * unsaved work asks first (lib/leave-guard).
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

  /** The URL of the entry open() pushed, while the page may be on it. */
  const pushed = useRef<string | null>(null);
  const open = useCallback(
    (next: string, extra: Record<string, string | null> = {}) => {
      shallow(withValue(name, next, extra), "push");
      pushed.current = window.location.href;
    },
    [shallow, name],
  );
  const close = useCallback(() => {
    if (pushed.current !== null && pushed.current === window.location.href) {
      pushed.current = null;
      backPageState();
      return;
    }
    pushed.current = null;
    shallow(closing, "replace");
  }, [shallow, closing]);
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
