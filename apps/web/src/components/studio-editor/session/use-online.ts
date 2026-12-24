"use client";

import { useSyncExternalStore } from "react";

function subscribe(change: () => void) {
  window.addEventListener("online", change);
  window.addEventListener("offline", change);
  return () => {
    window.removeEventListener("online", change);
    window.removeEventListener("offline", change);
  };
}

/**
 * Whether the browser says it has a network (its `online` and `offline`
 * events): the Studio's state chip says "Offline" and Save waits while it
 * has none (spec "States"). Online on the server and before hydration.
 */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}
