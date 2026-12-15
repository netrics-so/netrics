import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";

import {
  getDashboard,
  listDashboards,
  listDevices,
  listProjects,
  listThemes,
} from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { getLocale, getT } from "@/lib/i18n/server";
import { requireRouteAccess } from "@/lib/route-access";
import { assignedDashboardIds } from "@/lib/screens";

import { screenRows } from "./screen-rows";
import { ScreensTable } from "./screens-table";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("workspace.pages");
  return { title: `${t("screens")} · netrics` };
}

interface ScreensPageProps {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The Screens page (#303; spec "Screens", the list page): the workspace's
 * TVs, iPads, iPhones and browser kiosks, whatever the active project,
 * under filter tiles and a search, each with what it shows (ScreensTable).
 * A role without `devices:view` gets the no-access state; one without
 * `devices:manage` sees Pair screen disabled with the reason and no
 * Revoke.
 */
export default async function ScreensPage({
  params,
  searchParams,
}: ScreensPageProps) {
  const { workspaceId } = await params;
  const access = await requireRouteAccess(
    workspaceId,
    "devices:view",
    workspacePath(workspaceId),
  );
  if (!access.allowed) {
    // A pairing link (`?pair=1&code=`) opened by a role that cannot see
    // screens: the no-access state, without the code in the address bar.
    const query = await searchParams;
    if (query.code !== undefined) {
      const kept = new URLSearchParams();
      for (const [name, value] of Object.entries(query))
        if (name !== "code" && typeof value === "string") kept.set(name, value);
      const rest = kept.toString();
      redirect(
        `${workspacePath(workspaceId)}/screens${rest ? `?${rest}` : ""}`,
      );
    }
    return access.noAccess;
  }
  const { forwarded, membership } = access;
  // Every dashboard (#573): screens show theirs whatever the project; the
  // flyout's dashboard choice narrows to the active project.
  const [
    { devices },
    { dashboards },
    { projects },
    locale,
    screensT,
    devicesT,
  ] = await Promise.all([
    listDevices(forwarded, workspaceId),
    listDashboards(forwarded, workspaceId),
    listProjects(forwarded, workspaceId),
    getLocale(),
    getT("screens"),
    getT("devices"),
  ]);

  // The dashboards the screens show, each fetched once and in parallel,
  // for their shared filters and first slide; custom themes from one
  // list, only when one of them uses one.
  const shown = new Map(
    (
      await Promise.all(
        assignedDashboardIds(devices).map((id) =>
          getDashboard(forwarded, workspaceId, id).then(
            (response) => response?.dashboard ?? null,
          ),
        ),
      )
    ).flatMap((dashboard) => (dashboard ? [[dashboard.id, dashboard]] : [])),
  );
  const themes = [...shown.values()].some(
    (dashboard) => dashboard.settings.themeId !== null,
  )
    ? new Map(
        (await listThemes(forwarded, workspaceId)).themes.map((theme) => [
          theme.id,
          theme,
        ]),
      )
    : new Map();

  const rows = screenRows({
    devices,
    dashboards,
    shown,
    themes,
    now: Date.now(),
    t: { screens: screensT, devices: devicesT },
    locale,
  });

  return (
    <Page width="full">
      <ScreensTable
        workspaceId={workspaceId}
        workspaceName={membership.name}
        rows={rows}
        manageReason={
          can(membership.role, "devices:manage")
            ? null
            : screensT("cannotManage")
        }
        dashboards={dashboards.map(({ id, name, projectId }) => ({
          id,
          name,
          projectId,
        }))}
        projects={projects.map(({ id, archivedAt }) => ({ id, archivedAt }))}
        activeProjectId={membership.activeProjectId}
      />
    </Page>
  );
}
