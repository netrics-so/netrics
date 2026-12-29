import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { can } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import { PageState } from "@netrics/ui/components/page-state";

import { EntryUnavailable } from "@/components/entry/entry-unavailable";
import { listDashboards, listProjects, listWorkspaces } from "@/lib/api";
import { forwardedHeaders } from "@/lib/api-fetch";
import { approveQuery } from "@/lib/device-platform";
import { getT } from "@/lib/i18n/server";
import { pickableDashboards } from "@/lib/project-pickers";
import { projectScope } from "@/lib/project-scope";
import { readSession } from "@/lib/session";

import { ApprovePairing, type PairableWorkspace } from "./approve-pairing";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("devices.pairing.approve");
  return { title: t("pageTitle") };
}

interface ApproveDevicePageProps {
  searchParams: Promise<{
    code?: string | string[];
    workspace?: string | string[];
    dashboard?: string | string[];
  }>;
}

/**
 * Where a TV's QR code lands (ADR 0010; spec "Pair a screen"): `?code=`,
 * on the hosted service through netrics.tv/<CODE> (src/proxy.ts); a link
 * may also name the workspace and dashboard to start on
 * (`?workspace=&dashboard=`, #835). Pairing from Screens is the flyout
 * there.
 *
 * - Signed out: sign-in first, then back here with the same query
 *   (`here`), so the code survives the round trip. The session cannot be
 *   checked (the API cannot be reached): "netrics cannot be reached" and
 *   "Try again" on `here`, never sign-in (#1500).
 * - The workspaces where the person may pair (`devices:manage`), each with
 *   its active project's and unassigned dashboards (#573); the Workspace
 *   select shows when there is more than one. Nowhere: the no-access
 *   state, which says who can pair.
 * - The form in a Card in the slim layout's 720 px column, ending on a
 *   done state (Open Screens of that workspace, Pair another).
 *
 * The code is read from the URL the QR code opened and shown in its field;
 * it is never written anywhere else, and once paired it leaves the URL.
 */
export default async function ApproveDevicePage({
  searchParams,
}: ApproveDevicePageProps) {
  const {
    code,
    workspace: wantedWorkspace,
    dashboard: wantedDashboard,
    here,
  } = approveQuery(await searchParams);

  const forwarded = forwardedHeaders(await headers());
  // Only a real "no session" leads to sign in; an API that cannot be
  // asked says so on this address, with "Try again" there: code and
  // cookie kept (#1500).
  const session = await readSession(forwarded);
  if (session.state === "unknown") return <EntryUnavailable retryHref={here} />;
  if (session.state === "signed-out") {
    redirect(`/login?next=${encodeURIComponent(here)}`);
  }

  const { workspaces } = await listWorkspaces(forwarded);
  const manageable = workspaces.filter((workspace) =>
    can(workspace.role, "devices:manage"),
  );
  // Each workspace offers its active project's and unassigned dashboards,
  // never those of archived projects (#573).
  const pairable: PairableWorkspace[] = await Promise.all(
    manageable.map(async (workspace) => {
      const [{ dashboards }, { projects }] = await Promise.all([
        listDashboards(forwarded, workspace.id),
        listProjects(forwarded, workspace.id),
      ]);
      return {
        id: workspace.id,
        name: workspace.name,
        dashboards: pickableDashboards(
          dashboards,
          projectScope(workspace.activeProjectId, projects),
          null,
        ).map((dashboard) => ({ id: dashboard.id, name: dashboard.name })),
      };
    }),
  );

  const t = await getT("devices.pairing.approve");
  if (pairable.length === 0)
    return (
      <PageState
        kind="no-access"
        title={t("noAccessTitle")}
        description={t("noAccessDescription")}
        action={
          <Button icon="chevron-left" asChild>
            <Link href="/">{t("back")}</Link>
          </Button>
        }
      />
    );

  return (
    <Page>
      <ApprovePairing
        initialCode={code}
        workspaces={pairable}
        initialWorkspaceId={wantedWorkspace || undefined}
        initialDashboardId={wantedDashboard || undefined}
      />
    </Page>
  );
}
