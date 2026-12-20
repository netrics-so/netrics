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

import { StoreUpdateReview } from "../../../stores/updates/[requestId]/store-update-review";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("storeUpdate");
  return { title: `${t("review")} · netrics` };
}

/**
 * An update of a Developer Portfolio install (#876), reviewed, applied,
 * copied and swapped like an App Portfolio update (11E), in the same
 * frame. It has no app scope to change.
 */
export default async function DeveloperUpdatePage({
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
    listStoreTemplateInstalls(forwarded, workspaceId, "developer"),
    can(role, "devices:view")
      ? listDevices(forwarded, workspaceId).then(({ devices }) => devices)
      : null,
    listDashboards(forwarded, workspaceId, { archived: "include" }),
  ]);
  const found = installs.find((entry) => entry.requestId === requestId);
  if (!found) notFound();
  const install = { ...found, template: "developer" as const };
  return (
    <StoreUpdateReview
      workspaceId={workspaceId}
      install={install}
      template="developer"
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
    />
  );
}
