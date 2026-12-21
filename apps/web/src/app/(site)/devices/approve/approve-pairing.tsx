"use client";

import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { PageHeader } from "@netrics/ui/components/page-header";
import { PageState } from "@netrics/ui/components/page-state";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { PairingForm } from "@/components/build/pairing-form";
import { usePairing } from "@/components/build/use-pairing";
import { useUrlState } from "@/components/page/use-url-state";
import { screensHref } from "@/lib/build-links";
import { initialPairingTarget } from "@/lib/device-platform";
import { useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";

/*
 * /devices/approve's client part (spec "Pair a screen"): the header and
 * the pairing form in a Card, with the Workspace select when the person
 * can pair in more than one. Above Pair screen the form always names the
 * workspace that gets the screen and says to pair only a screen in sight
 * showing this code (device-code phishing). It ends on a success
 * PageState in place of header and form: "{name} is paired", where it
 * went and what the TV does next, "Open Screens" of that workspace and
 * "Pair another" (a new, empty form in the same workspace).
 *
 * The form starts in the workspace and on the dashboard the link asked
 * for, when the person may pair there and the dashboard is offered (#835;
 * connectTvHref), else in the first workspace on its first dashboard;
 * another workspace starts on its first dashboard. Typed work registers a
 * leave guard. The code a TV's QR code brings (and that sign-in carried
 * in `next`) is read once, then taken out of the URL in place as the page
 * loads: it is in the address bar only until then, and Back or a reload
 * never offer or send it again.
 */

export type PairableWorkspace = {
  id: string;
  name: string;
  dashboards: Array<{ id: string; name: string }>;
};

type Done = {
  workspaceId: string;
  workspaceName: string;
  name: string;
  /** The dashboard's name; null for "No dashboard". */
  dashboard: string | null;
};

export function ApprovePairing({
  initialCode,
  workspaces,
  initialWorkspaceId,
  initialDashboardId,
}: {
  initialCode: string;
  workspaces: PairableWorkspace[];
  initialWorkspaceId?: string | undefined;
  initialDashboardId?: string | undefined;
}) {
  const t = useT("devices.pairing.approve");
  const url = useUrlState();
  const [done, setDone] = useState<Done | null>(null);
  /** Each "Pair another" is a new form; the link's code is the first's. */
  const [round, setRound] = useState(0);
  const [workspaceId, setWorkspaceId] = useState(
    () =>
      initialPairingTarget(workspaces, { workspaceId: initialWorkspaceId })
        .workspaceId,
  );
  const openScreens = useRef<HTMLAnchorElement>(null);

  // Read (the form keeps it), then out of the address bar, in place.
  const { shallow } = url;
  const linkCode = url.get("code");
  useEffect(() => {
    if (linkCode !== null) shallow({ code: null }, "replace");
  }, [linkCode, shallow]);

  // The done state takes the focus on its next step: the button that
  // paired is gone with the form.
  useEffect(() => {
    if (done) openScreens.current?.focus();
  }, [done]);

  if (done)
    return (
      <PageState
        kind="success"
        title={t("doneTitle", { name: done.name })}
        description={
          done.dashboard
            ? t("doneText", {
                workspace: done.workspaceName,
                dashboard: done.dashboard,
              })
            : t("doneTextNoDashboard", { workspace: done.workspaceName })
        }
        action={
          <Button asChild>
            <Link ref={openScreens} href={screensHref(done.workspaceId)}>
              {t("openScreens")}
            </Link>
          </Button>
        }
        secondaryAction={
          <Button
            variant="secondary"
            onClick={() => {
              setDone(null);
              setRound((count) => count + 1);
            }}
          >
            {t("pairAnother")}
          </Button>
        }
      />
    );

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <ApproveForm
        key={round}
        // The link's code and dashboard only for the first form.
        initialCode={round === 0 ? initialCode : ""}
        initialDashboardId={round === 0 ? initialDashboardId : undefined}
        focusCode={round > 0}
        workspaces={workspaces}
        workspaceId={workspaceId}
        onWorkspaceChange={setWorkspaceId}
        onPaired={setDone}
      />
    </>
  );
}

function ApproveForm({
  initialCode,
  initialDashboardId,
  focusCode,
  workspaces,
  workspaceId,
  onWorkspaceChange,
  onPaired,
}: {
  initialCode: string;
  initialDashboardId: string | undefined;
  focusCode: boolean;
  workspaces: PairableWorkspace[];
  workspaceId: string;
  onWorkspaceChange: (id: string) => void;
  onPaired: (done: Done) => void;
}) {
  const t = useT("devices.pairing");
  const common = useT("common");
  const formId = `${useId()}pair`;
  const workspace =
    workspaces.find((candidate) => candidate.id === workspaceId) ??
    workspaces[0]!;
  const [start] = useState(() =>
    initialPairingTarget(workspaces, {
      workspaceId,
      dashboardId: initialDashboardId,
    }),
  );
  const pairing = usePairing({
    workspaceId: workspace.id,
    ...(initialCode ? { initialCode } : {}),
    initialDashboardId: start.dashboardId || null,
  });
  const leaveDialog = useLeaveGuard(pairing.dirty, common("leaveUnsaved"), {
    history: true,
  });

  async function submit() {
    const paired = await pairing.submit();
    if (!paired) return;
    const shows = workspace.dashboards.find(
      (dashboard) => dashboard.id === pairing.dashboardId,
    );
    onPaired({
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      name: paired.name,
      dashboard: shows?.name ?? null,
    });
  }

  return (
    // The 720 px column of the form (spec "The pairing landing page"),
    // under the page's header.
    <div className="min-w-0">
      <Card
        className="max-w-180"
        footer={
          <Button type="submit" form={formId} loading={pairing.submitting}>
            {t("pair")}
          </Button>
        }
      >
        <PairingForm
          id={formId}
          pairing={pairing}
          dashboards={workspace.dashboards}
          workspaces={workspaces}
          workspaceId={workspace.id}
          workspaceName={workspace.name}
          onWorkspaceChange={(id) => {
            onWorkspaceChange(id);
            // Another workspace's dashboards: its first one.
            const next = workspaces.find((candidate) => candidate.id === id);
            pairing.setDashboardId(next?.dashboards[0]?.id ?? null);
          }}
          autoFocusCode={focusCode}
          onSubmit={() => void submit()}
        />
        {leaveDialog}
      </Card>
    </div>
  );
}
