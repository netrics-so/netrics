"use client";

import { Button } from "@netrics/ui/components/button";
import {
  KeyValueList,
  type KeyValueItem,
} from "@netrics/ui/components/key-value-list";
import { Section } from "@netrics/ui/components/section";
import { SlideThumbnail } from "@netrics/ui/components/slide-thumbnail";
import { useCallback, useState } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { RelativeTime } from "@/components/page/relative-time";
import { TextWithTime } from "@/components/page/text-with-time";
import { describeAppVersion, isAppleTv } from "@/lib/device-heartbeat";
import { useLocale, useT } from "@/lib/i18n/client";
import { pickableDashboards } from "@/lib/project-pickers";
import type { ProjectScope } from "@/lib/project-scope";
import { scopeSummary } from "@/lib/screens";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

import { DeviceControls } from "../device-controls";
import { DeviceScope } from "../device-scope";
import type { ScreenRow } from "./screen-rows";

// Today's device controls keep their old styles until the flyout is
// rebuilt (plan Task 11), scoped under `.screen-panel-settings`.
import "@/app/styles/screens.css";

/**
 * A screen's flyout (`?screen=<id>`) until its rebuild (plan Task 11), so
 * no function is lost between the two tasks:
 *
 * - Health, for every role and for a revoked screen: last seen (last
 *   opened for an iPad or iPhone), device, dashboard, fixed scope, app
 *   with its last heartbeat, display, the day it was paired and its last
 *   error, whole. Nothing secret: the device contract holds no token or
 *   pairing code; the last error is the device's own text, shown as text.
 * - Settings (owners and admins, not for a revoked screen): today's device
 *   controls (rename, dashboard, orientation, mode, revoke) and fixed
 *   scope. Each keeps its draft behind its own Save; while either holds
 *   one the flyout is dirty, so closing it asks first and Back, a link or
 *   the palette ask through GuardedFlyout's guard. Task 11 replaces both
 *   forms with one Save.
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
  const confirm = useConfirmation();
  const [controlsDirty, setControlsDirty] = useState(false);
  const [scopeDirty, setScopeDirty] = useState(false);
  const dirty = open && (controlsDirty || scopeDirty);

  const askToDiscard = useCallback(async () => {
    const discard = await confirm.ask({
      title: t("flyout.discardTitle"),
      text: t("flyout.discardText"),
      confirm: t("flyout.discard"),
      cancel: t("flyout.keepEditing"),
      destructive: true,
    });
    if (discard) onOpenChange(false);
  }, [confirm, t, onOpenChange]);

  if (!screen) return null;
  const { device } = screen;
  const managed = canManage && screen.state !== "revoked";
  return (
    <>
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
        dirty={dirty}
        onDiscardRequest={() => void askToDiscard()}
        footer={
          <Button
            variant="secondary"
            onClick={() => (dirty ? void askToDiscard() : onOpenChange(false))}
          >
            {common("close")}
          </Button>
        }
      >
        <Section title={t("flyout.health")}>
          <ScreenHealth screen={screen} />
        </Section>
        {screen.state === "revoked" ? (
          <RevokedNote screen={screen} />
        ) : managed ? (
          <Section title={t("flyout.settings")}>
            <div className="screen-panel-settings">
              <DeviceControls
                key={device.id}
                workspaceId={workspaceId}
                device={{ ...device, scoped: device.scope !== null }}
                appleTv={
                  device.platform === "tvos" || isAppleTv(device.heartbeat)
                }
                onRevoked={() => onRevoked(device.id)}
                onDirtyChange={setControlsDirty}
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
                onDirtyChange={setScopeDirty}
              />
            </div>
          </Section>
        ) : (
          <p>{t("flyout.readOnly")}</p>
        )}
      </GuardedFlyout>
      {confirm.dialog}
    </>
  );
}

function RevokedNote({ screen }: { screen: ScreenRow }) {
  const t = useT("screens");
  const locale = useLocale();
  return (
    <p>
      <TextWithTime
        format={(slot) => t("flyout.revokedNote", { time: slot })}
        value={screen.revokedAt}
        locale={locale}
      />
    </p>
  );
}

/** What the screen last reported, as the old details panel listed it. */
function ScreenHealth({ screen }: { screen: ScreenRow }) {
  const t = useT("screens");
  const devices = useT("devices");
  const locale = useLocale();
  // The day it was paired, in the viewer's zone (#749).
  const timeZone = useViewerTimeZone();
  const { device } = screen;
  const heartbeat = device.heartbeat;
  const handheld = screen.state === "away";
  const scopeLine = scopeSummary(screen.filters, device.scope, {
    true: devices("yes"),
    false: devices("no"),
    missing: "—",
  });
  const lastError = heartbeat?.lastError?.trim() ? heartbeat.lastError : null;
  const items: KeyValueItem[] = [
    {
      id: "seen",
      term: handheld ? t("flyout.lastOpened") : t("flyout.lastSeen"),
      value: (
        <RelativeTime
          value={screen.lastSeenAt}
          locale={locale}
          empty={t("flyout.never")}
        />
      ),
    },
    {
      id: "platform",
      term: t("flyout.platform"),
      value: screen.platform ?? t("flyout.notReported"),
    },
    {
      id: "dashboard",
      term: t("flyout.dashboard"),
      value: screen.dashboard?.name ?? t("noDashboard"),
    },
    {
      id: "scope",
      term: t("flyout.scope"),
      value: scopeLine ?? t("flyout.wholeDashboard"),
    },
    {
      id: "app",
      term: t("flyout.app"),
      value: heartbeat ? (
        <TextWithTime
          format={(slot) =>
            t("flyout.appReported", {
              version: describeAppVersion(heartbeat.appVersion),
              time: slot,
            })
          }
          value={heartbeat.at}
          locale={locale}
        />
      ) : (
        t("flyout.noHeartbeat")
      ),
    },
    {
      id: "display",
      term: t("flyout.display"),
      value: screen.display ?? t("flyout.notReported"),
    },
    {
      id: "paired",
      term: t("flyout.paired"),
      value: new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeZone,
      }).format(new Date(device.createdAt)),
    },
    {
      id: "error",
      term: t("flyout.lastError"),
      // The device's own words, whole and wrapped.
      value: lastError ?? t("flyout.noError"),
    },
  ];
  return <KeyValueList items={items} />;
}
