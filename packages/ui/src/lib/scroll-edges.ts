"use client";

import { useLayoutEffect, useRef } from "react";

/*
 * A row that scrolls sideways with a fade on each edge that hides more
 * (the Tabs' list and ScrollRow share it). Only the row scrolls, never
 * the page (no scrollIntoView). Left-to-right only, like the admin
 * interface: no locale of the app is written right to left.
 */

/** Width of the edge fade, and how far clear of it a revealed item sits. */
export const FADE = 24;

/** Which edges of a scrolling list hide more content (whole pixels only). */
export function fadeEdges(list: {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}): { start: boolean; end: boolean } {
  return {
    start: list.scrollLeft > 1,
    end: list.scrollWidth - list.clientWidth - list.scrollLeft > 1,
  };
}

/** The scrollLeft that shows an item whole, clear of the fade by `pad`. */
export function revealScrollLeft(
  list: { scrollLeft: number; clientWidth: number },
  item: { offsetLeft: number; offsetWidth: number },
  pad: number,
): number {
  const right = item.offsetLeft + item.offsetWidth;
  if (item.offsetLeft - pad < list.scrollLeft)
    return Math.max(0, item.offsetLeft - pad);
  if (right + pad > list.scrollLeft + list.clientWidth)
    return right + pad - list.clientWidth;
  return list.scrollLeft;
}

/**
 * The row's scrolling and its edge fade: the classes the row takes
 * (with the row's own layout: flex, gap), driven by `useScrollEdges`.
 */
export const SCROLL_EDGES = [
  // Positioned: the items' offsetLeft is measured from the row, the
  // coordinates its scrollLeft uses. The scroll padding is the fade's
  // width: the browser keeps a focused item, and the Tabs' snapped
  // selected tab before hydration, clear of it.
  "relative overflow-x-auto [scrollbar-width:none] scroll-px-6",
  // A fade on each edge that hides more (set by useScrollEdges).
  "[--fade-end:0px] [--fade-start:0px] data-fade-end:[--fade-end:24px] data-fade-start:[--fade-start:24px]",
  "[mask-image:linear-gradient(to_right,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)]",
];

/** Whether an element's focus is drawn (keyboard), not a pointer's. */
function keyboardFocus(element: Element): boolean {
  try {
    return element.matches(":focus-visible");
  } catch {
    // A browser (or jsdom) without :focus-visible: reveal as before.
    return true;
  }
}

/** The row's child that holds `target` (the item a focus landed in). */
function itemOf(list: HTMLElement, target: EventTarget | null) {
  let at = target instanceof Node ? target : null;
  while (at && at.parentNode !== list) at = at.parentNode;
  return at instanceof HTMLElement ? at : null;
}

/**
 * Keeps the row's data-fade-start / data-fade-end in step with its scroll
 * position and size, and shows whole, clear of the fade: the item that
 * gets the keyboard focus (`:focus-visible`; a pointer press scrolls
 * nothing), and, with `selected` (the attribute that marks
 * a selected item: aria-selected for TabsList, aria-current for
 * LinkTabs), the selected one when the row mounts and when the selection
 * changes. On mount it runs before the browser paints, so a row drawn on
 * the client never shows another position first (the server's markup:
 * the Tabs' list snaps to its selected item until this marks it
 * data-scroll-ready, tabs.tsx).
 * Items added after mount are watched like the first ones.
 */
export function useScrollEdges<E extends HTMLElement>(
  selected: "aria-selected" | "aria-current" | null = null,
) {
  const ref = useRef<E>(null);
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    // Hydrated: a list that snapped to its selected item until now (the
    // Tabs' server markup) scrolls freely; it stays where it is.
    list.setAttribute("data-scroll-ready", "");
    const update = () => {
      const { start, end } = fadeEdges(list);
      list.toggleAttribute("data-fade-start", start);
      list.toggleAttribute("data-fade-end", end);
    };
    const show = (item: HTMLElement | null) => {
      if (item)
        list.scrollLeft = Math.min(
          revealScrollLeft(list, item, FADE),
          Math.max(0, list.scrollWidth - list.clientWidth),
        );
      update();
    };
    const reveal = () =>
      show(
        selected === null
          ? null
          : list.querySelector<HTMLElement>(
              selected === "aria-selected"
                ? '[aria-selected="true"]'
                : '[aria-current="page"]',
            ),
      );
    // Keyboard focus only: a pointer press focuses its item on mousedown
    // (Chromium, Firefox), and scrolling the row then would move the item
    // from under the pointer before the click lands.
    const focused = (event: FocusEvent) => {
      if (event.target instanceof Element && !keyboardFocus(event.target))
        return;
      show(itemOf(list, event.target));
    };
    reveal();
    list.addEventListener("scroll", update, { passive: true });
    list.addEventListener("focusin", focused);
    // Without ResizeObserver (old browsers, jsdom) the edges follow the
    // scroll, the focus and the selection only.
    const resize =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reveal);
    resize?.observe(list);
    for (const item of list.children) resize?.observe(item);
    const selection = selected === null ? null : new MutationObserver(reveal);
    selection?.observe(list, { subtree: true, attributeFilter: [selected!] });
    // Items added later (a tab that appears after loading): their size
    // is watched too, and the edges and the selection follow at once.
    const items = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (node instanceof Element) resize?.observe(node);
      reveal();
    });
    items.observe(list, { childList: true });
    return () => {
      list.removeEventListener("scroll", update);
      list.removeEventListener("focusin", focused);
      resize?.disconnect();
      selection?.disconnect();
      items.disconnect();
    };
  }, [selected]);
  return ref;
}
