import type { Metadata } from "next";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";

import { RouteNoAccess, RouteNotFound } from "@/components/page/route-states";
import { listStoreTemplateInstalls, readDeveloperProducts } from "@/lib/api";
import { templatesHref } from "@/lib/build-links";
import { getT } from "@/lib/i18n/server";
import { requireMembership } from "@/lib/membership";

import { ProductsList } from "./products-table";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("developerProducts");
  return { title: `${t("title")} · netrics` };
}

/**
 * A Developer Portfolio install's products (#879; stage 3, plan Task 25):
 * the list page (products-table.tsx). Reached from the Templates index's
 * Installed row and the install wizard's "Add products". A role that may
 * not change products (what the products endpoints and the updates they
 * run check: data:edit, data:publish, dashboards:create) gets the
 * no-access state with the way back to Templates; an install that does
 * not exist, the not-found state.
 */
export default async function DeveloperProductsPage({
  params,
}: {
  params: Promise<{ workspaceId: string; requestId: string }>;
}) {
  const { workspaceId, requestId } = await params;
  const { forwarded, membership } = await requireMembership(workspaceId);
  const role = membership.role;
  const back = templatesHref(workspaceId);
  if (
    !can(role, "data:edit") ||
    !can(role, "data:publish") ||
    !can(role, "dashboards:create")
  )
    return <RouteNoAccess backHref={back} role={role} />;
  const [{ installs }, stores] = await Promise.all([
    listStoreTemplateInstalls(forwarded, workspaceId, "developer"),
    listStoreTemplateInstalls(forwarded, workspaceId),
  ]);
  const install = installs.find((entry) => entry.requestId === requestId);
  if (!install) return <RouteNotFound backHref={back} />;
  const [products, t] = await Promise.all([
    readDeveloperProducts(forwarded, workspaceId, requestId),
    getT("developerProducts"),
  ]);
  const rename = can(role, "projects:rename");
  return (
    <Page width="full">
      <ProductsList
        workspaceId={workspaceId}
        install={{ requestId, name: install.name }}
        initial={products}
        storeInstalls={stores.installs.map(({ requestId, name }) => ({
          requestId,
          name,
        }))}
        can={{
          change: true,
          changeReason: null,
          rename,
          renameReason: rename ? null : t("cannotRename"),
          createProject: can(role, "projects:create"),
          swap: can(role, "dashboards:update") && can(role, "devices:manage"),
        }}
      />
    </Page>
  );
}
