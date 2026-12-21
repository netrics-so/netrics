"use client";

import { useCallback, useEffect, useRef } from "react";

import { NAVIGATION_GIVE_UP_MS } from "./navigation-give-up";

/**
 * For an action that leaves the page (create, then open what it made):
 * `waitToLeave(release)` after starting the navigation calls `release`
 * when the page stays after all: a navigation that never lands (given up
 * after NAVIGATION_GIVE_UP_MS), or the page restored from the back/forward
 * cache. Unmounting (the page left) cancels it.
 */
export function useUntilLeft(): (release: () => void) => void {
  const pending = useRef<{
    timer: ReturnType<typeof setTimeout>;
    release: () => void;
  } | null>(null);
  const settle = useCallback(() => {
    const current = pending.current;
    if (!current) return;
    clearTimeout(current.timer);
    pending.current = null;
    current.release();
  }, []);
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) settle();
    };
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("pageshow", restored);
      if (pending.current) clearTimeout(pending.current.timer);
      pending.current = null;
    };
  }, [settle]);
  return useCallback(
    (release: () => void) => {
      if (pending.current) clearTimeout(pending.current.timer);
      pending.current = {
        release,
        timer: setTimeout(settle, NAVIGATION_GIVE_UP_MS),
      };
    },
    [settle],
  );
}
