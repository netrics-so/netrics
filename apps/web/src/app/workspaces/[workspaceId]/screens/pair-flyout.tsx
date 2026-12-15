"use client";

import { Button } from "@netrics/ui/components/button";
import { Icon } from "@netrics/ui/components/icon";
import { useEffect, useId, useRef, useState } from "react";

import { PairingForm } from "@/components/build/pairing-form";
import { usePairing } from "@/components/build/use-pairing";
import { useConfirmation } from "@/components/confirm-dialog";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { initialPairingTarget } from "@/lib/device-platform";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

/**
 * Pairing a screen from Screens (`?pair=1`, optional `&dashboard=<id>` and
 * `&code=`; spec "Pair a screen"): a GuardedFlyout with the pairing form
 * (Code, Show, Name), Cancel and Pair screen. The workspace is this one.
 *
 * - It opens on the Code field. `initial` fills it (the code and the
 *   dashboard a link brought); a dashboard it cannot offer is the first
 *   one instead.
 * - Pair screen sends once (usePairing). A wrong, expired or used code is
 *   the Code field's error with the focus on it; success says so ("Lobby
 *   left is paired. It shows Sales within a minute."), turns clean and
 *   closes, and `onPaired` lets the page show the new row.
 * - Cancel, Escape and the close button ask before typed work is
 *   dropped; Back, a link or the palette ask through GuardedFlyout's
 *   guard. Each opening starts a new form.
 */
export function PairFlyout({
  workspaceId,
  workspaceName,
  open,
  onOpenChange,
  dashboards,
  initial,
  onPaired,
}: {
  workspaceId: string;
  /** This workspace's name: the form says the screen goes there. */
  workspaceName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the screen may show: the active project's and unassigned ones. */
  dashboards: ReadonlyArray<{ id: string; name: string }>;
  initial: { code?: string; dashboardId?: string };
  /** Paired: the page shows the new screen (and may focus its row). */
  onPaired: (screen: { deviceId: string; name: string }) => void;
}) {
  // A new form for each opening; the last one stays while it slides out.
  const [opening, setOpening] = useState(open ? 1 : 0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpening((count) => count + 1);
  }
  if (opening === 0) return null;
  return (
    <PairPanel
      key={opening}
      workspaceId={workspaceId}
      workspaceName={workspaceName}
      open={open}
      onOpenChange={onOpenChange}
      dashboards={dashboards}
      initial={initial}
      onPaired={onPaired}
    />
  );
}

function PairPanel({
  workspaceId,
  workspaceName,
  open,
  onOpenChange,
  dashboards,
  initial,
  onPaired,
}: {
  workspaceId: string;
  workspaceName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dashboards: ReadonlyArray<{ id: string; name: string }>;
  initial: { code?: string; dashboardId?: string };
  onPaired: (screen: { deviceId: string; name: string }) => void;
}) {
  const t = useT("devices.pairing");
  const common = useT("common");
  const notify = useNotify();
  const confirm = useConfirmation();
  const formId = `${useId()}pair`;
  const [start] = useState(() => {
    const target = initialPairingTarget(
      [{ id: workspaceId, dashboards: [...dashboards] }],
      { workspaceId, dashboardId: initial.dashboardId },
    );
    return { code: initial.code, dashboardId: target.dashboardId || null };
  });
  const pairing = usePairing({
    workspaceId,
    ...(start.code ? { initialCode: start.code } : {}),
    initialDashboardId: start.dashboardId,
  });
  const dirty = open && pairing.dirty;
  const busy = pairing.submitting;
  /** Paired: close once the clean state has rendered. */
  const [closeWhenClean, setCloseWhenClean] = useState(false);
  const asking = useRef(false);

  // After pairing the guard has seen the flyout clean, so closing goes
  // back without a question (GuardedFlyout's guard runs its effect first:
  // it is a child).
  useEffect(() => {
    if (!closeWhenClean || dirty) return;
    setCloseWhenClean(false);
    onOpenChange(false);
  }, [closeWhenClean, dirty, onOpenChange]);

  async function askToDiscard() {
    if (asking.current || busy) return;
    asking.current = true;
    const discard = await confirm.ask({
      title: t("discardTitle"),
      text: t("discardText"),
      confirm: t("discard"),
      cancel: t("keepEditing"),
      destructive: true,
    });
    asking.current = false;
    if (discard) onOpenChange(false);
  }
  const requestClose = () =>
    busy ? undefined : dirty ? void askToDiscard() : onOpenChange(false);

  async function submit() {
    const paired = await pairing.submit();
    if (!paired) return;
    const shows = dashboards.find(
      (dashboard) => dashboard.id === pairing.dashboardId,
    );
    notify({
      kind: "success",
      title: shows
        ? t("paired", { name: paired.name, dashboard: shows.name })
        : t("pairedNoDashboard", { name: paired.name }),
    });
    onPaired(paired);
    setCloseWhenClean(true);
  }

  return (
    <>
      <GuardedFlyout
        open={open}
        // Closed this way only when nothing is unsaved, or after Leave at
        // browser Back (GuardedFlyout): no second question.
        onOpenChange={(next) =>
          next || busy ? undefined : onOpenChange(false)
        }
        title={t("flyoutTitle")}
        description={t("flyoutDescription")}
        icon={<Icon name="screen" size={18} />}
        closeLabel={common("close")}
        dirty={dirty}
        onDiscardRequest={() => void askToDiscard()}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={requestClose}>
              {common("cancel")}
            </Button>
            <Button type="submit" form={formId} loading={busy}>
              {t("pair")}
            </Button>
          </>
        }
      >
        <PairingForm
          id={formId}
          pairing={pairing}
          dashboards={dashboards}
          workspaceId={workspaceId}
          workspaceName={workspaceName}
          onSubmit={() => void submit()}
        />
      </GuardedFlyout>
      {confirm.dialog}
    </>
  );
}
