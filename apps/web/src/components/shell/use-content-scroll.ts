"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** How long a restore waits for the page to be tall enough, in frames. */
const RESTORE_FRAMES = 120;

const url = () => window.location.pathname + window.location.search;

type Navigation = EventTarget & { currentEntry?: { key?: string } | null };

/** The Navigation API, where the browser has it. */
const navigation = () => (window as { navigation?: Navigation }).navigation;

/**
 * The history entry shown: the Navigation API's key (one per entry, the
 * same when it is gone back to), where the browser has it.
 */
function entryKey(): string | null {
  return navigation()?.currentEntry?.key ?? null;
}

/**
 * Scrolls `element` to `top` once the content is tall enough to reach it
 * (a page from the network arrives a little later than the URL changes),
 * trying for about two seconds.
 */
function restore(element: HTMLElement, top: number) {
  let frames = 0;
  const step = () => {
    const reachable = element.scrollHeight - element.clientHeight >= top;
    element.scrollTop = top;
    if (reachable || ++frames > RESTORE_FRAMES) return;
    requestAnimationFrame(step);
  };
  step();
}

/**
 * The scroll position of the shell's content container per history
 * entry. Only that container scrolls (spec "Shell"), so the browser's own
 * scroll restoration, which works on the window, does nothing for it, and
 * the container would keep its position from page to page. Here:
 *
 * - a new navigation starts at the top, unless its URL has an anchor
 *   (`#sync`): the router scrolls to that, and it wins. One that changes
 *   only the query (a tab, a filter) is a new entry too;
 * - Back and Forward bring the container back to where it was when that
 *   entry was left, once the page is tall enough again;
 * - the first page keeps whatever the browser did.
 *
 * Entries are told apart by the Navigation API's entry key. Without it
 * (older browsers) positions are kept per URL and a Back or Forward is
 * recognised by its popstate, which the router may only fire after it has
 * rendered: there a new page always starts at the top, and restoring is
 * best effort. Positions live in memory, for this tab while the app runs.
 */
export function useContentScroll(
  container: RefObject<HTMLElement | null>,
): void {
  const pathname = usePathname();
  const address = `${pathname}?${useSearchParams().toString()}`;
  const positions = useRef(new Map<string, number>());
  // The entry shown in the container now; null before the first page.
  const shown = useRef<string | null>(null);
  // Without the Navigation API: the URL a Back or Forward went to.
  const traversedTo = useRef<string | null>(null);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const onScroll = () => {
      if (shown.current !== null)
        positions.current.set(shown.current, element.scrollTop);
    };
    const onPopState = () => {
      onScroll();
      traversedTo.current = url();
    };
    const entries = navigation();
    element.addEventListener("scroll", onScroll, { passive: true });
    // Also when a navigation starts (navigate, popstate), while the
    // container still shows the entry it leaves: a scroll of the last
    // frame has no event yet.
    entries?.addEventListener("navigate", onScroll);
    window.addEventListener("popstate", onPopState, true);
    return () => {
      element.removeEventListener("scroll", onScroll);
      entries?.removeEventListener("navigate", onScroll);
      window.removeEventListener("popstate", onPopState, true);
    };
    // Again per page: the container exists only on pages in the shell.
  }, [container, pathname]);

  // A layout effect: before the browser paints the new page, and before
  // any scroll event of the change, so the old entry's position stays its.
  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const key = entryKey();
    const entry = key ?? url();
    if (shown.current === entry) return;
    const first = shown.current === null;
    shown.current = entry;
    const traversal =
      key !== null ? positions.current.has(key) : traversedTo.current === entry;
    traversedTo.current = null;
    if (first) return;
    if (traversal) restore(element, positions.current.get(entry) ?? 0);
    else if (!window.location.hash) element.scrollTop = 0;
  }, [container, address]);
}
