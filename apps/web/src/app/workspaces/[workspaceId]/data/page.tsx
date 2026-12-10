import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { can } from "@netrics/domain";

import { DataRouteNoAccess } from "@/components/data-area/route-states";
import { DataWorkspace } from "@/components/data/data-workspace";
import { editorFromQuery, isUuid } from "@/components/data/editor-param";
import type { OpenRecord } from "@/components/data/use-data-editor";
import { listConnections, listProjects, listWorkspaces } from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { getModel, getPreparation } from "@/lib/data-api";
import { loadDataLists } from "@/lib/data-lists";
import { getT } from "@/lib/i18n/server";
import { SPLIT_COOKIE } from "@/lib/preference-cookies";
import { parseSplit } from "@/lib/preferences";
import { projectScope } from "@/lib/project-scope";
import { requireSession } from "@/lib/session";

// The editors (preparation, model, reference table) are still the legacy
// markup until stage 2, Tasks 26–32.
import "@/app/styles/data.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("data");
  return { title: t("title") + " · netrics" };
}

/** The search parameters as URLSearchParams (a repeated one: its first). */
function queryOf(
  values: Record<string, string | string[] | undefined>,
): URLSearchParams {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first !== undefined) query.set(name, first);
  }
  return query;
}

/**
 * Data & measures (spec "List page", plan Task 24): the active project's
 * tables, preparations and models (#573), and the editor the URL opens
 * (`?model=`, `?preparation=`, `?reference=`; editor-param.ts). A role
 * without data:edit gets the no-access state.
 */
export default async function DataPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { workspaceId } = await params;
  const query = queryOf(await searchParams);
  const { forwarded } = await requireSession();
  const { workspaces } = await listWorkspaces(forwarded);
  const membership = workspaces.find((w) => w.id === workspaceId);
  if (!membership) notFound();
  if (!can(membership.role, "data:edit"))
    return (
      <DataRouteNoAccess
        backHref={workspacePath(workspaceId)}
        role={membership.role}
      />
    );
  // The editors' pane split, remembered per browser (EditorFrame).
  const split = parseSplit((await cookies()).get(SPLIT_COOKIE)?.value);
  // Lists follow the active project (#573); the server reads an archived
  // one back as null ("All projects").
  const [{ projects }, lists, { connections }] = await Promise.all([
    listProjects(forwarded, workspaceId),
    loadDataLists(
      workspaceId,
      projectScope(membership.activeProjectId, []),
      forwarded,
    ),
    // Every connection's name, for the tables' Source column.
    listConnections(forwarded, workspaceId),
  ]);
  // ?model=<id> opens that model, e.g. from the Studio to publish it
  // (#508), also when it is in another project than the active one: it
  // opens without joining the list (#573). The same for a preparation
  // (a store-template update links to its drafts).
  const editor = editorFromQuery(query);
  let openRecord: OpenRecord | null = null;
  if (
    (editor?.kind === "model" || editor?.kind === "preparation") &&
    isUuid(editor.id)
  ) {
    const { kind, id } = editor;
    const listed =
      kind === "model"
        ? lists.data.models.some((model) => model.id === id)
        : lists.data.preparations.some((item) => item.id === id);
    // A failed read of the one item keeps the lists: the page says it
    // failed where the editor would be, with Try again.
    if (!listed)
      openRecord = await (
        kind === "model"
          ? getModel(workspaceId, id, forwarded).then((record) =>
              record ? { kind, record } : null,
            )
          : getPreparation(workspaceId, id, forwarded).then((record) =>
              record ? { kind, record } : null,
            )
      ).catch(() => ({ kind, id, failed: true as const }));
  }
  return (
    <DataWorkspace
      workspaceId={workspaceId}
      initial={lists.data}
      initialPickerSources={lists.pickerSources}
      projects={projects.map(({ id, name, archivedAt }) => ({
        id,
        name,
        archivedAt,
      }))}
      activeProjectId={membership.activeProjectId}
      canDelete={can(membership.role, "data:delete")}
      openRecord={openRecord}
      connectionNames={Object.fromEntries(
        connections.map((connection) => [connection.id, connection.name]),
      )}
      split={split}
    />
  );
}
