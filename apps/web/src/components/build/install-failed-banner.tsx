"use client";

import Link from "next/link";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";

import { dashboardsHref } from "@/lib/build-links";

/**
 * A failed install on a wizard's Review step, every choice kept. When the
 * request id was answered for other choices and Done could not show that
 * install (`reused`), the message's two ways on are its actions: the
 * Dashboards list, and a new setup (the wizard from its first step).
 */
export function InstallFailedBanner({
  workspaceId,
  title,
  text,
  reused,
  onNewSetup,
  labels,
}: {
  workspaceId: string;
  title: string;
  text: string;
  reused: boolean;
  onNewSetup: () => void;
  labels: { openDashboards: string; newSetup: string };
}) {
  return (
    <Banner
      tone="error"
      role="alert"
      title={title}
      {...(reused
        ? {
            action: (
              <>
                <Button variant="secondary" size="small" asChild>
                  <Link href={dashboardsHref(workspaceId)}>
                    {labels.openDashboards}
                  </Link>
                </Button>
                <Button variant="secondary" size="small" onClick={onNewSetup}>
                  {labels.newSetup}
                </Button>
              </>
            ),
          }
        : {})}
    >
      {text}
    </Banner>
  );
}
