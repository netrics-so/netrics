"use client";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { useT } from "@/lib/i18n/client";

/**
 * A part of the Overview whose list could not be read (its dashboards,
 * screens or sources): it says so where the part would be, with Try
 * again, and the rest of the page stays. Try again reads the page's
 * server components again (router.refresh) and stays busy until that
 * has arrived; the page then shows the part, or this again.
 */
export function OverviewFailure({
  title,
  ...native
}: {
  /** "Screens could not load". */
  title: string;
  "data-testid"?: string;
}) {
  const t = useT("workspace.home.failed");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Banner
      {...native}
      tone="error"
      title={title}
      action={
        <Button
          variant="secondary"
          size="small"
          icon="refresh"
          loading={pending}
          onClick={() => startTransition(() => router.refresh())}
        >
          {t("retry")}
        </Button>
      }
    >
      {t("text")}
    </Banner>
  );
}
