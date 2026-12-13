import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";

import { DefinitionConnections } from "@/components/custom-api/definition-connections";
import { BuilderOAuthOutcome } from "@/components/custom-api/oauth-outcome";
import { CustomApiSummary } from "@/components/custom-api/summary";
import { VersionHistory } from "@/components/custom-api/version-history";
import { HashRedirect } from "@/components/data-area/hash-redirect";
import { RouteTabs } from "@/components/data-area/route-tabs";
import { DataRouteNoAccess } from "@/components/data-area/route-states";
import { tabFromParam } from "@/components/data-area/tab-param";
import {
  getCustomApiDefinition,
  listConnections,
  listCustomApiDefinitionConnections,
  listCustomApiVersions,
  listProjects,
  listWorkspaces,
} from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { displayHealth } from "@/lib/connection-health";
import { getT } from "@/lib/i18n/server";
import { parseOAuthOutcome } from "@/lib/oauth-connection";
import { requireSession } from "@/lib/session";

import { BuilderTab } from "./builder-tab";
import { DefinitionHeader } from "./definition-header";
import {
  DEFAULT_DEFINITION_TAB,
  DEFINITION_TABS,
  definitionAnchorRedirects,
  definitionTabHref,
} from "./definition-tabs";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The definition, loaded once per request for the metadata and the page
 * (React cache, keyed by the ids).
 */
const loadDefinition = cache(
  async (workspaceId: string, definitionId: string) => {
    const { forwarded } = await requireSession();
    return getCustomApiDefinition(forwarded, workspaceId, definitionId);
  },
);

interface DefinitionPageProps {
  params: Promise<{ workspaceId: string; definitionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({
  params,
}: DefinitionPageProps): Promise<Metadata> {
  const { workspaceId, definitionId } = await params;
  const t = await getT("customApi.list");
  if (!UUID.test(definitionId)) return { title: `${t("title")} · netrics` };
  const response = await loadDefinition(workspaceId, definitionId).catch(
    () => null,
  );
  return {
    title: `${response?.definition.name ?? t("title")} · netrics`,
  };
}

/**
 * A saved custom API (#807, plan Task 20, spec "Detail page"): the header
 * (back to Custom APIs, name, version, Connect and a menu), then three
 * tabs that are URLs: Builder (default; `?tab=` unknown shows it),
 * Connections and History. Only the shown tab's data is loaded. The
 * builder is for members who may change the custom API
 * (`connections:update` and `connections:create`) while it is not
 * archived; everyone else sees its read-only summary there. The old
 * `#custom-api-history` anchor opens History.
 *
 * A definition this member cannot see (another workspace's, an id typed
 * by hand) is not found; a role that may not view sources gets the
 * no-access state.
 */
export default async function CustomApiPage({
  params,
  searchParams,
}: DefinitionPageProps) {
  const { workspaceId, definitionId } = await params;
  const query = await searchParams;
  if (!UUID.test(definitionId)) notFound();
  const { forwarded } = await requireSession();
  const { workspaces } = await listWorkspaces(forwarded);
  const membership = workspaces.find((w) => w.id === workspaceId);
  if (!membership) notFound();
  const role = membership.role;
  if (!can(role, "connections:view"))
    return (
      <DataRouteNoAccess
        backHref={workspacePath(workspaceId, "custom-apis")}
        role={role}
      />
    );
  const response = await loadDefinition(workspaceId, definitionId);
  if (!response) notFound();
  const { definition } = response;
  const access = {
    canCreate: can(role, "connections:create"),
    canUpdate: can(role, "connections:update"),
  };
  const archived = definition.archivedAt !== null;
  const canEdit = access.canCreate && access.canUpdate && !archived;
  const tab = tabFromParam(query.tab, DEFINITION_TABS, DEFAULT_DEFINITION_TAB);
  const basePath = `/workspaces/${workspaceId}/custom-apis/${definition.id}`;
  const t = await getT("customApi");
  const tabLabel = (each: (typeof DEFINITION_TABS)[number]) =>
    each === "builder" && !canEdit
      ? t("detail.tabs.summary")
      : t(`detail.tabs.${each}`);

  let content;
  if (tab === "builder") {
    if (canEdit) {
      const { projects } = await listProjects(forwarded, workspaceId);
      const draftId =
        typeof query.draft === "string" && UUID.test(query.draft)
          ? query.draft
          : null;
      content = (
        <BuilderTab
          workspaceId={workspaceId}
          definition={definition}
          projects={projects}
          draftId={draftId}
          step={typeof query.step === "string" ? query.step : null}
          banner={
            <BuilderOAuthOutcome outcome={parseOAuthOutcome(query.oauth)} />
          }
        />
      );
    } else {
      content = <CustomApiSummary definition={definition} />;
    }
  } else if (tab === "connections") {
    const [{ connections }, all] = await Promise.all([
      listCustomApiDefinitionConnections(forwarded, workspaceId, definition.id),
      listConnections(forwarded, workspaceId),
    ]);
    // Status and last sync from the workspace's connections until the
    // definition's endpoint returns them (#1161).
    const byId = new Map(all.connections.map((each) => [each.id, each]));
    content = (
      <DefinitionConnections
        workspaceId={workspaceId}
        connectorName={definition.name}
        canUpdate={access.canUpdate}
        connectHref={
          access.canCreate && !archived ? `${basePath}/connect` : null
        }
        connections={connections.map((connection) => {
          const detail = byId.get(connection.id);
          return {
            id: connection.id,
            name: connection.name,
            version: connection.version,
            updateAvailable: connection.updateAvailable,
            setupPending: detail?.setupPending ?? false,
            // As every admin page says it (#1193): one failed sync.
            health: detail ? displayHealth(detail.state) : "pending",
            lastSuccessAt: detail?.state.lastSuccessAt ?? null,
            rateLimitedUntil: detail?.state.rateLimitedUntil ?? null,
          };
        })}
      />
    );
  } else {
    const [history, reasons] = await Promise.all([
      listCustomApiVersions(forwarded, workspaceId, definition.id),
      getT("customApi.reasons"),
    ]);
    content = (
      <VersionHistory
        // A restore makes a new version: the list starts over.
        key={definition.currentVersion}
        workspaceId={workspaceId}
        definitionId={definition.id}
        currentVersion={definition.currentVersion}
        restoreReason={
          !(access.canCreate && access.canUpdate)
            ? reasons("cannotUpdate")
            : archived
              ? reasons("archivedVersion")
              : null
        }
        initial={history}
      />
    );
  }

  return (
    <Page width="full">
      <HashRedirect map={definitionAnchorRedirects(basePath, tab)} keepQuery />
      <DefinitionHeader
        workspaceId={workspaceId}
        definition={{
          id: definition.id,
          name: definition.name,
          currentVersion: definition.currentVersion,
          archivedAt: definition.archivedAt,
        }}
        connectionCount={definition.connectionCount}
        access={access}
      />
      <RouteTabs
        label={t("detail.tabsLabel")}
        current={tab}
        tabs={DEFINITION_TABS.map((each) => ({
          tab: each,
          label: tabLabel(each),
          href: definitionTabHref(basePath, each),
          loading: t("detail.tabLoading", { tab: tabLabel(each) }),
        }))}
      />
      {content}
    </Page>
  );
}
