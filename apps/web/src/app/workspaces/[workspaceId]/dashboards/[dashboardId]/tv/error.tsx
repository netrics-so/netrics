"use client";

import { SurfaceState } from "@/components/site/surface-state";
import { useT } from "@/lib/i18n/client";

/**
 * A failed page load of TV mode (the Studio and `(page)` have their own);
 * individual tiles handle their own errors. A wall screen: one line, no
 * link, no button, no frame (SurfaceState, lib/screen-surface's rule, as
 * the not-found page). It does not retry on its own: that is a decision of
 * its own. Every address of this segment is a TV-mode one, so this is all
 * it renders.
 */
export default function DashboardError() {
  const surface = useT("shell.surfaceError");
  return (
    <SurfaceState data-testid="surface-error" title={surface("title")} alert />
  );
}
