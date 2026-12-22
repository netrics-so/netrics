import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";

import { getMe, listInvitations, listMembers } from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { getT } from "@/lib/i18n/server";
import { requireRouteAccess } from "@/lib/route-access";

import { TeamInvitations } from "./invitations-table";
import { TeamMembers } from "./members-table";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("workspace.team");
  return { title: t("metaTitle") };
}

interface TeamPageProps {
  params: Promise<{ workspaceId: string }>;
}

/**
 * The Team page (spec "Team", #302): who has access with which role, and
 * the way to give, change and take it. Every member may open it
 * (`members:view`); what each may do is the client's (TeamMembers, from
 * lib/team), and the server decides again on every request. Below the
 * members, for a
 * role that may invite, the open invitations (TeamInvitations), which
 * also holds the invite flyout (`?invite=1`).
 */
export default async function TeamPage({ params }: TeamPageProps) {
  const { workspaceId } = await params;
  const access = await requireRouteAccess(
    workspaceId,
    "members:view",
    workspacePath(workspaceId),
  );
  if (!access.allowed) return access.noAccess;
  const { forwarded, membership } = access;
  const role = membership.role;
  const canAdd = can(role, "members:add");
  const [me, { members }, { invitations }] = await Promise.all([
    getMe(forwarded),
    listMembers(forwarded, workspaceId),
    canAdd
      ? listInvitations(forwarded, workspaceId)
      : Promise.resolve({ invitations: [] }),
  ]);
  if (!me) notFound();

  return (
    <Page width="full">
      <TeamMembers
        workspaceId={workspaceId}
        workspaceName={membership.name}
        members={members}
        invitations={canAdd ? invitations.length : null}
        actor={{ userId: me.user.id, role }}
      />
      <TeamInvitations
        workspaceId={workspaceId}
        workspaceName={membership.name}
        role={role}
        invitations={canAdd ? invitations : null}
        members={members.length}
      />
    </Page>
  );
}
