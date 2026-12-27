import type { Metadata } from "next";
import { redirect } from "next/navigation";

import type { Project } from "@netrics/contracts";
import { can } from "@netrics/domain";

import {
  NewConnectionWizard,
  type WizardConnection,
} from "./new-connection-wizard";
import {
  getConnection,
  listConnections,
  listConnectors,
  listCustomApiDefinitions,
  listProjects,
} from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { getT } from "@/lib/i18n/server";
import { projectFact, type ProjectList } from "@/lib/project-scope";
import { connectorStandings } from "@/lib/sources";
import { requireRouteAccess } from "@/lib/route-access";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("sources.addSource");
  return { title: t("pageTitle") };
}

interface NewConnectionPageProps {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Add source (plan Task 19): the wizard of four steps in the URL
 * (new-connection-wizard.tsx, wizard-steps.ts). The page loads what the
 * steps need: the connectors with how each stands in the workspace, the
 * custom APIs' count, and the connection `?connection=` names (back from
 * the provider's sign-in, pending: pick; created: done). A finished
 * connection without `step=done` goes to its page, as it always did. A
 * role without connections:create gets the no-access state, which says
 * who can grant it.
 */
export default async function NewConnectionPage({
  params,
  searchParams,
}: NewConnectionPageProps) {
  const { workspaceId } = await params;
  const query = await searchParams;
  const access = await requireRouteAccess(
    workspaceId,
    "connections:create",
    workspacePath(workspaceId, "sources"),
  );
  if (!access.allowed) return access.noAccess;
  const { forwarded, membership } = access;
  const role = membership.role;

  // As the browser reads `?connection=` (the first one).
  const asked =
    (Array.isArray(query.connection)
      ? query.connection[0]
      : query.connection) ?? null;
  const connectionParam = asked !== null && UUID.test(asked) ? asked : null;
  const [{ connectors }, { connections }, definitions, detail, projects] =
    await Promise.all([
      listConnectors(forwarded),
      listConnections(forwarded, workspaceId),
      listCustomApiDefinitions(forwarded, workspaceId).catch(() => ({
        definitions: [],
      })),
      connectionParam
        ? getConnection(forwarded, workspaceId, connectionParam)
        : Promise.resolve(null),
      // For the Done step's project name only: a failed read leaves it
      // unknown (null), never "No project" (#1458).
      connectionParam
        ? listProjects(forwarded, workspaceId).then(
            (read): ProjectList<Project> => read.projects,
            (): ProjectList<Project> => null,
          )
        : null,
    ]);

  let connection: WizardConnection | null = null;
  if (detail) {
    // Set up already: its page, unless the wizard just made it (done).
    if (!detail.connection.setupPending && query.step !== "done")
      redirect(
        `/workspaces/${workspaceId}/connections/${detail.connection.id}`,
      );
    connection = {
      connection: detail.connection,
      project: projectFact(detail.connection.projectId, projects),
      canUpdate: can(role, "connections:update"),
    };
  }

  return (
    <NewConnectionWizard
      workspaceId={workspaceId}
      connectors={connectors}
      standings={connectorStandings(connections)}
      projectId={membership.activeProjectId}
      customApiDefinitionCount={definitions.definitions.length}
      connection={connection}
      connectionAsked={asked}
    />
  );
}
