import type { Metadata } from "next";

import { can } from "@netrics/domain";

import { RouteNoAccess } from "@/components/page/route-states";
import { readDeveloperTemplateOptions } from "@/lib/api";
import { templatesHref } from "@/lib/build-links";
import { getT } from "@/lib/i18n/server";
import { requireMembership } from "@/lib/membership";

import { DeveloperInstallWizard } from "./install-wizard";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("developerInstall");
  return { title: `${t("title")} · netrics` };
}

/**
 * Install the Developer Portfolio (#876; stage 3, plan Task 23): the
 * install wizard (install-wizard.tsx). Its installs are listed on the
 * Templates index. A role that may not install (what the install
 * endpoint checks: dashboards:create, data:edit, data:publish) gets the
 * no-access state with the way back to Templates.
 */
export default async function DeveloperTemplatePage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { forwarded, membership } = await requireMembership(workspaceId);
  const role = membership.role;
  if (
    !can(role, "dashboards:create") ||
    !can(role, "data:edit") ||
    !can(role, "data:publish")
  )
    return <RouteNoAccess backHref={templatesHref(workspaceId)} role={role} />;
  // A read that fails is read again on the client, with Try again.
  const options = await readDeveloperTemplateOptions(
    forwarded,
    workspaceId,
  ).catch(() => null);
  return (
    <DeveloperInstallWizard
      workspaceId={workspaceId}
      options={options}
      projectId={membership.activeProjectId}
      canAddSource={can(role, "connections:create")}
      canFixSources={can(role, "connections:update")}
    />
  );
}
