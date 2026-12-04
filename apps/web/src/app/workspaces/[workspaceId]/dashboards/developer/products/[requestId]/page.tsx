import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { can } from "@netrics/domain";

import {
  listStoreTemplateInstalls,
  listWorkspaces,
  readDeveloperProducts,
} from "@/lib/api";
import { getT } from "@/lib/i18n/server";
import { requireSession } from "@/lib/session";

import { DeveloperProductsView } from "./developer-products";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("developerProducts");
  return { title: `${t("title")} · netrics` };
}

/** A Developer Portfolio install's products and adding one (#879). */
export default async function DeveloperProductsPage({
  params,
}: {
  params: Promise<{ workspaceId: string; requestId: string }>;
}) {
  const { workspaceId, requestId } = await params;
  const { forwarded } = await requireSession();
  const { workspaces } = await listWorkspaces(forwarded);
  const membership = workspaces.find((w) => w.id === workspaceId);
  if (!membership) notFound();
  const role = membership.role;
  const t = await getT("developerProducts");
  const back = (
    <Link href={`/workspaces/${workspaceId}/dashboards`}>{t("back")}</Link>
  );
  if (
    !can(role, "data:edit") ||
    !can(role, "data:publish") ||
    !can(role, "dashboards:create")
  )
    return (
      <div className="area-page store-template-page">
        <header className="page-header">
          <div>
            <h1>{t("title")}</h1>
          </div>
          {back}
        </header>
        <p className="notice">{t("roleCannot")}</p>
      </div>
    );
  const [{ installs }, stores] = await Promise.all([
    listStoreTemplateInstalls(forwarded, workspaceId, "developer"),
    listStoreTemplateInstalls(forwarded, workspaceId),
  ]);
  const install = installs.find((entry) => entry.requestId === requestId);
  if (!install) notFound();
  const products = await readDeveloperProducts(
    forwarded,
    workspaceId,
    requestId,
  );
  return (
    <div className="area-page store-template-page">
      <header className="page-header">
        <div>
          <h1>{t("titleNamed", { name: install.name })}</h1>
          <p className="page-meta">{t("subtitle")}</p>
        </div>
        {back}
      </header>
      <DeveloperProductsView
        workspaceId={workspaceId}
        install={{ requestId, name: install.name }}
        initial={products}
        storeInstalls={stores.installs.map(({ requestId, name }) => ({
          requestId,
          name,
        }))}
        canSwap={can(role, "dashboards:update") && can(role, "devices:manage")}
        canCreateProject={can(role, "projects:create")}
        canRename={can(role, "projects:rename")}
      />
    </div>
  );
}
