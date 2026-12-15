"use client";

import { useRouter } from "next/navigation";
import { useRef, type ReactNode } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import {
  apiErrorMessage,
  deleteDashboard,
  duplicateDashboard,
} from "@/lib/api";
import { dashboardHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

/*
 * A dashboard's Duplicate and Delete (spec "Dashboards", Flows), for the
 * Dashboards list's card menus and the dashboard's own page (Task 16).
 * One request at a time: a second click while one runs does nothing.
 *
 * - duplicate: runs at once; a progress notice that ends in "Duplicated
 *   {name}" with the action Open (the copy's page); the page's data is
 *   read again, so a list shows the copy.
 * - remove: asks first (useConfirmation, destructive), saying what else
 *   changes ("The 2 screens that show it will show nothing", from the
 *   list's screenCount); then a notice and the page's data read again.
 *   True when the dashboard was deleted.
 *
 * Render `dialog` once in the page.
 */
export function useDashboardActions(workspaceId: string): {
  duplicate(dashboard: { id: string; name: string }): Promise<void>;
  remove(dashboard: {
    id: string;
    name: string;
    screenCount: number;
  }): Promise<boolean>;
  dialog: ReactNode;
} {
  const t = useT("dashboardsPage");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const notify = useNotify();
  const confirm = useConfirmation();
  const busy = useRef(false);

  async function duplicate(dashboard: { id: string; name: string }) {
    if (busy.current) return;
    busy.current = true;
    const notice = notify({
      kind: "progress",
      title: t("duplicating", { name: dashboard.name }),
    });
    try {
      const { dashboard: copy } = await duplicateDashboard(
        workspaceId,
        dashboard.id,
      );
      notice.update({
        kind: "success",
        title: t("duplicated", { name: dashboard.name }),
        action: {
          label: t("open"),
          onAction: () => router.push(dashboardHref(workspaceId, copy.id)),
        },
      });
      router.refresh();
    } catch (cause) {
      notice.update({ kind: "error", title: apiErrorMessage(cause, locale) });
    } finally {
      busy.current = false;
    }
  }

  async function remove(dashboard: {
    id: string;
    name: string;
    screenCount: number;
  }): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    try {
      const sure = await confirm.ask({
        title: t("deleteTitle", { name: dashboard.name }),
        text:
          dashboard.screenCount > 0
            ? t("deleteOnScreens", { count: dashboard.screenCount })
            : t("deleteNotShown"),
        confirm: t("deleteConfirm"),
        cancel: common("cancel"),
        destructive: true,
      });
      if (!sure) return false;
      await deleteDashboard(workspaceId, dashboard.id);
      notify({
        kind: "success",
        title: t("deleted", { name: dashboard.name }),
      });
      router.refresh();
      return true;
    } catch (cause) {
      notify({ kind: "error", title: apiErrorMessage(cause, locale) });
      return false;
    } finally {
      busy.current = false;
    }
  }

  return { duplicate, remove, dialog: confirm.dialog };
}
