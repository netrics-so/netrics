import type {
  Dashboard,
  DashboardListResponse,
  Device,
  WorkspaceTheme,
} from "@netrics/contracts";
import type { DashboardDataFilter } from "@netrics/domain";

import { describeAppVersion, rotationKey } from "@/lib/device-heartbeat";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import {
  screenState,
  slideStubs,
  type ScreenState,
  type SlideDrawing,
} from "@/lib/screens";

/*
 * The Screens page's rows, from what listDevices, listDashboards and the
 * dashboards the screens show answer (spec "Screens"). Pure and
 * serialisable, so the server page builds them and the client table
 * turns them into columns; the screen's flyout reads the same row.
 */

export type ScreenRow = {
  id: string;
  name: string;
  /** "Apple TV", "iPad"; null when the device never said. */
  platform: string | null;
  state: ScreenState;
  lastSeenAt: string | null;
  revokedAt: string | null;
  /** The dashboard it shows; null without one, or one the list lacks. */
  dashboard: { id: string; name: string } | null;
  /** "tvOS 1.4.2", the version of its last heartbeat; null before one. */
  app: string | null;
  /** "3840 × 2160 · 16:9 · Portrait 90°"; null before it reported one. */
  display: string | null;
  /** As the API answered it, for the screen's flyout. */
  device: Device;
  /** The first slide of what it shows (SlideThumbnail); null without one. */
  drawing: SlideDrawing | null;
  /** The shared filters of its dashboard, for its fixed scope (#500). */
  filters: DashboardDataFilter[];
};

type DashboardSummary = DashboardListResponse["dashboards"][number];

/**
 * "3840 × 2160 · 16:9", and the orientation when the screen is turned
 * (#276): facts in a row, as the screen reported them. The display mode
 * is the screen's setting, in its flyout.
 */
function displayLine(
  device: Device,
  t: WebTranslator<"screens">,
  devices: WebTranslator<"devices">,
): string | null {
  if (!device.screen) return null;
  return [
    // Unformatted: a 4K width never reads "3,840" or "3.840".
    t("screenSize", {
      width: String(device.screen.width),
      height: String(device.screen.height),
    }),
    ...(device.screen.format ? [device.screen.format.replace("x", ":")] : []),
    ...(device.rotation !== 0
      ? [devices(`rotations.${rotationKey(device.rotation)}`)]
      : []),
  ].join(" · ");
}

/**
 * One row per screen, by name in the reader's language (numbers in
 * order: "Screen 2" before "Screen 10"). A screen's dashboard is named
 * from the list (every project's: a screen shows its dashboard whatever
 * the active project); one the list lacks reads as none (Review Focus
 * 3). Its drawing and filters come from the full dashboard when the page
 * fetched it (`shown`, with the workspace's custom `themes`), else from
 * the list's preview.
 */
export function screenRows(input: {
  devices: readonly Device[];
  dashboards: readonly DashboardSummary[];
  shown: ReadonlyMap<string, Dashboard>;
  themes: ReadonlyMap<string, WorkspaceTheme>;
  now: number;
  t: {
    screens: WebTranslator<"screens">;
    devices: WebTranslator<"devices">;
  };
  /** For the order of names; English by default. */
  locale?: string;
}): ScreenRow[] {
  const listed = new Map(input.dashboards.map((d) => [d.id, d]));
  const collator = new Intl.Collator(input.locale ?? "en", {
    numeric: true,
    sensitivity: "base",
  });
  return input.devices
    .map((device): ScreenRow => {
      const summary = device.dashboardId
        ? listed.get(device.dashboardId)
        : undefined;
      const full = device.dashboardId
        ? input.shown.get(device.dashboardId)
        : undefined;
      const themeId = full?.settings.themeId;
      return {
        id: device.id,
        name: device.name,
        platform: device.platform
          ? input.t.devices(`platforms.${device.platform}`)
          : null,
        state: screenState(device, input.now),
        lastSeenAt: device.lastSeenAt,
        revokedAt: device.revokedAt,
        dashboard: summary ? { id: summary.id, name: summary.name } : null,
        app: device.heartbeat
          ? describeAppVersion(device.heartbeat.appVersion)
          : null,
        display: displayLine(device, input.t.screens, input.t.devices),
        device,
        drawing: full
          ? slideStubs(full, themeId ? input.themes.get(themeId) : null)
          : summary
            ? slideStubs(summary)
            : null,
        filters: full?.settings.dataFilters ?? [],
      };
    })
    .sort(
      (a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id),
    );
}

/**
 * The rows with the screens revoked on this page shown revoked (#835),
 * until the reloaded data says the same: revoked `now`. A row the data
 * already shows revoked stays as it is; nothing revoked here, the same
 * list.
 */
export function withRevoked(
  rows: ScreenRow[],
  revokedIds: ReadonlySet<string>,
  now: number,
): ScreenRow[] {
  if (revokedIds.size === 0) return rows;
  const at = new Date(now).toISOString();
  return rows.map((row) =>
    revokedIds.has(row.id) && row.state !== "revoked"
      ? {
          ...row,
          state: "revoked",
          revokedAt: at,
          device: { ...row.device, revokedAt: at },
        }
      : row,
  );
}
