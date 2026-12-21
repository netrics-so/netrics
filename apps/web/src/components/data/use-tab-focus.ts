"use client";
import { useEffect, useRef, type RefObject } from "react";
import type { DataSection } from "./editor-param";
import { dataPageOf } from "./use-list-return";

/** Whether the focus was last in the page's tabs (kept across a remount). */
let focusOnTabs = false;

/**
 * Back or Forward to another tab: a focus on the tabs (or nowhere)
 * follows to the tab now current.
 */
export function useTabFocus(
  section: DataSection,
  anchor: RefObject<HTMLSpanElement | null>,
) {
  // Only a change of list moves the focus (never the first render: the
  // user may already be tabbing through the page).
  const shownSection = useRef(section);
  useEffect(() => {
    const track = (event: FocusEvent) => {
      focusOnTabs = !!(event.target as Element | null)?.closest?.(
        "[data-data-tabs]",
      );
    };
    document.addEventListener("focusin", track);
    return () => document.removeEventListener("focusin", track);
  }, []);
  useEffect(() => {
    if (shownSection.current === section) return;
    shownSection.current = section;
    // After the router's own work on the history change: now, and once
    // more after it settled.
    const follow = () => {
      const tabs = anchor.current
        ? dataPageOf(anchor.current).querySelector("[data-data-tabs]")
        : null;
      const active = document.activeElement;
      const lost = !active || active === document.body;
      if (!tabs || !focusOnTabs || !(lost || tabs.contains(active))) return;
      tabs
        .querySelector<HTMLElement>('a[aria-current="page"]')
        ?.focus({ preventScroll: true });
    };
    const frame = requestAnimationFrame(follow);
    const later = setTimeout(follow, 150);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(later);
    };
  }, [section]);
}
