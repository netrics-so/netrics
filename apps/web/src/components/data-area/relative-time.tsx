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
 * The words depend on the clock and the absolute time on the viewer's
 * zone, and neither is the server's: before hydration (the server render
 * and the browser's first render) the <time> holds only its machine
 * value, so the two renders match; the text follows at once in the
 * browser and moves on every minute. Tests that pin the page's clock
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
}: {
  /** An ISO time, or null when there is none. */
  value: string | null;
  locale: string;
  /** Shown without a time. */
  empty?: string;
}) {
  const clock = useSyncExternalStore(subscribe, now, beforeHydration);
  const zone = useViewerTimeZone();
  if (value === null || Number.isNaN(Date.parse(value))) return <>{empty}</>;
  if (clock === null) return <time dateTime={value} />;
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
