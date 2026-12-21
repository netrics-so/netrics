import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";

import { can } from "@netrics/domain";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import Link from "next/link";

import {
  getDashboard,
  getTheme,
  getWorkspace,
  listConnections,
  listStudioImages,
  loadTemplateInstalls,
  listWorkspaceMetrics,
} from "@/lib/api";
import { dashboardsHref, installedAppPortfolioHref } from "@/lib/build-links";
import { getT } from "@/lib/i18n/server";
import { requireRouteAccess } from "@/lib/route-access";
import { installUpdatePath, studioUpdateNote } from "@/lib/store-updates";
import { resolveDashboardTheme } from "@/lib/studio-theme";
import { referencedImageIds } from "@/lib/studio-widgets";

import { DashboardHeader } from "../dashboard-header";
import { DashboardView } from "../dashboard-view";
import { readScreenCount } from "../screen-count";
import type { TileConnection } from "../metric-tile";

export const dynamic = "force-dynamic";

/** Edge to edge on phones; the page keeps to the safe area (ADR 0017). */
export const viewport: Viewport = { viewportFit: "cover" };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("dashboard");
  return { title: t("pageTitle") };
}

interface DashboardPageProps {
  params: Promise<{ workspaceId: string; dashboardId: string }>;
}

/**
 * A dashboard with live data (spec "Dashboard"; plan Task 16): the header
 * (DashboardHeader: name, where it is shown, what to do next), at most one
 * Banner (an archived original's note with the way to its update), then
 * the view switch, the shared filters and the surface (DashboardView). A
 * role without `dashboards:view` gets the no-access state; an id that does
 * not exist is not found (not-found.tsx, back to Dashboards).
 *
 * The screens that show it are counted from `listDevices`
 * (readScreenCount), for a role with `devices:view` only (getDashboard
 * carries no count), and only as an extra: a failed read leaves the count
 * unknown and the page renders without the chip. The count feeds the chip
 * "On 2 screens" or "Not shown", and Delete's question.
 *
 * It sits in the route group `(page)` with its own loading.tsx, error.tsx
 * and not-found.tsx, so those are this page's alone. A boundary file at
 * `[dashboardId]` or above also reaches TV mode and the Studio below it:
 * theirs stay `[dashboardId]/loading.tsx` and `error.tsx` as they were,
 * and they have no not-found.tsx (Next's own 404).
 */
export default async function DashboardPage({ params }: DashboardPageProps) {
  const { workspaceId, dashboardId } = await params;
  const access = await requireRouteAccess(
    workspaceId,
    "dashboards:view",
    dashboardsHref(workspaceId),
  );
  if (!access.allowed) return access.noAccess;
  const { forwarded, membership } = access;
  const role = membership.role;

  const dashboardResult = await getDashboard(
    forwarded,
    workspaceId,
    dashboardId,
  );
  if (!dashboardResult) notFound();
  const { dashboard } = dashboardResult;
  // An archived original (11E) is read-only until it is switched back.
  const archived = dashboard.archivedAt !== null;
  // A store-template dashboard's apps can be changed by those who apply
  // its updates (data:edit and dashboards:create).
  const canChangeApps =
    can(role, "data:edit") && can(role, "dashboards:create");
  const seesScreens = can(role, "devices:view");

  const [
    { installs, unread },
    screenCount,
    { metrics },
    { connections },
    workspaceResult,
    customTheme,
    images,
  ] = await Promise.all([
    archived || canChangeApps
      ? loadTemplateInstalls(forwarded, workspaceId)
      : { installs: [], unread: [] },
    seesScreens ? readScreenCount(forwarded, workspaceId, dashboard.id) : null,
    listWorkspaceMetrics(forwarded, workspaceId),
    listConnections(forwarded, workspaceId),
    getWorkspace(forwarded, workspaceId),
    dashboard.settings.themeId
      ? getTheme(forwarded, workspaceId, dashboard.settings.themeId)
      : null,
    // Only dashboards that show images ask for them.
    referencedImageIds(dashboard).length > 0
      ? listStudioImages(forwarded, workspaceId)
      : [],
  ]);
  const archivedNote = archived ? studioUpdateNote(installs, dashboard) : null;
  // Archived, and the installs could not be read: the way to its update
  // is not known, said in the Banner's place (the Dashboards list says it
  // the same way) instead of nothing.
  const installsUnread = archived && !archivedNote && unread.length > 0;
  // The App Portfolio's apps (the Developer Portfolio has no app scope).
  const scopeInstall =
    !archived && canChangeApps
      ? installs.find(
          (install) =>
            !install.template &&
            install.error === null &&
            install.dashboardIds.includes(dashboard.id),
        )
      : undefined;
  const byId: Record<string, TileConnection> = Object.fromEntries(
    connections.map((connection) => [
      connection.id,
      {
        name: connection.name,
        state: connection.state,
        setupPending: connection.setupPending,
        connectorId: connection.connectorId,
      },
    ]),
  );
  const tu = await getT("storeUpdate");
  const tl = await getT("dashboardsPage");

  return (
    <Page width="full">
      <DashboardHeader
        workspaceId={workspaceId}
        dashboard={{
          id: dashboard.id,
          name: dashboard.name,
          archived,
          slideCount: dashboard.slides.length,
          updatedAt: dashboard.updatedAt,
        }}
        screenCount={screenCount}
        can={{
          edit: can(role, "dashboards:update"),
          manageScreens: can(role, "devices:manage"),
          create: can(role, "dashboards:create"),
          remove: can(role, "dashboards:delete"),
        }}
        changeAppsHref={
          scopeInstall
            ? installedAppPortfolioHref(workspaceId, scopeInstall.requestId)
            : null
        }
      />
      {archivedNote ? (
        <Banner
          tone="info"
          title={tu(
            archivedNote.kind === "archivedCopy"
              ? "studioArchivedCopy"
              : "studioArchived",
          )}
          data-testid="archived-note"
          action={
            <Button variant="secondary" size="small" asChild>
              <Link href={installUpdatePath(workspaceId, archivedNote)}>
                {tu("openUpdate")}
              </Link>
            </Button>
          }
        />
      ) : installsUnread ? (
        <Banner
          tone="info"
          title={tl("installsFailedArchived.title")}
          data-testid="installs-unread"
        >
          {tl("installsFailedArchived.text")}
        </Banner>
      ) : null}
      <DashboardView
        workspaceId={workspaceId}
        dashboard={dashboard}
        theme={resolveDashboardTheme(
          dashboard.settings,
          customTheme?.theme ?? null,
        )}
        timeZone={workspaceResult?.workspace.timeZone ?? "UTC"}
        images={images}
        metrics={metrics}
        connections={byId}
        canEdit={!archived && can(role, "dashboards:update")}
        canAddSource={can(role, "connections:create")}
        archived={archived}
      />
    </Page>
  );
}
