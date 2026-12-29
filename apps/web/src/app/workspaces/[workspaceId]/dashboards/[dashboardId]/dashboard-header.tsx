"use client";

import { Button } from "@netrics/ui/components/button";
import {
  Breadcrumb,
  PageHeader,
  type PageActions,
} from "@netrics/ui/components/page-header";
import { StatusChip } from "@netrics/ui/components/status-chip";
import Link from "next/link";

import { ShowOnScreensFlyout } from "@/components/build/show-on-screens-flyout";
import { ShallowLink } from "@/components/page/shallow-link";
import { TextWithTime } from "@/components/page/text-with-time";
import { useFlyoutParam } from "@/components/page/use-flyout-param";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { dashboardHref, dashboardsHref, studioHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";

import { useDashboardActions } from "../use-dashboard-actions";

/*
 * The dashboard page's header (spec "Dashboard"; plan Task 16): where the
 * page sits (breadcrumb "Dashboards"), the name as the page's one <h1>,
 * whether it is live and where ("On 2 screens" or "Not shown", for a role
 * that may see screens; "Archived" for an archived original), when it last
 * changed, and what comes next: Open in Studio as the primary action, Show
 * on screens and TV mode beside it, and in the overflow menu Change apps
 * (a store-template dashboard), Duplicate and Delete. The same actions,
 * in the same words, as a card's menu on the Dashboards list.
 *
 * - An action the role may not use but would look for (Open in Studio for
 *   a viewer, Show on screens without `devices:manage`, both for an
 *   archived original) stays, disabled with its reason. Menu actions the
 *   role may not use are absent.
 * - Show on screens is URL state of this page (`?onscreens=1`,
 *   useFlyoutParam): a ShallowLink opens it, Back closes it, and after a
 *   save the page is read again, so the chip follows. `?onscreens=` the
 *   page cannot open (a role without `devices:manage`, an archived
 *   dashboard, any other value) opens nothing and is dropped in place.
 * - Delete asks first, counting the screens that will show nothing, and
 *   leaves for the Dashboards list by `router.replace`, so Back never
 *   lands on the deleted dashboard (useDashboardActions).
 */

export type DashboardHeaderProps = {
  workspaceId: string;
  dashboard: {
    id: string;
    name: string;
    archived: boolean;
    /** With `updatedAt`: "2 slides · Changed 5 minutes ago" under the name. */
    slideCount?: number;
    updatedAt?: string;
  };
  /** The screens that show it; null for a role without `devices:view`. */
  screenCount: number | null;
  can: {
    /** `dashboards:update`: Open in Studio. */
    edit: boolean;
    /** `devices:manage`: Show on screens. */
    manageScreens: boolean;
    /** `dashboards:create`: Duplicate. */
    create: boolean;
    /** `dashboards:delete`: Delete. */
    remove: boolean;
  };
  /** A store-template dashboard's "Change apps" page, for who may use it. */
  changeAppsHref: string | null;
};

export function DashboardHeader({
  workspaceId,
  dashboard,
  screenCount,
  can,
  changeAppsHref,
}: DashboardHeaderProps) {
  const t = useT("dashboard");
  const list = useT("dashboardsPage");
  const updates = useT("storeUpdate");
  const screensT = useT("showOnScreens");
  const hint = useT("workspace.viewerHint");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const actions = useDashboardActions(workspaceId);
  const { archived } = dashboard;
  const href = dashboardHref(workspaceId, dashboard.id);

  const onScreens = useFlyoutParam("onscreens", {
    valid: (value) => value === "1" && can.manageScreens && !archived,
    // A role or a dashboard that cannot use it is told why; other values
    // are only dropped.
    ...(!can.manageScreens
      ? { invalidNotice: screensT("noAccess") }
      : archived
        ? { invalidNotice: list("card.archivedOther") }
        : {}),
  });

  // An archived dashboard's reason in a word; the Banner below the header
  // says which update archived it and the way back.
  const studioReason = archived
    ? list("card.archivedOther")
    : can.edit
      ? null
      : hint("text");
  const screensReason = archived
    ? list("card.archivedOther")
    : can.manageScreens
      ? null
      : screensT("noAccess");

  const studio =
    studioReason === null ? (
      <Button icon="pencil" asChild>
        <Link href={studioHref(workspaceId, dashboard.id)}>
          {list("menu.studio")}
        </Link>
      </Button>
    ) : (
      <Button icon="pencil" disabled disabledReason={studioReason}>
        {list("menu.studio")}
      </Button>
    );

  const rowActions: PageActions = [
    screensReason === null
      ? {
          label: list("menu.screens"),
          icon: "screen",
          render: <ShallowLink href={onScreens.href("1")} />,
        }
      : {
          label: list("menu.screens"),
          icon: "screen",
          disabled: true,
          disabledReason: screensReason,
        },
    {
      label: list("menu.tv"),
      icon: "show",
      render: <Link href={`${href}/tv`} />,
    },
  ];
  const menuActions: PageActions = [
    changeAppsHref !== null && {
      label: updates("changeApps"),
      icon: "template",
      render: <Link href={changeAppsHref} />,
    },
    can.create && {
      label: list("menu.duplicate"),
      icon: "copy",
      onClick: () => void actions.duplicate(dashboard),
    },
    can.remove &&
      !archived && {
        label: list("menu.delete"),
        icon: "trash",
        tone: "danger",
        onClick: () =>
          void actions.remove(
            {
              id: dashboard.id,
              name: dashboard.name,
              // Null when the screens could not be read: the question
              // then says it without a count.
              screenCount,
            },
            { after: { navigate: dashboardsHref(workspaceId) } },
          ),
      },
  ];

  // Archived, and where it is shown: an archived dashboard a screen still
  // shows says so too. No screen chip while the count is unknown (a role
  // without `devices:view`, or the screens could not be read).
  const screenChip =
    screenCount === null ? null : screenCount > 0 ? (
      <StatusChip tone="ok">
        {list("card.onScreens", { count: screenCount })}
      </StatusChip>
    ) : archived ? null : (
      <StatusChip tone="neutral">{list("card.notShown")}</StatusChip>
    );
  const chips =
    archived && screenChip ? (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <StatusChip tone="neutral">{list("card.archived")}</StatusChip>
        {screenChip}
      </span>
    ) : archived ? (
      <StatusChip tone="neutral">{list("card.archived")}</StatusChip>
    ) : (
      screenChip
    );

  const { slideCount, updatedAt } = dashboard;
  return (
    <>
      <PageHeader
        breadcrumb={
          <Breadcrumb
            label={t("breadcrumbLabel")}
            items={[
              <Link key="list" href={dashboardsHref(workspaceId)}>
                {t("breadcrumb")}
              </Link>,
            ]}
          />
        }
        title={dashboard.name}
        status={chips ?? undefined}
        description={
          slideCount !== undefined && updatedAt !== undefined ? (
            <TextWithTime
              format={(time) =>
                list("card.description", { count: slideCount, time })
              }
              value={updatedAt}
              locale={locale}
            />
          ) : undefined
        }
        primaryAction={studio}
        actions={rowActions}
        menuActions={menuActions}
        moreLabel={list("moreActions")}
      />
      <ShowOnScreensFlyout
        workspaceId={workspaceId}
        dashboard={
          onScreens.value !== null
            ? { id: dashboard.id, name: dashboard.name }
            : null
        }
        onOpenChange={(open) => (open ? undefined : onScreens.close())}
        onSaved={() => refreshRoute()}
      />
      {actions.dialog}
    </>
  );
}
