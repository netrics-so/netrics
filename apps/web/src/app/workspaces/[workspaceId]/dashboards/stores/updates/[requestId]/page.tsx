import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { can } from "@netrics/domain";

// The steps after Review still render legacy classes until Task 28.
import "@/app/styles/dashboards.css";
import { RouteNoAccess } from "@/components/page/route-states";
import {
  listDashboards,
  listDevices,
  listStoreTemplateInstalls,
} from "@/lib/api";
import { dashboardsHref } from "@/lib/build-links";
import { getT } from "@/lib/i18n/server";
import { requireMembership } from "@/lib/membership";
import { storeScopePath } from "@/lib/store-updates";

import { StoreUpdateReview } from "./store-update-review";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("storeUpdate");
  return { title: `${t("review")} · netrics` };
}

/**
 * A store-template update of one install (11E): review and apply it as
 * data drafts, then publish, copy, compare and swap. Applying needs
 * data:edit and dashboards:create (else the no-access state); the copy
 * and swap buttons check their own capabilities.
 */
export default async function StoreUpdatePage({
  params,
}: {
  params: Promise<{ workspaceId: string; requestId: string }>;
}) {
  const { workspaceId, requestId } = await params;
  const { forwarded, membership } = await requireMembership(workspaceId);
  const role = membership.role;
  if (!can(role, "data:edit") || !can(role, "dashboards:create"))
    return <RouteNoAccess backHref={dashboardsHref(workspaceId)} role={role} />;
  const [{ installs }, devices, { dashboards }] = await Promise.all([
    listStoreTemplateInstalls(forwarded, workspaceId),
    can(role, "devices:view")
      ? listDevices(forwarded, workspaceId).then(({ devices }) => devices)
      : null,
    listDashboards(forwarded, workspaceId, { archived: "include" }),
  ]);
  const install = installs.find((entry) => entry.requestId === requestId);
  if (!install) notFound();
  return (
    <StoreUpdateReview
      workspaceId={workspaceId}
      install={install}
      screens={
        devices?.map(({ id, name, dashboardId, revokedAt }) => ({
          id,
          name,
          dashboardId,
          revokedAt,
        })) ?? null
      }
      dashboardNames={Object.fromEntries(
        dashboards.map((dashboard) => [dashboard.id, dashboard.name]),
      )}
      canCopy={can(role, "dashboards:create")}
      canSwap={can(role, "dashboards:update") && can(role, "devices:manage")}
      canPublish={can(role, "data:publish")}
      // The roles the dashboard page shows the link to (checked above).
      changeAppsHref={
        install.error === null ? storeScopePath(workspaceId, requestId) : null
      }
    />
  );
}
