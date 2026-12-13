import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { can } from "@netrics/domain";

import { CustomApiBuilder } from "@/components/custom-api/builder";
import { BuilderOAuthOutcome } from "@/components/custom-api/oauth-outcome";
import { DataRouteNoAccess } from "@/components/data-area/route-states";
import {
  getCustomApiDefinitionDraft,
  listProjects,
  listWorkspaces,
} from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { getT } from "@/lib/i18n/server";
import { parseOAuthOutcome } from "@/lib/oauth-connection";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("customApi.title");
  return { title: `${t("new")} · netrics` };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The builder for a new custom API (#807, plan Task 21): a wizard page of
 * its own (WizardFrame, straight in the shell's scroll container), its
 * step in `?step=`, `?draft=` keeping its test login, `?resume=` the saved
 * draft it continues (#1188; for one finished since, the custom API's own
 * page). A role that may not build one gets the no-access state.
 */
export default async function NewCustomApiPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { workspaceId } = await params;
  const query = await searchParams;
  const { forwarded } = await requireSession();
  const { workspaces } = await listWorkspaces(forwarded);
  const membership = workspaces.find((w) => w.id === workspaceId);
  if (!membership) notFound();
  if (!can(membership.role, "connections:create"))
    return (
      <DataRouteNoAccess
        backHref={workspacePath(workspaceId, "custom-apis")}
        role={membership.role}
      />
    );
  const resume =
    typeof query.resume === "string" && UUID.test(query.resume)
      ? query.resume
      : null;
  const [{ projects }, saved] = await Promise.all([
    listProjects(forwarded, workspaceId),
    resume ? getCustomApiDefinitionDraft(forwarded, workspaceId, resume) : null,
  ]);
  // Finished since (or never a draft): its own page, which knows.
  if (resume && !saved)
    redirect(workspacePath(workspaceId, `custom-apis/${resume}`));
  const draftId =
    typeof query.draft === "string" && UUID.test(query.draft)
      ? query.draft
      : null;
  return (
    <CustomApiBuilder
      workspaceId={workspaceId}
      canEdit
      projects={projects}
      draftId={draftId}
      savedDraft={saved?.draft ?? null}
      step={typeof query.step === "string" ? query.step : null}
      banner={<BuilderOAuthOutcome outcome={parseOAuthOutcome(query.oauth)} />}
    />
  );
}
