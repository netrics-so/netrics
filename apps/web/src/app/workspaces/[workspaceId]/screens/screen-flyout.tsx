"use client";

import { Button } from "@netrics/ui/components/button";
import { SlideThumbnail } from "@netrics/ui/components/slide-thumbnail";

import { GuardedFlyout } from "@/components/guarded-flyout";
import { TextWithTime } from "@/components/page/text-with-time";
import { isAppleTv } from "@/lib/device-heartbeat";
import { useLocale, useT } from "@/lib/i18n/client";
import { pickableDashboards } from "@/lib/project-pickers";
import type { ProjectScope } from "@/lib/project-scope";

import { DeviceControls } from "../device-controls";
import { DeviceScope } from "../device-scope";
import type { ScreenRow } from "./screen-rows";

// Today's device controls keep their old styles until the flyout is
// rebuilt (plan Task 11), scoped under `.screen-panel-settings`.
import "@/app/styles/screens.css";

/**
 * A screen's flyout (`?screen=<id>`) until its rebuild (plan Task 11):
 * the screen's name and what it shows, and today's device controls
 * (rename, dashboard, orientation, mode, revoke) and fixed scope, so no
 * function is lost between the two tasks. They save on their own, so the
 * flyout holds no unsaved work of its own.
 */
export function ScreenFlyout({
  workspaceId,
  screen,
  open,
  onOpenChange,
  canManage,
  dashboards,
  scope,
  onRevoked,
}: {
  workspaceId: string;
  /** The screen it shows; null while closed. */
  screen: ScreenRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
  dashboards: ReadonlyArray<{
    id: string;
    name: string;
    projectId: string | null;
  }>;
  scope: ProjectScope;
  onRevoked: (id: string) => void;
}) {
  const t = useT("screens");
  const common = useT("common");
  const locale = useLocale();
  if (!screen) return null;
  const { device } = screen;
  return (
    <GuardedFlyout
      open={open}
      onOpenChange={onOpenChange}
      title={screen.name}
      {...(screen.platform ? { description: screen.platform } : {})}
      icon={
        screen.drawing ? (
          <SlideThumbnail
            size="small"
            {...screen.drawing}
            {...(screen.state === "offline"
              ? { overlayLabel: t("status.offline") }
              : {})}
          />
        ) : undefined
      }
      closeLabel={common("close")}
      footer={
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          {common("close")}
        </Button>
      }
    >
      {screen.state === "revoked" ? (
        <p>
          <TextWithTime
            format={(slot) => t("flyout.revokedNote", { time: slot })}
            value={screen.revokedAt}
            locale={locale}
          />
        </p>
      ) : canManage ? (
        <div className="screen-panel-settings">
          <DeviceControls
            key={device.id}
            workspaceId={workspaceId}
            device={{ ...device, scoped: device.scope !== null }}
            appleTv={device.platform === "tvos" || isAppleTv(device.heartbeat)}
            onRevoked={() => onRevoked(device.id)}
            dashboards={pickableDashboards(
              dashboards,
              scope,
              device.dashboardId,
            )}
          />
          <DeviceScope
            key={`${device.id}:${JSON.stringify(device.scope)}:${device.dashboardId}`}
            workspaceId={workspaceId}
            device={device}
            filters={screen.filters}
          />
        </div>
      ) : (
        <p>{t("flyout.readOnly")}</p>
      )}
    </GuardedFlyout>
  );
}
