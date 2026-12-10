"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

import { useNotify } from "@/lib/notify/notify-provider";

/*
 * The result of something that ended on another page, carried there in
 * its query (`?oauth=reauthorized`, `?disconnected=revoked`,
 * `?keyRemoved=…`), told once as a notice (useNotify) instead of a
 * banner that stays. The server page decides the words; this shows each
 * notice whose parameter is present (with its value, when given) once,
 * then takes those parameters out of the URL with one router.replace, so
 * a reload or Back does not tell it again. Every other parameter stays.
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
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // Told already, by parameter and value: once per page visit, also when
  // an effect runs twice.
  const told = useRef(new Set<string>());

  useEffect(() => {
    const next = new URLSearchParams(params);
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
        next.delete(name);
    }
    // Only after telling something: the URL is cleaned once, by the run
    // that told it.
    if (!toldNow) return;
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }, [notices, notify, params, pathname, router]);

  return null;
}
