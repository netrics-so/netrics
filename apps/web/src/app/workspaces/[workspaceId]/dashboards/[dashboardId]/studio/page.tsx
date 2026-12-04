import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { can } from "@netrics/domain";

import { StudioEditor } from "@/components/studio-editor/studio-editor";
import {
  getCurrencyConversion,
  getDashboard,
  getWorkspace,
  listConnections,
  listConnectors,
  listDashboards,
  listDevices,
  listGoals,
  listImages,
  listProjects,
  listTemplateInstalls,
  listThemes,
  listWorkspaceMetrics,
  listWorkspaces,
} from "@/lib/api";
import { getT } from "@/lib/i18n/server";
import { requireSession } from "@/lib/session";
import {
  installUpdatePath,
  studioUpdateNote,
  studioViewOnlyPath,
} from "@/lib/store-updates";
import type { StudioConnection } from "@/lib/studio-widgets";

import "@/app/styles/studio.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("studio.editor");
  return { title: t("pageTitle") };
}

interface StudioPageProps {
  params: Promise<{ workspaceId: string; dashboardId: string }>;
}

/** The Studio for one dashboard (ADR 0015, section 9; #223). */
export default async function StudioPage({ params }: StudioPageProps) {
  const { workspaceId, dashboardId } = await params;
  const { forwarded } = await requireSession();

  const [{ workspaces }, dashboardResult] = await Promise.all([
    listWorkspaces(forwarded),
    getDashboard(forwarded, workspaceId, dashboardId),
  ]);
  const membership = workspaces.find((w) => w.id === workspaceId);
  if (!membership || !dashboardResult) {
    notFound();
  }
  const role = membership.role;
  if (!can(role, "dashboards:update")) {
    // Viewers see the dashboard read-only.
    redirect(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  }
  // An archived original (11E) is read-only until it is switched back.
  const viewOnly = studioViewOnlyPath(workspaceId, dashboardResult.dashboard);
  if (viewOnly) redirect(viewOnly);
  const canManageDevices = can(role, "devices:manage");
  const [
    { metrics },
    { connections },
    workspaceResult,
    themes,
    { images },
    { projects },
    { dashboards },
    devices,
    conversion,
    { goals },
    storeInstalls,
    { connectors },
  ] = await Promise.all([
    listWorkspaceMetrics(forwarded, workspaceId),
    listConnections(forwarded, workspaceId),
    getWorkspace(forwarded, workspaceId),
    listThemes(forwarded, workspaceId),
    listImages(forwarded, workspaceId),
    listProjects(forwarded, workspaceId),
    listDashboards(forwarded, workspaceId),
    canManageDevices ? listDevices(forwarded, workspaceId) : null,
    getCurrencyConversion(forwarded, workspaceId),
    listGoals(forwarded, workspaceId),
    // Store-template updates (11E) are an extra: the Studio works without.
    listTemplateInstalls(forwarded, workspaceId),
    // Logos next to a table's connection (#947); the Studio works without.
    listConnectors(forwarded).catch(() => ({ connectors: [] })),
  ]);
  const connectorsById = new Map(
    connectors.map((connector) => [connector.id, connector]),
  );
  const updateNote = studioUpdateNote(storeInstalls, dashboardResult.dashboard);
  const byId: Record<string, StudioConnection> = Object.fromEntries(
    connections.map((connection) => [
      connection.id,
      {
        name: connection.name,
        state: connection.state,
        setupPending: connection.setupPending,
        connectorId: connection.connectorId,
        projectId: connection.projectId,
        ...(connectorsById.has(connection.connectorId)
          ? {
              connector: {
                name: connectorsById.get(connection.connectorId)!.name,
                brandColor:
                  connectorsById.get(connection.connectorId)!.brandColor ??
                  null,
                logo: connectorsById.get(connection.connectorId)!.logo ?? null,
              },
            }
          : {}),
      },
    ]),
  );

  return (
    <div className="studio-page">
      <StudioEditor
        workspaceId={workspaceId}
        dashboard={dashboardResult.dashboard}
        timeZone={workspaceResult?.workspace.timeZone ?? "UTC"}
        metrics={metrics}
        connections={byId}
        themes={{ builtins: themes.builtins, custom: themes.themes }}
        images={images}
        projects={projects.map((project) => ({
          id: project.id,
          name: project.name,
          archivedAt: project.archivedAt,
        }))}
        activeProjectId={membership.activeProjectId}
        devices={devices?.devices ?? null}
        currency={{
          displayCurrency: workspaceResult?.workspace.displayCurrency ?? null,
          convertible: conversion.enabled ? conversion.currencies : [],
        }}
        goals={goals}
        canCreateGoals={can(role, "dashboards:create")}
        canPublishData={can(role, "data:publish")}
        storeUpdate={
          updateNote
            ? {
                kind: updateNote.kind,
                href: installUpdatePath(workspaceId, updateNote),
              }
            : null
        }
        dashboardNames={Object.fromEntries(
          dashboards.map((dashboard) => [dashboard.id, dashboard.name]),
        )}
      />
    </div>
  );
}
