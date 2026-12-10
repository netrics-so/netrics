"use client";

import { useEffect } from "react";

/**
 * Moves the focus to the part of the page a link's `#anchor` names, so a
 * keyboard or screen reader user lands there too (the browser only
 * scrolls): the target's first heading, or the target itself, gets the
 * focus (made focusable by script only, `tabindex="-1"`) and is scrolled
 * into view. It acts when the page opens on such a URL, on Back or
 * Forward to one, and when an in-page link to one is followed (a hash
 * change through the router fires no `hashchange`). Only the given ids:
 * other anchors keep the browser's own behaviour.
 */
export function HashFocus({ ids }: { ids: readonly string[] }) {
  // By value: a re-render (a router refresh) must not move the focus.
  const key = ids.join(" ");
  useEffect(() => {
    const wanted = new Set(key.split(" "));
    function land() {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!wanted.has(id)) return;
      const target = document.getElementById(id);
      if (!target) return;
      const focusable =
        target.querySelector<HTMLElement>("h1, h2, h3, h4") ?? target;
      if (!focusable.hasAttribute("tabindex"))
        focusable.setAttribute("tabindex", "-1");
      target.scrollIntoView({ block: "start" });
      focusable.focus({ preventScroll: true });
    }
    // After the router has written the URL and painted.
    const soon = () => requestAnimationFrame(() => setTimeout(land, 0));
    function onClick(event: MouseEvent) {
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      const url = new URL(anchor.href, window.location.href);
      if (wanted.has(decodeURIComponent(url.hash.slice(1)))) soon();
    }
    soon();
    window.addEventListener("hashchange", soon);
    window.addEventListener("popstate", soon);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", soon);
      window.removeEventListener("popstate", soon);
      document.removeEventListener("click", onClick);
    };
  }, [key]);
  return null;
}
