import type { Metadata } from "next";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";

import {
  getCurrencyConversion,
  getWorkspace,
  listGoals,
  listWorkspaceMetrics,
} from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { goalMetrics } from "@/lib/goals";
import { getT } from "@/lib/i18n/server";
import { roleReason } from "@/lib/role-reason";
import { requireRouteAccess } from "@/lib/route-access";

import { GoalsList } from "./goals-table";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("goals");
  return { title: t("metaTitle") };
}

interface GoalsPageProps {
  params: Promise<{ workspaceId: string }>;
}

/**
 * The workspace's goals (ADR 0019 section 4, #335; spec "Goals", the list
 * page) with their progress in the current period. Viewers read (a row
 * opens its goal read-only); editors create and edit; owners and admins
 * delete. A role without dashboards:view gets the no-access state. The
 * table, its filters and the goal flyout are the client's (GoalsList).
 */
export default async function GoalsPage({ params }: GoalsPageProps) {
  const { workspaceId } = await params;
  const access = await requireRouteAccess(
    workspaceId,
    "dashboards:view",
    workspacePath(workspaceId),
  );
  if (!access.allowed) return access.noAccess;
  const { forwarded, membership } = access;
  const role = membership.role;
  const [{ goals }, { metrics }, workspace, conversion, t, page, viewerHint] =
    await Promise.all([
      listGoals(forwarded, workspaceId),
      listWorkspaceMetrics(forwarded, workspaceId),
      getWorkspace(forwarded, workspaceId),
      getCurrencyConversion(forwarded, workspaceId),
      getT("goals.list"),
      getT("goals"),
      getT("workspace.viewerHint"),
    ]);

  const create = can(role, "dashboards:create");
  const remove = can(role, "dashboards:delete");
  // Why New goal is disabled: the role first, then the workspace's metrics.
  const createReason =
    roleReason(role, "dashboards:create", {
      viewer: viewerHint("text"),
      other: t("cannotCreate"),
    }) ?? (goalMetrics(metrics).length === 0 ? page("noMetrics") : null);

  return (
    <Page width="full">
      <GoalsList
        workspaceId={workspaceId}
        goals={goals}
        metrics={metrics}
        timeZone={workspace?.workspace.timeZone ?? "UTC"}
        currency={{
          displayCurrency: workspace?.workspace.displayCurrency ?? null,
          convertible: conversion.enabled ? conversion.currencies : [],
        }}
        can={{
          create,
          edit: can(role, "dashboards:update"),
          remove,
          createReason,
          removeReason: roleReason(role, "dashboards:delete", {
            viewer: viewerHint("text"),
            other: t("cannotDelete"),
          }),
        }}
      />
    </Page>
  );
}
