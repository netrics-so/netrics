"use client";

import { Tooltip } from "@netrics/ui/components/tooltip";
import { useSyncExternalStore } from "react";

import { relativeTimeIn } from "@/lib/relative-time";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

/*
 * "2 hours ago" with the absolute time in a tooltip and as the title
 * (spec "List page": relative times carry the absolute time), for the
 * Data pages' tables.
 *
 * The words depend on the clock, and the clock is not the same on the
 * server and in the browser. So the server and the browser's first
 * render (hydration) show the absolute time instead, in the zone the
 * page starts with (ViewerTimeZoneProvider; UTC when none is set) and
 * naming it ("Dec 10, 2026, 10:00 AM UTC"): the two renders match and
 * the cell is never blank. Once hydrated, the relative words follow,
 * with the absolute time in the browser's zone as tooltip and title,
 * and move on every minute. Tests that pin the page's clock
 * (Playwright's) get fixed words.
 */

const MINUTE = 60_000;

/** The shared clock: one timer for every RelativeTime on the page. */
let current: number | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (timer === null)
    timer = setInterval(() => {
      current = Date.now();
      for (const notify of listeners) notify();
    }, MINUTE);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
      current = null;
    }
  };
}

const now = () => (current ??= Date.now());
const beforeHydration = () => null;

export function RelativeTime({
  value,
  locale,
  empty = "—",
  initial: firstForm = "datetime",
}: {
  /** An ISO time, or null when there is none. */
  value: string | null;
  locale: string;
  /** Shown without a time. */
  empty?: string;
  /**
   * What the server and hydration show: "datetime" (default) the whole
   * time with its zone, "date" the date only (the whole time in its
   * title), for a column kept to one line of a fixed width (#1140).
   */
  initial?: "datetime" | "date";
}) {
  const clock = useSyncExternalStore(subscribe, now, beforeHydration);
  const zone = useViewerTimeZone();
  if (value === null || Number.isNaN(Date.parse(value))) return <>{empty}</>;
  if (clock === null) {
    const initial = new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: zone,
    }).format(Date.parse(value));
    const text = `${initial} ${zone}`;
    return (
      <time dateTime={value} title={text}>
        {firstForm === "date"
          ? new Intl.DateTimeFormat(locale, {
              dateStyle: "medium",
              timeZone: zone,
            }).format(Date.parse(value))
          : text}
      </time>
    );
  }
  const absolute = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: zone,
  }).format(Date.parse(value));
  return (
    <Tooltip content={absolute}>
      <time dateTime={value} title={absolute}>
        {relativeTimeIn(value, locale, clock)}
      </time>
    </Tooltip>
  );
}
