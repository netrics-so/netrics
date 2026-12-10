"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Old anchors that became pages of their own (spec "Rulings after
 * planning": a fragment never reaches the server): on mount, and when
 * the hash changes while the page is open, a hash listed in `map`
 * (`{ "#sync": "/workspaces/<id>/sync" }`) replaces the page with its
 * URL, so Back does not return to the old anchor. Renders nothing.
 */
export function HashRedirect({ map }: { map: Record<string, string> }) {
  const router = useRouter();
  useEffect(() => {
    const follow = () => {
      const target = Object.hasOwn(map, window.location.hash)
        ? map[window.location.hash]
        : undefined;
      if (target !== undefined) router.replace(target);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [map, router]);
  return null;
}
