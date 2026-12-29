"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, type ReactNode } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import {
  apiErrorMessage,
  deleteDashboard,
  duplicateDashboard,
} from "@/lib/api";
import { dashboardHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { NAVIGATION_GIVE_UP_MS } from "@/lib/navigation-give-up";
import { useNotify } from "@/lib/notify/notify-provider";

/*
 * A dashboard's Duplicate and Delete (spec "Dashboards", Flows), for the
 * Dashboards list's card menus and the dashboard's own page (Task 16).
 * One request at a time: a second Duplicate or Delete while one runs
 * does nothing.
 *
 * - duplicate: runs at once; a progress notice that ends in "Duplicated
 *   {name}" with the action Open (the copy's page); the page's data is
 *   read again, so a list shows the copy.
 * - remove: asks first (useConfirmation, destructive), saying how many
 *   screens will show nothing (the list's screenCount; it counts them,
 *   it does not name them; null when the screens could not be read: then
 *   it says that any screen showing it will show nothing); then a progress notice that ends in
 *   "{name} is deleted.". What follows is the caller's: by default
 *   (`after: "refresh"`) the page's data is read again, as a list wants;
 *   a page of the dashboard itself passes `after: { navigate: href }`, so
 *   it leaves with `router.replace` instead of rendering the deleted
 *   dashboard once more, and stays busy until it has left (released when
 *   the browser restores it from its back/forward cache, or when the
 *   navigation never lands, after NAVIGATION_GIVE_UP_MS). True when the
 *   dashboard was deleted.
 *
 * Render `dialog` once in the page.
 */

export { NAVIGATION_GIVE_UP_MS };

/** What happens after a delete: read the page again, or leave for `navigate`. */
export type AfterDelete = "refresh" | { navigate: string };

export function useDashboardActions(workspaceId: string): {
  duplicate(dashboard: { id: string; name: string }): Promise<void>;
  remove(
    dashboard: { id: string; name: string; screenCount: number | null },
    options?: { after?: AfterDelete },
  ): Promise<boolean>;
  dialog: ReactNode;
} {
  const t = useT("dashboardsPage");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const confirm = useConfirmation();
  const busy = useRef(false);
  const giveUp = useRef<ReturnType<typeof setTimeout> | null>(null);
  const release = useCallback(() => {
    if (giveUp.current) clearTimeout(giveUp.current);
    giveUp.current = null;
    busy.current = false;
  }, []);
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) release();
    };
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("pageshow", restored);
      if (giveUp.current) clearTimeout(giveUp.current);
    };
  }, [release]);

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
      refreshRoute();
    } catch (cause) {
      notice.update({ kind: "error", title: apiErrorMessage(cause, locale) });
    } finally {
      busy.current = false;
    }
  }

  async function remove(
    dashboard: { id: string; name: string; screenCount: number | null },
    { after = "refresh" }: { after?: AfterDelete } = {},
  ): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    let leaving = false;
    try {
      const sure = await confirm.ask({
        title: t("deleteTitle", { name: dashboard.name }),
        text:
          dashboard.screenCount === null
            ? t("deleteScreensUnknown")
            : dashboard.screenCount > 0
              ? t("deleteOnScreens", { count: dashboard.screenCount })
              : t("deleteNotShown"),
        confirm: t("deleteConfirm"),
        cancel: common("cancel"),
        destructive: true,
      });
      if (!sure) return false;
      const notice = notify({
        kind: "progress",
        title: t("deleting", { name: dashboard.name }),
      });
      try {
        await deleteDashboard(workspaceId, dashboard.id);
      } catch (cause) {
        notice.update({
          kind: "error",
          title: apiErrorMessage(cause, locale),
        });
        return false;
      }
      notice.update({
        kind: "success",
        title: t("deleted", { name: dashboard.name }),
      });
      if (after === "refresh") {
        refreshRoute();
      } else {
        // Busy until the page leaves: nothing in `finally` frees it.
        leaving = true;
        router.replace(after.navigate);
        giveUp.current = setTimeout(release, NAVIGATION_GIVE_UP_MS);
      }
      return true;
    } catch (cause) {
      notify({ kind: "error", title: apiErrorMessage(cause, locale) });
      return false;
    } finally {
      if (!leaving) busy.current = false;
    }
  }

  return { duplicate, remove, dialog: confirm.dialog };
}
