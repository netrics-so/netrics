import { notFound } from "next/navigation";
import { connection } from "next/server";

import {
  getDashboard,
  getWorkspace,
  listConnections,
  listConnectors,
  listImages,
  listThemes,
  listWorkspaceMetrics,
  listWorkspaces,
} from "@/lib/api";
import { requireSession } from "@/lib/session";
import type { StudioConnection } from "@/lib/studio-widgets";

import { parseHarnessQuery } from "./boxes";
import { StudioCanvasHarness } from "./studio-canvas-harness";

/**
 * The canvas harness (web UI redesign, stage 5, Task 2): today's Studio
 * canvas or one of its device screens, alone, at the box and on the ground
 * today's Studio gives it (`boxes.ts`), for the dashboard surfaces' checks
 * (`e2e/visual/tv-safety.visual.spec.ts`), so they need not open the
 * Studio while its chrome is rebuilt.
 * `?workspace=…&dashboard=…&box=empty|values|widgets|device-portrait|device-scroll`.
 *
 * It exists only where `NETRICS_VISUAL_HARNESS` is `on`, read at request
 * time (ADR 0013): the visual checks' web server sets it
 * (playwright.visual.config.ts); the hosted service and self-hosters never
 * do, so there the address is not found, as any unknown one. With it on,
 * it needs a session and reads the dashboard as the Studio does; it shows
 * only what its reader may read. No text of its own, not in the gallery's
 * index; `noindex` from the gallery's layout.
 */
export default async function StudioCanvasHarnessPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  if (process.env.NETRICS_VISUAL_HARNESS !== "on") notFound();
  const query = parseHarnessQuery(await searchParams);
  if (!query) notFound();
  const { workspaceId, dashboardId, box } = query;
  const { forwarded } = await requireSession();

  const [{ workspaces }, dashboardResult] = await Promise.all([
    listWorkspaces(forwarded),
    getDashboard(forwarded, workspaceId, dashboardId),
  ]);
  if (!workspaces.some((w) => w.id === workspaceId) || !dashboardResult) {
    notFound();
  }
  // What the canvas environment reads (use-canvas-environment.ts), as the
  // Studio's page reads it.
  const [
    { metrics },
    { connections },
    workspaceResult,
    themes,
    { images },
    { connectors },
  ] = await Promise.all([
    listWorkspaceMetrics(forwarded, workspaceId),
    listConnections(forwarded, workspaceId),
    getWorkspace(forwarded, workspaceId),
    listThemes(forwarded, workspaceId),
    listImages(forwarded, workspaceId),
    listConnectors(forwarded).catch(() => ({ connectors: [] })),
  ]);
  const connectorsById = new Map(
    connectors.map((connector) => [connector.id, connector]),
  );
  const byId: Record<string, StudioConnection> = Object.fromEntries(
    connections.map((connection) => {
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

  return (
    <StudioCanvasHarness
      box={box}
      workspaceId={workspaceId}
      dashboard={dashboardResult.dashboard}
      timeZone={workspaceResult?.workspace.timeZone ?? "UTC"}
      metrics={metrics}
      connections={byId}
      customThemes={themes.themes}
      images={images}
    />
  );
}
