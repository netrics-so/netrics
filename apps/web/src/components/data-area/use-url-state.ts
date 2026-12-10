"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useMemo,
  useTransition,
  type ReactNode,
  type TransitionStartFunction,
} from "react";

/*
 * A page's query parameters as state (spec "List page": filters, sort
 * and page live in the URL, so a view can be linked, reloaded and reached
 * with Back).
 *
 * Navigations run in a transition: the page keeps showing what it shows
 * (no loading.tsx skeleton) until the next one is ready, and `pending`
 * says so meanwhile. Every useUrlState under one UrlStateProvider shares
 * that transition, so a page shows one pending state for its tiles,
 * toolbar and pagination alike; without a provider each hook has its own.
 */

type Transition = readonly [boolean, TransitionStartFunction];

const SharedTransition = createContext<Transition | null>(null);

/** One pending state for every useUrlState inside it. */
export function UrlStateProvider({ children }: { children: ReactNode }) {
  const transition = useTransition();
  return createElement(SharedTransition, { value: transition }, children);
}

export type UrlState = {
  /** A parameter's value, null when missing. */
  get(name: string): string | null;
  /**
   * Changes several parameters at once (null removes one), keeps the
   * others and navigates without scrolling: `push` (default) adds a
   * history entry, `replace` does not.
   */
  set(changes: Record<string, string | null>, mode?: "push" | "replace"): void;
  /** The URL `set(changes)` would go to, for a link's href. */
  href(changes: Record<string, string | null>): string;
  /**
   * Changes parameters in place, without a navigation: no server
   * request, no history entry, no loading state. For state the page
   * already holds on the client (a filter of a whole list, a result
   * already told). `history.replaceState(null, …)`, the way Next
   * documents: the router takes the URL over, so useSearchParams, a
   * refresh and Back all see it. Applies to the URL as it is now, so a
   * delayed write never undoes another one. The URL's fragment is kept.
   *
   * `push` adds a history entry instead (`history.pushState(null, …)`,
   * just as integrated): for a view Back and Forward should reach, such
   * as a tab of a page whose tabs need no server. Filters, search, sort
   * and page stay `replace` (the default), so typing leaves no trail.
   */
  shallow(
    changes: Record<string, string | null>,
    mode?: "replace" | "push",
  ): void;
  /** A navigation of this page's URL state is under way. */
  pending: boolean;
};

export function useUrlState(): UrlState {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const own = useTransition();
  const [pending, startTransition] = useContext(SharedTransition) ?? own;
  const get = useCallback((name: string) => params.get(name), [params]);
  const href = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params);
      for (const [name, value] of Object.entries(changes)) {
        if (value === null) next.delete(name);
        else next.set(name, value);
      }
      const query = next.toString();
      return query ? `${pathname}?${query}` : pathname;
    },
    [params, pathname],
  );
  const set = useCallback(
    (
      changes: Record<string, string | null>,
      mode: "push" | "replace" = "push",
    ) => {
      const target = href(changes);
      startTransition(() => {
        if (mode === "replace") router.replace(target, { scroll: false });
        else router.push(target, { scroll: false });
      });
    },
    [href, router, startTransition],
  );
  const shallow = useCallback(
    (
      changes: Record<string, string | null>,
      mode: "replace" | "push" = "replace",
    ) => {
      const next = new URLSearchParams(window.location.search);
      for (const [name, value] of Object.entries(changes)) {
        if (value === null) next.delete(name);
        else next.set(name, value);
      }
      const query = next.toString();
      const path = window.location.pathname;
      const shallow = useCallback(
        (
          changes: Record<string, string | null>,
          mode: "replace" | "push" = "replace",
        ) => {
          const next = new URLSearchParams(window.location.search);
          for (const [name, value] of Object.entries(changes)) {
            if (value === null) next.delete(name);
            else next.set(name, value);
          }
          const query = next.toString();
          const path = window.location.pathname;
          // The fragment stays: an old anchor may still be on its way.
          const hash = window.location.hash;
          const url = `${query ? `${path}?${query}` : path}${hash}`;
          // The same URL again (the current tab clicked) adds no dead entry.
          if (mode === "push" && url === path + window.location.search + hash)
            return;
          if (mode === "push") window.history.pushState(null, "", url);
          else window.history.replaceState(null, "", url);
        },
        [],
      );
      if (mode === "push") window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    },
    [],
  );
  return useMemo(
    () => ({ get, set, href, shallow, pending }),
    [get, set, href, shallow, pending],
  );
}
