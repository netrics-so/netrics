"use client";

import { createContext, useContext, type ReactNode } from "react";

/*
 * The time the server rendered the page at (#1140). A relative time
 * ("2 hours ago") depends on the clock, and the browser's clock is not
 * known on the server; but the words for "now = when the server rendered
 * this" are. The server renders them, and the browser's first render
 * (hydration) uses the same instant, so both say the same words and
 * nothing moves when the page hydrates. Once hydrated, the browser's
 * clock takes over. Usually it says the same words; a time that crossed
 * a rounding step in the seconds between ("9 minutes ago" to "10")
 * moves on to its next words, as it would a minute later (RelativeTime).
 *
 * The root layout provides it: every page reads cookies there, so every
 * page is rendered per request (never prerendered or cached with a stale
 * time). A client-side navigation renders in the browser and never reads
 * it.
 */

const RequestTime = createContext<number | null>(null);

/** Sets the request time (ms since the epoch) for the page below it. */
export function RequestTimeProvider({
  now,
  children,
}: {
  now: number;
  children: ReactNode;
}) {
  return <RequestTime value={now}>{children}</RequestTime>;
}

/** The time the server rendered the page at; null without a provider. */
export function useRequestTime(): number | null {
  return useContext(RequestTime);
}
