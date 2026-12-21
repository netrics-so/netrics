"use client";

import { Button } from "@netrics/ui/components/button";
import { Icon } from "@netrics/ui/components/icon";
import { useId, useState } from "react";

import { PairingForm } from "@/components/build/pairing-form";
import { usePairing } from "@/components/build/use-pairing";
import { useFormFlyout, useOpenings } from "@/components/form-flyout";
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
 *   guard. Each opening starts a new form (components/form-flyout).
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
  const opening = useOpenings(open);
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
  const busy = pairing.submitting;
  const flyout = useFormFlyout({
    open,
    dirty: open && pairing.dirty,
    busy,
    onClose: () => onOpenChange(false),
    discard: { title: t("discardTitle"), text: t("discardText") },
  });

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
    flyout.closeWhenClean();
  }

  return (
    <>
      <GuardedFlyout
        {...flyout.flyoutProps}
        title={t("flyoutTitle")}
        description={t("flyoutDescription")}
        icon={<Icon name="screen" size={18} />}
        closeLabel={common("close")}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={flyout.requestClose}
            >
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
      {flyout.dialog}
    </>
  );
}
