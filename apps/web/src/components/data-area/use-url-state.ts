"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";

/**
 * A page's query parameters as state (spec "List page": filters, sort
 * and page live in the URL, so a view can be linked, reloaded and reached
 * with Back). `get` reads one; `set` changes several at once (null
 * removes one), keeps the others and navigates without scrolling: `push`
 * (default) adds a history entry, `replace` does not.
 */
export function useUrlState(): {
  get(name: string): string | null;
  set(changes: Record<string, string | null>, mode?: "push" | "replace"): void;
} {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const get = useCallback((name: string) => params.get(name), [params]);
  const set = useCallback(
    (
      changes: Record<string, string | null>,
      mode: "push" | "replace" = "push",
    ) => {
      const next = new URLSearchParams(params);
      for (const [name, value] of Object.entries(changes)) {
        if (value === null) next.delete(name);
        else next.set(name, value);
      }
      const query = next.toString();
      const href = query ? `${pathname}?${query}` : pathname;
      if (mode === "replace") router.replace(href, { scroll: false });
      else router.push(href, { scroll: false });
    },
    [params, pathname, router],
  );
  return useMemo(() => ({ get, set }), [get, set]);
}
