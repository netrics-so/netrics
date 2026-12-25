import { cookies } from "next/headers";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";

import { StudioEditor } from "@/components/studio-editor/studio-editor";
import {
  parseStudioInspector,
  STUDIO_INSPECTOR_COOKIE,
} from "@/lib/preferences";
import { requireSession } from "@/lib/session";
import { installUpdatePath, studioUpdateNote } from "@/lib/store-updates";
import type { StudioConnection } from "@/lib/studio-widgets";

import { loadStudioLists, openStudio } from "../load";

import "@/app/styles/studio.css";

export const dynamic = "force-dynamic";

interface StudioPageProps {
  params: Promise<{ workspaceId: string; dashboardId: string }>;
}

/**
 * The Studio for one dashboard (ADR 0015, section 9; #223). The layout has
 * answered for an unknown dashboard, a viewer and an archived original
 * already; `openStudio` reuses its reads (cached per request). The lists
 * are read in one wave, the essential ones throwing to `../error.tsx`, the
 * degradable ones null when they fail (`loadStudioLists`).
 */
export default async function StudioPage({ params }: StudioPageProps) {
  const { workspaceId, dashboardId } = await params;
  const { forwarded } = await requireSession();
  const { membership, dashboard } = await openStudio(workspaceId, dashboardId);
  const role = membership.role;
  const canManageDevices = can(role, "devices:manage");
  const lists = await loadStudioLists(forwarded, workspaceId, canManageDevices);
  const connectorsById = new Map(
    lists.connectors.map((connector) => [connector.id, connector]),
  );
  const updateNote = lists.storeInstalls
    ? studioUpdateNote(lists.storeInstalls, dashboard.dashboard)
    : null;
  const connections: Record<string, StudioConnection> = Object.fromEntries(
    lists.connections.map((connection) => {
      const connector = connectorsById.get(connection.connectorId);
      return [
        connection.id,
        {
          name: connection.name,
          state: connection.state,
          setupPending: connection.setupPending,
          connectorId: connection.connectorId,
          projectId: connection.projectId,
          ...(connector
            ? {
                connector: {
                  name: connector.name,
                  brandColor: connector.brandColor ?? null,
                  logo: connector.logo ?? null,
                },
              }
            : {}),
        },
      ];
    }),
  );

  // The Studio fills the shell's content: its bar is the page's header.
  return (
    <Page width="full" fill>
      <StudioEditor
        dashboard={dashboard.dashboard}
        load={{
          workspaceId,
          timeZone: lists.workspace?.timeZone ?? "UTC",
          activeProjectId: membership.activeProjectId,
          can: {
            manageDevices: canManageDevices,
            createGoals: can(role, "dashboards:create"),
            publishData: can(role, "data:publish"),
          },
          metrics: lists.metrics,
          connections,
          themes: {
            builtins: lists.themes.builtins,
            custom: lists.themes.themes,
          },
          images: lists.images,
          displayCurrency: lists.workspace?.displayCurrency ?? null,
          degradable: {
            projects:
              lists.projects?.map((project) => ({
                id: project.id,
                name: project.name,
                archivedAt: project.archivedAt,
              })) ?? null,
            devices: lists.devices,
            convertible: lists.convertible,
            goals: lists.goals,
          },
          storeUpdate: updateNote
            ? {
                kind: updateNote.kind,
                href: installUpdatePath(workspaceId, updateNote),
              }
            : null,
          inspectorWidth: parseStudioInspector(
            (await cookies()).get(STUDIO_INSPECTOR_COOKIE)?.value,
          ),
          dashboardNames: Object.fromEntries(
            lists.dashboards.map((entry) => [entry.id, entry.name]),
          ),
        }}
      />
    </Page>
  );
}
