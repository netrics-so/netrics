"use client";

import { createContext, useContext, type ReactNode } from "react";

/*
 * Where tooltips draw (`Tooltip`, and a disabled control's reason with
 * its live region, lib/disabled-reason-tooltip): on the body, unless a
 * PortalContainer around them names an element. A full-screen layer
 * renders only its own subtree, so its tooltips must be drawn inside it
 * (the Studio's Play, stage 5, Task 19). One setting for the subtree: no
 * prop is threaded through the controls.
 */

const PortalContainerContext = createContext<HTMLElement | null>(null);

/** Tooltips under it draw into `value` (null: the body, as without it). */
export function PortalContainer({
  value,
  children,
}: {
  value: HTMLElement | null;
  children: ReactNode;
}) {
  return (
    <PortalContainerContext value={value}>{children}</PortalContainerContext>
  );
}

/** The element tooltips draw into here; null: the body. */
export function usePortalContainer(): HTMLElement | null {
  return useContext(PortalContainerContext);
}
