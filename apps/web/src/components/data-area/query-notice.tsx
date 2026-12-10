"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

import { useNotify } from "@/lib/notify/notify-provider";

import { useUrlState } from "./use-url-state";

/*
 * The result of something that ended on another page, carried there in
 * its query (`?oauth=reauthorized`, `?disconnected=revoked`), told once
 * as a notice (useNotify). The server page decides the words; this shows
 * each notice whose parameter is present (with its value, when given)
 * once, then takes those parameters out of the URL in place
 * (useUrlState().shallow: no navigation, so the page neither reloads nor
 * shows its loading state), so a reload or Back does not tell it again.
 * Every other parameter stays. A result that asks the user to do
 * something is a QueryBanner instead: it stays until dismissed.
 */

export type QueryNoticeEntry = {
  /** The query parameter that carries the result. */
  param: string;
  /** Only when the parameter has this value; any value without. */
  value?: string;
  kind: "success" | "error";
  title: string;
  detail?: string;
  /**
   * Parameters that only qualify this one (the provider of a disconnect),
   * removed together with it.
   */
  companions?: string[];
};

export function QueryNotice({ notices }: { notices: QueryNoticeEntry[] }) {
  const notify = useNotify();
  const params = useSearchParams();
  const { shallow } = useUrlState();
  // Told already, by parameter and value: once per page visit, also when
  // an effect runs twice.
  const told = useRef(new Set<string>());

  useEffect(() => {
    const changes: Record<string, null> = {};
    let toldNow = false;
    for (const notice of notices) {
      const value = params.get(notice.param);
      if (value === null) continue;
      if (notice.value !== undefined && value !== notice.value) continue;
      const key = `${notice.param}=${value}`;
      if (!told.current.has(key)) {
        told.current.add(key);
        toldNow = true;
        notify({
          kind: notice.kind,
          title: notice.title,
          ...(notice.detail ? { detail: notice.detail } : {}),
        });
      }
      for (const name of [notice.param, ...(notice.companions ?? [])])
        changes[name] = null;
    }
    // Only after telling something: the URL is cleaned once, by the run
    // that told it.
    if (toldNow) shallow(changes);
  }, [notices, notify, params, shallow]);

  return null;
}
