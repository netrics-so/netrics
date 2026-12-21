"use client";

import Link from "next/link";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { PageState } from "@netrics/ui/components/page-state";

import { dashboardHref, developerProductsHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import type { MadeInstall } from "@/lib/template-install-session";

/*
 * Step 3, Done: the dashboard is made. The projects past the dashboard's
 * room (overview only) first, then what was done, "Open dashboard" (the
 * one primary way on), "Add products" (the install's products page) and
 * "Install another" on its own row, as in the App Portfolio's wizard,
 * which starts a new wizard on purpose. Shown in place of every other
 * step once installed; the name is the install's (as the server lists it).
 */
export function DoneStep({
  workspaceId,
  result,
  onInstallAnother,
}: {
  workspaceId: string;
  result: MadeInstall;
  onInstallAnother: () => void;
}) {
  const t = useT("developerInstall");
  const locale = useLocale();
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {result.omitted.length ? (
        <Banner
          tone="info"
          title={t("done.omitted", {
            projects: new Intl.ListFormat(locale, {
              type: "conjunction",
            }).format(result.omitted),
          })}
        />
      ) : null}
      <PageState
        kind="success"
        headingLevel={2}
        title={t("done.title", { name: result.name })}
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
            <Link href={developerProductsHref(workspaceId, result.requestId)}>
              {t("done.products")}
            </Link>
          </Button>
        }
      />
      <div className="flex justify-center">
        <Button variant="ghost" icon="plus" onClick={onInstallAnother}>
          {t("done.another")}
        </Button>
      </div>
    </div>
  );
}
