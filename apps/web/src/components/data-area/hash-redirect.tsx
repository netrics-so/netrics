"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Old anchors that became pages of their own (spec "Rulings after
 * planning": a fragment never reaches the server): on mount, and when
 * the hash changes while the page is open, a hash listed in `map`
 * (`{ "#sync": "/workspaces/<id>/sync" }`) replaces the page with its
 * URL, so Back does not return to the old anchor. Renders nothing.
 *
 * With `keepQuery`, the URL's other parameters as they are at that
 * moment are added to the target's (the target's own win, and an old
 * `tab` is never carried over to another page's tab): a result
 * such as `?oauth=reauthorized` still reaches its notice. Put it after
 * the page's QueryNotice, whose effect runs first and takes a told
 * result out of the URL.
 */
export function HashRedirect({
  map,
  keepQuery = false,
}: {
  map: Record<string, string>;
  keepQuery?: boolean;
}) {
  const router = useRouter();
  useEffect(() => {
    const follow = () => {
      const target = Object.hasOwn(map, window.location.hash)
        ? map[window.location.hash]
        : undefined;
      if (target === undefined) return;
      router.replace(keepQuery ? withQuery(target) : target);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [map, router, keepQuery]);
  return null;
}

/** `target` with the current URL's parameters it does not set itself. */
function withQuery(target: string): string {
  const url = new URL(target, window.location.origin);
  for (const [name, value] of new URLSearchParams(window.location.search))
    if (!url.searchParams.has(name) && name !== "tab")
      url.searchParams.append(name, value);
  return `${url.pathname}${url.search}${url.hash}`;
}
