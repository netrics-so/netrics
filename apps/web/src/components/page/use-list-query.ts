"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { useUrlState } from "./use-url-state";

/*
 * A list's own URL state (spec "List page"): its filters, search, sort
 * and page, read from the URL and kept as state so typing stays
 * immediate, written back without a navigation (useUrlState().shallow,
 * which keeps the leave guard's marks). One rule for every list
 * (packages/ui README, "Page patterns"): a filter, the search and the
 * sort replace the entry; a page pushes one, so Back returns to the
 * previous page. Typing waits SEARCH_WRITE_MS before it is written; a
 * search still waiting is written at once when the focus moves or a
 * click lands anywhere (to open a row: Back finds the list as it was)
 * and when the document goes away (a reload, another site). A change
 * the list did not write itself (Back, a link) is adopted.
 */

/** How long typing must pause before the search goes into the URL. */
export const SEARCH_WRITE_MS = 250;

export type ListQuery<Q> = {
  /** The query the list shows (ahead of the URL while typing). */
  query: Q;
  /** Shows and writes `next` now: replace (a filter, sort) or push (a page). */
  change(next: Q, mode?: "replace" | "push"): void;
  /** Shows `next` now and writes it once typing pauses. */
  type(next: Q): void;
  /** Writes a search still waiting, now. */
  flush(): void;
};

export function useListQuery<Q>(
  parse: (params: URLSearchParams) => Q,
  toParams: (query: Q) => Record<string, string | null>,
): ListQuery<Q> {
  const params = useSearchParams();
  const { shallow } = useUrlState();
  const parsed = parse(params);
  const urlKey = JSON.stringify(parsed);
  const [query, setQuery] = useState<Q>(parsed);
  // What the URL holds as far as this list knows: its own writes are not
  // news; anything else (Back, a link, a refresh) is adopted.
  const known = useRef(urlKey);
  useEffect(() => {
    if (urlKey === known.current) return;
    known.current = urlKey;
    setQuery(JSON.parse(urlKey) as Q);
  }, [urlKey]);

  const toParamsRef = useRef(toParams);
  toParamsRef.current = toParams;
  const waiting = useRef<ReturnType<typeof setTimeout> | null>(null);
  const write = useCallback(
    (next: Q, mode: "replace" | "push" = "replace") => {
      if (waiting.current !== null) clearTimeout(waiting.current);
      waiting.current = null;
      known.current = JSON.stringify(next);
      shallow(toParamsRef.current(next), mode);
    },
    [shallow],
  );
  const latest = useRef(query);
  latest.current = query;
  const flush = useCallback(() => {
    if (waiting.current !== null) write(latest.current);
  }, [write]);
  useEffect(() => {
    // Capture: before a row link's own click handler navigates.
    document.addEventListener("focusout", flush, true);
    document.addEventListener("click", flush, true);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("focusout", flush, true);
      document.removeEventListener("click", flush, true);
      window.removeEventListener("pagehide", flush);
    };
  }, [flush]);
  // Gone (another page took over in the app): a write still waiting is
  // dropped, the URL is no longer the list's own.
  useEffect(
    () => () => {
      if (waiting.current !== null) clearTimeout(waiting.current);
    },
    [],
  );

  const change = useCallback(
    (next: Q, mode: "replace" | "push" = "replace") => {
      setQuery(next);
      latest.current = next;
      write(next, mode);
    },
    [write],
  );
  const type = useCallback(
    (next: Q) => {
      setQuery(next);
      latest.current = next;
      if (waiting.current !== null) clearTimeout(waiting.current);
      waiting.current = setTimeout(() => write(next), SEARCH_WRITE_MS);
    },
    [write],
  );
  return { query, change, type, flush };
}
