"use client";

import Link from "next/link";
import type { MouseEvent } from "react";

import { useUrlState } from "./use-url-state";

/**
 * A Pagination link (`link(page, props)`), the one every table uses: a
 * real link (Cmd/Ctrl and middle clicks open it elsewhere) whose plain
 * click changes the page in place. A page replaces the history entry,
 * as a filter does (the rule in packages/ui README, "Page patterns"), so
 * Back leaves the list in one press, however many pages were turned.
 *
 * - A list whole on the client passes `onFollow`, which shows the page
 *   and writes it (useListQuery's `change`, which replaces): no
 *   navigation.
 * - A server-paged table passes none: the click changes only `?page=`
 *   (the URL's other parameters stay, `?tab=sync` among them) by the
 *   router's replace in the page's useUrlState transition, so the
 *   current page stays, with its pending state, while the next loads.
 *   The leave guard's wrapper keeps its marks through that replace.
 *
 * `href` without a page parameter is the first page.
 */
export function PageLink({
  href,
  onFollow,
  ...props
}: { href: string; onFollow?: () => void } & Record<string, unknown>) {
  const url = useUrlState();
  return (
    <Link
      href={href}
      prefetch={false}
      scroll={false}
      {...props}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        if (onFollow) onFollow();
        else
          url.set(
            { page: new URL(href, "http://local").searchParams.get("page") },
            "replace",
          );
      }}
    />
  );
}
