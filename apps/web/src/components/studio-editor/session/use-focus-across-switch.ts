"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * The focus across the switch into review mode and back (Review Focus 1):
 * the tree left unmounts and the focus would fall to
 * the body. It goes to the same field in the new tree when there is one
 * (by its id: a slide's duration, a slide's row), else to the new tree's
 * heading (the page's h1, which `heading` holds for the tree shown).
 */
export function useFocusAcrossSwitch(
  review: boolean | null,
  heading: { current: HTMLHeadingElement | null },
) {
  // The element that last had the focus; forgotten when the focus leaves
  // it for nothing while it is still in the page (a press on a blank
  // spot), so a switch long after does not give it back.
  const last = useRef<Element | null>(null);
  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | null = null;
    const onFocusIn = (event: FocusEvent) => {
      last.current = event.target instanceof Element ? event.target : null;
    };
    const onFocusOut = (event: FocusEvent) => {
      if (event.relatedTarget !== null) return;
      const left = event.target;
      // A control that turned disabled (a Save button busy with its
      // request) loses the focus by itself, not by a press elsewhere: it
      // is remembered, so a switch that comes when that save lets the
      // hold go gives the focus to the new tree.
      if (
        left instanceof HTMLElement &&
        (left.matches(":disabled") || left.getAttribute("aria-busy") === "true")
      )
        return;
      // A removal (the switch) takes the element out of the page: then it
      // is not connected any more once the event is over.
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => {
        if (
          left instanceof Element &&
          left.isConnected &&
          last.current === left &&
          (document.activeElement === document.body ||
            document.activeElement === null)
        )
          last.current = null;
      }, 0);
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      if (pending) clearTimeout(pending);
    };
  }, []);
  const shown = useRef(review);
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = review;
    // From "both trees" (hydrating) too: the re-render after hydration
    // and a resize can land in one commit (a slow machine).
    if (review === null || before === review) return;
    const left = last.current;
    // Only when the switch took the focus away with the tree it left (on
    // a page load nothing had it: nothing to give back).
    if (!left || left.isConnected) return;
    // A focus that survived the switch (in a layer above both trees) stays.
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    const same = left.id ? document.getElementById(left.id) : null;
    if (same instanceof HTMLElement) {
      same.focus();
      if (document.activeElement === same) return;
    }
    heading.current?.focus();
  }, [review, heading]);
}
