"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { useRouteRefresh } from "@/components/page/use-route-refresh";

/** Where to go after the change; without it the page stays. */
export type SourcesChangedNext = { href: string; replace?: boolean };

/**
 * The one way a page tells the app that the workspace's sources changed:
 * a source created, deleted, renamed, set up, signed in again, synced,
 * or its settings saved. The bell and the Data badge (`failingSources`)
 * come from the workspace layout, and a client navigation between pages
 * under that layout renders only the page, so the layout's list would
 * stay as it was until a reload. `refreshRoute()` renders the layout
 * again with the page.
 *
 * Every mutation of a source calls it once it succeeded, with the page to
 * go to when it navigates (pushed, or replaced with `replace`); the
 * refresh then renders the new page with the layout. It returns what the
 * navigation returns, so a caller may wait on it as on `router.push`.
 * `sources-changed.test.ts` checks that every caller of a source
 * mutation uses it.
 */
export function useSourcesChanged(): (next?: SourcesChangedNext) => void {
  const router = useRouter();
  const refreshRoute = useRouteRefresh();
  return useCallback(
    (next?: SourcesChangedNext) => {
      const navigated = next
        ? next.replace
          ? router.replace(next.href)
          : router.push(next.href)
        : undefined;
      refreshRoute();
      return navigated;
    },
    [router, refreshRoute],
  );
}
