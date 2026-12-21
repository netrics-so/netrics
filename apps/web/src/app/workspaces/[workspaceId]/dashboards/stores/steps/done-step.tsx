"use client";

import Link from "next/link";

import { Button } from "@netrics/ui/components/button";
import { PageState } from "@netrics/ui/components/page-state";

import { dashboardHref, templatesHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";

import type { StoreInstallResult } from "../use-store-install";

/*
 * Step 5, Done: the dashboard is made. What it is, that no screen shows
 * it yet, the apps that appear on the overview only (past the dashboard's
 * limits, #709), read before the ways on: "Open dashboard", "Back to
 * Templates", and "Install another", which starts a new wizard. Shown in
 * place of every other step while this browser session knows the
 * install, so the wizard never offers it again by itself.
 */
export function DoneStep({
  workspaceId,
  result,
  onInstallAnother,
}: {
  workspaceId: string;
  result: StoreInstallResult;
  onInstallAnother: () => void;
}) {
  const t = useT("storeInstall");
  const locale = useLocale();
  const omitted = result.omitted.length
    ? t("done.omitted", {
        apps: new Intl.ListFormat(locale, { type: "conjunction" }).format(
          result.omitted,
        ),
      })
    : null;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageState
        kind="success"
        headingLevel={2}
        title={t("done.title", { name: result.name })}
        description={omitted ? `${t("done.text")} ${omitted}` : t("done.text")}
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
      <div className="flex justify-center">
        <Button variant="ghost" icon="plus" onClick={onInstallAnother}>
          {t("done.another")}
        </Button>
      </div>
    </div>
  );
}
