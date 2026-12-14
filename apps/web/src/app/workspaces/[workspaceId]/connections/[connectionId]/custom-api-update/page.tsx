import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import { Breadcrumb, PageHeader } from "@netrics/ui/components/page-header";
import { PageState } from "@netrics/ui/components/page-state";

import { ConnectionUpdateReview } from "@/components/custom-api/connection-update-review";
import {
  getConnection,
  getCustomApiConnectionUpdate,
  getCustomApiDefinition,
  getCustomApiDefinitionVersion,
} from "@/lib/api";
import { getT } from "@/lib/i18n/server";
import { requireSession } from "@/lib/session";
import { requireRouteAccess } from "@/lib/route-access";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("customApi.update");
  return { title: `${t("review")} · netrics` };
}

/**
 * The review of a custom API connection's definition update (#808; plan
 * Task 18): a full-width page whose header leads back to the source
 * (Sources / the source), then the changes, what must be decided and the
 * one primary action, "Update connection" (ConnectionUpdateReview).
 * Offered, never applied by itself: a role that may not update sources
 * gets the no-access state; without an offer the page says so and leads
 * back.
 */
export default async function CustomApiUpdatePage({
  params,
}: {
  params: Promise<{ workspaceId: string; connectionId: string }>;
}) {
  const { workspaceId, connectionId } = await params;
  const { forwarded } = await requireSession();
  const [t, page, items] = await Promise.all([
    getT("customApi.update"),
    getT("sources.connectionPage"),
    getT("shell.items"),
  ]);
  const back = `/workspaces/${workspaceId}/connections/${connectionId}`;
  // A non-member and a connection that is not a custom API's are not
  // found, before the role is asked.
  const [access, detail] = await Promise.all([
    requireRouteAccess(workspaceId, "connections:update", back),
    getConnection(forwarded, workspaceId, connectionId),
  ]);
  if (!detail?.connection.customApi) notFound();
  const { connection } = detail;
  if (!access.allowed) return access.noAccess;
  const plan = await getCustomApiConnectionUpdate(
    forwarded,
    workspaceId,
    connectionId,
  );
  const [current, pinned] = plan
    ? await Promise.all([
        getCustomApiDefinition(forwarded, workspaceId, plan.definitionId),
        getCustomApiDefinitionVersion(
          forwarded,
          workspaceId,
          plan.definitionId,
          plan.fromVersion.version,
        ),
      ])
    : [null, null];
  return (
    <Page width="full">
      <PageHeader
        breadcrumb={
          <Breadcrumb
            label={page("breadcrumbLabel")}
            items={[
              <Link key="sources" href={`/workspaces/${workspaceId}/sources`}>
                {items("sources")}
              </Link>,
              <Link key="source" href={back}>
                {connection.name}
              </Link>,
            ]}
          />
        }
        title={t("title", { name: connection.name })}
        {...(plan
          ? {
              description: t("fromTo", {
                from: plan.fromVersion.version,
                to: plan.toVersion.version,
              }),
            }
          : {})}
      />
      {plan && current ? (
        <ConnectionUpdateReview
          workspaceId={workspaceId}
          connectionId={connectionId}
          initialPlan={plan}
          streamNames={Object.fromEntries(
            [
              ...(pinned?.document.streams ?? []),
              ...current.definition.document.streams,
            ].map((stream) => [stream.key, stream.name]),
          )}
          environments={current.definition.document.environments}
          variables={current.definition.document.variables}
        />
      ) : (
        <PageState
          kind="not-found"
          headingLevel={2}
          title={t("noneTitle")}
          description={t("noneDescription")}
          action={
            <Button icon="chevron-left" asChild>
              <Link href={back}>{t("back")}</Link>
            </Button>
          }
        />
      )}
    </Page>
  );
}
