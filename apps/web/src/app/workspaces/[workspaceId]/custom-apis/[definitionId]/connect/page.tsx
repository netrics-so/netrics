import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";
import { Breadcrumb, PageHeader } from "@netrics/ui/components/page-header";

import { DataRouteNoAccess } from "@/components/data-area/route-states";
import {
  getCustomApiDefinition,
  listProjects,
  listWorkspaces,
} from "@/lib/api";
import { getT } from "@/lib/i18n/server";
import { requireSession } from "@/lib/session";

import { ConnectBody } from "./connect-body";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("customApi.menu");
  return { title: `${t("connect")} · netrics` };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Connect an existing custom API (#807, plan Task 20): a full-width page
 * with its header (back to the custom API) and the form in a readable
 * column. Needs connections:create: any other role gets the no-access
 * state, which says who can grant it. An archived custom API takes no
 * new connections: not found.
 */
export default async function ConnectCustomApiPage({
  params,
}: {
  params: Promise<{ workspaceId: string; definitionId: string }>;
}) {
  const { workspaceId, definitionId } = await params;
  if (!UUID.test(definitionId)) notFound();
  const { forwarded } = await requireSession();
  const { workspaces } = await listWorkspaces(forwarded);
  const membership = workspaces.find((w) => w.id === workspaceId);
  if (!membership) notFound();
  const definitionPath = `/workspaces/${workspaceId}/custom-apis/${definitionId}`;
  if (!can(membership.role, "connections:create"))
    return (
      <DataRouteNoAccess backHref={definitionPath} role={membership.role} />
    );
  const [response, { projects }, t] = await Promise.all([
    getCustomApiDefinition(forwarded, workspaceId, definitionId),
    listProjects(forwarded, workspaceId),
    getT("customApi"),
  ]);
  if (!response || response.definition.archivedAt !== null) notFound();
  const { definition } = response;
  return (
    <Page width="full">
      <PageHeader
        breadcrumb={
          <Breadcrumb
            label={t("detail.breadcrumbLabel")}
            items={[
              <Link key="list" href={`/workspaces/${workspaceId}/custom-apis`}>
                {t("list.title")}
              </Link>,
              <Link key="definition" href={definitionPath}>
                {definition.name}
              </Link>,
            ]}
          />
        }
        title={t("connect.title", { name: definition.name })}
        description={t("connect.description")}
      />
      <ConnectBody
        workspaceId={workspaceId}
        definition={definition}
        projects={projects}
        {...(response.minRefreshMinutes !== undefined
          ? { minRefreshMinutes: response.minRefreshMinutes }
          : {})}
      />
    </Page>
  );
}
