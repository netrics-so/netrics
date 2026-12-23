"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { SurfaceState } from "@/components/site/surface-state";
import { useT } from "@/lib/i18n/client";
import { isWallScreen } from "@/lib/screen-surface";

/**
 * A failed page load of TV mode or the Studio (`(page)` has its own);
 * individual tiles handle their own errors.
 *
 * - TV mode (a wall screen, or an address that could not be read): one
 *   line, no link, no button, no frame (SurfaceState,
 *   lib/screen-surface's rule, as the not-found page). It does not retry
 *   on its own: that is a decision of its own.
 * - The Studio (an editing tool, someone is in front of it): the page as
 *   stage 3 left it, Retry and the way back to the workspaces.
 */
export default function DashboardError({ reset }: { reset: () => void }) {
  const pathname = usePathname();
  const t = useT("dashboard");
  const common = useT("common");
  const surface = useT("shell.surfaceError");
  if (isWallScreen(pathname))
    return (
      <SurfaceState
        data-testid="surface-error"
        title={surface("title")}
        alert
      />
    );
  return (
    <div className="dashboard-page">
      <div className="error" role="alert">
        {t("loadFailed")}{" "}
        <button type="button" onClick={reset}>
          {common("retry")}
        </button>
      </div>
      <p className="muted">
        <Link href="/">{t("backToWorkspaces")}</Link>
      </p>
    </div>
  );
}
