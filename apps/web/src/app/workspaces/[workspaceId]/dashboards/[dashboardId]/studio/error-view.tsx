"use client";

import { Button } from "@netrics/ui/components/button";
import Link from "next/link";

import { RouteError } from "@/components/page/route-states";
import { useT } from "@/lib/i18n/client";

/**
 * What the Studio's error state shows (spec "States", #1396): what failed
 * as the page's heading, "Try again" and the way back, "Back to the
 * dashboard" or, when the dashboard itself could not be read, "Back to
 * dashboards", to `backHref`. `error.tsx` builds the address from the
 * route; `/gallery/studio-states`, which has no workspace in its address,
 * passes one of its own.
 */
export function StudioErrorView({
  error,
  retry,
  backHref,
  unread,
}: {
  error: Error & { digest?: string };
  retry: () => void;
  backHref: string;
  /** The dashboard was never read: the way back is to Dashboards. */
  unread: boolean;
}) {
  const t = useT("studio.states");
  return (
    <RouteError
      title={t("errorTitle")}
      retry={retry}
      digest={error.digest}
      secondaryAction={
        <Button variant="secondary" asChild>
          <Link href={backHref}>
            {unread ? t("backToDashboards") : t("backToDashboard")}
          </Link>
        </Button>
      }
    />
  );
}
