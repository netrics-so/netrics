"use client";

import { useEffect } from "react";

import { lastPopWasLeaveGuards } from "@/lib/leave-guard";

/**
 * Moves the focus to the part of the page a link's `#anchor` names, so a
 * keyboard or screen reader user lands there too (the browser only
 * scrolls): the target's first heading, or the target itself, gets the
 * focus (made focusable by script only, `tabindex="-1"`) and is scrolled
 * into view. It acts when the page opens on such a URL, on Back or
 * Forward to one, and when an in-page link to one is followed (a hash
 * change through the router fires no `hashchange`). Only the given ids:
 * other anchors keep the browser's own behaviour. A leave guard's own
 * history step (its extra entry, lib/leave-guard) is no Back: the focus
 * stays where it is.
 */
export function HashFocus({ ids }: { ids: readonly string[] }) {
  // By value: a re-render (a router refresh) must not move the focus.
  const key = ids.join(" ");
  useEffect(() => {
    const wanted = new Set(key.split(" "));
    /** The id a hash names; null for a malformed one (`#%E0%A4`). */
    function idOf(hash: string): string | null {
      try {
        return decodeURIComponent(hash.slice(1));
      } catch {
        return null;
      }
    }
    function land() {
      const id = idOf(window.location.hash);
      if (id === null) return;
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
    // Pending frames and timers, cleared when it is gone: one that ran
    // later would find no page, or no `window` at all in a test (#1267).
    const frames = new Set<number>();
    const timers = new Set<ReturnType<typeof setTimeout>>();
    function later(run: () => void) {
      const frame = requestAnimationFrame(() => {
        frames.delete(frame);
        const timer = setTimeout(() => {
          timers.delete(timer);
          run();
        }, 0);
        timers.add(timer);
      });
      frames.add(frame);
    }
    // After the router has written the URL and painted.
    const soon = () => later(land);
    function onClick(event: MouseEvent) {
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      const url = new URL(anchor.href, window.location.href);
      const id = idOf(url.hash);
      if (id !== null && wanted.has(id)) soon();
    }
    // The leave guard's listener runs in the same popstate, before land.
    const onPop = () =>
      later(() => {
        if (!lastPopWasLeaveGuards()) land();
      });
    soon();
    window.addEventListener("hashchange", soon);
    window.addEventListener("popstate", onPop);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", soon);
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("click", onClick);
      for (const frame of frames) cancelAnimationFrame(frame);
      for (const timer of timers) clearTimeout(timer);
    };
  }, [key]);
  return null;
}
