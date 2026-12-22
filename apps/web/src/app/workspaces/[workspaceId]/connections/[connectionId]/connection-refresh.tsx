"use client";

import { useEffect } from "react";

import { useRouteRefresh } from "@/components/page/use-route-refresh";

const INTERVAL_MS = 5_000;
/** Stops after 10 minutes: a reload shows the state from then on. */
const MAX_REFRESHES = 120;

/** Refreshes the connection page every 5 s while it waits for a sync. */
export function ConnectionRefresh({ active }: { active: boolean }) {
  const refreshRoute = useRouteRefresh();
  useEffect(() => {
    if (!active) return;
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      if (count > MAX_REFRESHES) {
        window.clearInterval(timer);
        return;
      }
      if (document.visibilityState === "visible")
        refreshRoute({ periodic: true });
    }, INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [active, refreshRoute]);
  return null;
}
