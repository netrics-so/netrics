"use client";

import { Tooltip } from "@netrics/ui/components/tooltip";
import { useSyncExternalStore } from "react";

import { relativeTimeIn } from "@/lib/relative-time";
import { useRequestTime } from "@/lib/request-time";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

/*
 * "2 hours ago" with the absolute time in a tooltip and as the title
 * (spec "List page": relative times carry the absolute time), for the
 * Data pages' tables.
 *
 * The words depend on the clock. The server renders them for the time
 * it rendered the page at (lib/request-time), and the browser's first
 * render (hydration) uses that same instant: the two renders say the
 * same words, so a table's rows and columns do not move when the page
 * hydrates (#1140). The words need no time zone (they count elapsed
 * minutes, hours and 24-hour days) and the page's language is known on
 * the server. Until hydrated, the title is the absolute time in the zone
 * the page starts with (ViewerTimeZoneProvider; UTC when none is set),
 * naming it. Once hydrated, the browser's clock takes over, with the
 * absolute time in the browser's zone as tooltip and title, and moves
 * on every minute. Seconds have passed since the server rendered: a
 * time that crossed a rounding step in between says its next words
 * ("9 minutes ago" becomes "10 minutes ago"), as it would a minute
 * later. In columns that moves nothing (the column holds the longest
 * words, RELATIVE_TIME_LEAST_WIDTH); in a stacked row's lines it may
 * rewrap a line. Tests that pin the page's clock (Playwright's) get
 * fixed words after hydration.
 *
 * The server's words come from Node's ICU, the browser's from its own
 * (Intl.RelativeTimeFormat). Should the two word a time differently
 * (another ICU version), hydration finds a text mismatch and React
 * renders that Suspense boundary on the client: no wrong text, only
 * the work of a client render.
 *
 * `data-clock` says whose clock the words follow: "server" (the request
 * time, or no words yet) until hydrated, then "browser"; journeys wait
 * for the browser's (e2e/support/client-rendered.ts). The server's render
 * names its instant (`data-now`, ms), so a journey can pin the browser's
 * clock to it and compare the two renders exactly.
 *
 * Without a request time (a static render in a unit test) the server
 * and the first render show the absolute time instead, named.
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

/**
 * The same clock for what ages with the words (a screen that stops being
 * online): the request time through the server's render and hydration,
 * then the browser's, moving on every minute; null on the server without
 * a request time.
 */
export function useMinuteClock(): number | null {
  const requested = useRequestTime();
  return useSyncExternalStore(subscribe, now, () => requested);
}

/**
 * The least width (rem) of a column of relative times (its `minWidth`):
 * a time never wraps in a table (#1140), so the column needs its longest
 * words on one line whatever the clock says, and the cell's 2 rem of
 * padding. Measured in the table's 14 px type over every unit and count
 * the words can have (days up to 9,999): "46 minutes ago" 99.5 px,
 * "vor 20 Stunden" 97.7 px, four-digit days "vor 6.666 Tagen" 103.8 px;
 * 103.8 + 32 = 135.8 px. 8.75 rem (140 px) leaves 4 px for other
 * engines' rendering. e2e/table-hydration-journey checks the longest
 * words fit (support/first-paint.ts, expectLongestTimesFit).
 */
export const RELATIVE_TIME_LEAST_WIDTH = 8.75;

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
  const requested = useRequestTime();
  const clock = useSyncExternalStore(
    subscribe,
    now,
    // The server's render and hydration: the request time, if known.
    () => requested,
  );
  // Rendered by the browser's clock: not the server's snapshot. (On the
  // server, and through hydration, the snapshot above is `requested`.)
  const browser = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const zone = useViewerTimeZone();
  if (value === null || Number.isNaN(Date.parse(value))) return <>{empty}</>;
  const absolute = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: zone,
  }).format(Date.parse(value));
  if (!browser) {
    // Named: the zone is the page's initial one, not yet the viewer's.
    const title = `${absolute} ${zone}`;
    return (
      <time
        dateTime={value}
        title={title}
        data-clock="server"
        data-now={clock ?? undefined}
      >
        {clock === null ? title : relativeTimeIn(value, locale, clock)}
      </time>
    );
  }
  return (
    <Tooltip content={absolute}>
      <time dateTime={value} title={absolute} data-clock="browser">
        {relativeTimeIn(value, locale, clock ?? Date.now())}
      </time>
    </Tooltip>
  );
}

const subscribeNever = () => () => {};
