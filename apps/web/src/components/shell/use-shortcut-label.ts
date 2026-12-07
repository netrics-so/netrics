"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Whether the browser runs on an Apple system (⌘ rather than Ctrl). */
export function isApple(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

/**
 * The shortcut Cmd/Ctrl + `key` as this system writes it ("⌘B" or
 * "Ctrl+B"), for a tooltip. Null on the server and in the first client
 * render (tooltips only open later), so the markup always matches.
 */
export function useShortcutLabel(key: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => (isApple() ? `⌘${key}` : `Ctrl+${key}`),
    () => null,
  );
}
