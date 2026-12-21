import type { ReactNode } from "react";

/**
 * The screens outside a workspace (the browser kiosk): a dashboard surface
 * draws the whole window, so this layout adds nothing around it. No frame,
 * no notice bar, no loading, error or not-found boundary of its own
 * (spec "Boundaries": a surface does not sit in an admin layout).
 */
export default function ScreenLayout({ children }: { children: ReactNode }) {
  return children;
}
