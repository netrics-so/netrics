"use client";

import Link from "next/link";
import type { MouseEvent } from "react";

import { useUrlState } from "./use-url-state";

/**
 * A Pagination link of a server-paged table (`link(page, props)`): a real
 * link (Cmd/Ctrl and middle clicks open it elsewhere), whose plain click
 * changes only `?page=` (the URL's other parameters stay, `?tab=sync`
 * among them) in the page's useUrlState transition, so the current page
 * stays, with its pending state, while the next loads. A history entry
 * per page, so Back returns to the previous page. `href` without a page
 * parameter is the first page.
 */
export function PageLink({
  href,
  ...props
}: { href: string } & Record<string, unknown>) {
  const url = useUrlState();
  const page = new URL(href, "http://local").searchParams.get("page");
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
        url.set({ page });
      }}
    />
  );
}
