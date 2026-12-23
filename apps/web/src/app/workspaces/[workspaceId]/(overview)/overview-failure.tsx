"use client";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { useTransition } from "react";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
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
  const refreshRoute = useRouteRefresh();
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
          onClick={() => startTransition(() => refreshRoute())}
        >
          {t("retry")}
        </Button>
      }
    >
      {t("text")}
    </Banner>
  );
}

/**
 * A part of the Overview that could not be read, said quietly where the
 * part would be ("Could not load"). With `retry` (when the page's one
 * notice is not the Banner: a sign-in's outcome or the sources'
 * attention took the slot) it carries its own small Try again, so a
 * retry is always in reach without a second Banner.
 */
export function OverviewNotLoaded({
  text,
  retry,
  ...native
}: {
  text: string;
  retry: boolean;
  "data-testid"?: string;
}) {
  const t = useT("workspace.home.failed");
  const refreshRoute = useRouteRefresh();
  const [pending, startTransition] = useTransition();
  return (
    <p
      {...native}
      className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted"
    >
      {text}
      {retry ? (
        <Button
          variant="ghost"
          size="small"
          icon="refresh"
          loading={pending}
          onClick={() => startTransition(() => refreshRoute())}
        >
          {t("retry")}
        </Button>
      ) : null}
    </p>
  );
}
