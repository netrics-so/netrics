"use client";

import Link from "next/link";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { PageState } from "@netrics/ui/components/page-state";

import { dashboardHref, templatesHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * Step 5, Done: the dashboard is made. What it is, that no screen shows
 * it yet, the apps that appear on the overview only (past the dashboard's
 * limits, #709), "Open dashboard" and "Back to Templates". Shown in place
 * of every other step once installed, so the wizard never offers the
 * install again for these choices.
 */
export function DoneStep({
  workspaceId,
  name,
  result,
}: {
  workspaceId: string;
  name: string;
  result: { dashboardId: string; omitted: string[] };
}) {
  const t = useT("storeInstall");
  const locale = useLocale();
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageState
        kind="success"
        headingLevel={2}
        title={t("done.title", { name })}
        description={t("done.text")}
        action={
          <Button icon="dashboard" asChild>
            <Link href={dashboardHref(workspaceId, result.dashboardId)}>
              {t("done.open")}
            </Link>
          </Button>
        }
        secondaryAction={
          <Button variant="secondary" asChild>
            <Link href={templatesHref(workspaceId)}>{t("done.templates")}</Link>
          </Button>
        }
      />
      {result.omitted.length ? (
        <Banner
          tone="info"
          title={t("done.omitted", {
            apps: new Intl.ListFormat(locale, { type: "conjunction" }).format(
              result.omitted,
            ),
          })}
        />
      ) : null}
    </div>
  );
}
