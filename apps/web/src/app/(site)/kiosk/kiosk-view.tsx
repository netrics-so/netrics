"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  DEVICE_REFRESH_AFTER_SECONDS,
  type DeviceDashboardResponse,
  type DeviceDashboardV2Response,
  type DeviceDashboardV3Response,
} from "@netrics/contracts";
import { conversionNote, matchLocale, type Locale } from "@netrics/domain";

import {
  RotatedScreen,
  screenRotationOf,
  type ScreenRotation,
} from "@/components/screen-rotation";
import { QrCode } from "@/components/qr-code";
import { DeviceScrollWidget } from "@/components/scroll/device-scroll-widget";
import { ScrollView } from "@/components/scroll/scroll-view";
import { DeviceWidgetView } from "@/components/studio/device-widget";
import {
  SlideCornerBadge,
  SlidePlayer,
} from "@/components/studio/slide-player";
import { TileNotice, TileView } from "@/components/tile-view";
import { TvFrame, clockTime, useClock, useIdle } from "@/components/tv-frame";
import { WEB_CATALOGS } from "@/lib/i18n/catalogs";
import { I18nProvider, useLocale, useT } from "@/lib/i18n/client";
import {
  createKioskClient,
  isFormatsDashboard,
  isSlidesDashboard,
  isTilesDashboard,
  kioskScreen,
  type KioskDashboard as KioskPayload,
  type KioskState,
} from "@/lib/kiosk-client";
import { browserImageCache } from "@/lib/kiosk-image-cache";
import {
  browserTabChannel,
  createKioskTab,
  newTabId,
  runWhenOwner,
  watchBrowserStorage,
  type KioskTab,
} from "@/lib/kiosk-tab";
import type { ScreenSize } from "@/lib/screen-view";
import { themeStyle } from "@/lib/studio-theme";
import { pairingAddress } from "@/lib/pairing-address";
import type { RefreshCycle } from "@/lib/refresh-countdown";
import { deviceTileNotice } from "@/lib/tile-status";
import { useWakeLock } from "@/lib/use-screen";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

/** The product name, the same in every language. */
const BRAND = "netrics";

const INITIAL: KioskState = {
  phase: "starting",
  pairing: null,
  dashboard: null,
  images: new Map(),
  updatedAt: null,
  offline: false,
  lastError: null,
};

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const memory = new Map<string, string>();
const memoryStorage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
};

/**
 * The screen's language (ADR 0016 section 3): once paired, the payload's
 * (the workspace's screen language, else the instance default; a payload
 * without one is English); before, the page's (the instance default, else
 * the browser's).
 */
export function kioskLocale(state: KioskState, pageLocale: Locale): Locale {
  if (state.phase === "paired" && state.dashboard) {
    return matchLocale(state.dashboard.locale) ?? "en";
  }
  return pageLocale;
}

/** Whether this tab runs the kiosk (#988): unknown until it is settled. */
export type KioskTabState = "unknown" | "owner" | "elsewhere";

export function KioskView({ appVersion }: { appVersion: string }) {
  const [state, setState] = useState<KioskState>(INITIAL);
  const [tabState, setTabState] = useState<KioskTabState>("unknown");
  const tab = useRef<KioskTab | null>(null);
  const locale = kioskLocale(state, useLocale());

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  // A wall screen: kept awake where the browser allows (ADR 0017).
  useWakeLock(true);
  // What the heartbeat reports: the screen as rendered (rotated) and mode.
  const shown = useRef(kioskShown(state.dashboard));
  shown.current = kioskShown(state.dashboard);

  // One kiosk tab per browser (#988): only the tab that owns the kiosk
  // runs the client; another one waits until it takes over.
  useEffect(() => {
    const storage = browserStorage() ?? memoryStorage;
    const channel = browserTabChannel();
    const owned = createKioskTab({
      storage,
      id: newTabId(),
      channel,
      watch: watchBrowserStorage,
    });
    tab.current = owned;
    const stop = runWhenOwner(
      owned,
      () => {
        const client = createKioskClient({
          fetch: window.fetch.bind(window),
          storage,
          appVersion,
          onChange: setState,
          imageCache: browserImageCache(),
          // Schema 3: formats, custom layouts and device settings (#277).
          schemas: [1, 2, 3],
          screen: () =>
            kioskScreen(
              window.innerWidth,
              window.innerHeight,
              window.devicePixelRatio,
              shown.current,
            ),
        });
        client.start();
        return async () => {
          client.stop();
          // Nothing of the screen stays in a tab that gave it up.
          setState(INITIAL);
          // A token rotation under way stores its pair before the other
          // tab runs (#990).
          await client.settle();
        };
      },
      (owner) => setTabState(owner ? "owner" : "elsewhere"),
    );
    // A closed or reloaded tab frees the kiosk at once.
    window.addEventListener("pagehide", stop);
    // Back from the browser's page cache, the kiosk starts afresh.
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("pageshow", restored);
      stop();
      channel?.close();
      tab.current = null;
    };
  }, [appVersion]);

  return (
    <I18nProvider locale={locale} messages={WEB_CATALOGS[locale]}>
      {tabState === "elsewhere" ? (
        <OtherTabScreen onTakeOver={() => tab.current?.takeOver()} />
      ) : (
        <KioskScreen state={state} />
      )}
    </I18nProvider>
  );
}

/**
 * A second tab of the kiosk (#988): it does not run, and offers to take
 * over, after which the other tab shows this and stops.
 */
export function OtherTabScreen({ onTakeOver }: { onTakeOver: () => void }) {
  const t = useT("screen.kiosk");
  return (
    <div className="kiosk-message">
      <h1 className="kiosk-title">{t("otherTab")}</h1>
      <p className="kiosk-text">
        <button type="button" className="button primary" onClick={onTakeOver}>
          {t("useThisTab")}
        </button>
      </p>
    </div>
  );
}

/** What the kiosk shows for its state, in the screen's language. */
export function KioskScreen({
  state,
  screen = null,
}: {
  state: KioskState;
  /** The screen size assumed until measured (server render, tests). */
  screen?: ScreenSize | null;
}) {
  const t = useT("screen.kiosk");
  if (state.phase === "pairing") {
    return <PairingScreen state={state} />;
  }
  if (state.phase === "paired" && state.dashboard) {
    const payload = state.dashboard;
    // Every screen after pairing follows the device's rotation (ADR 0017
    // section 7); only schema 3 carries it.
    return (
      <RotatedScreen rotation={payloadRotation(payload)}>
        {payload.dashboard &&
        isFormatsDashboard(payload) &&
        payload.device.displayMode === "scroll" ? (
          <KioskScroll
            state={state}
            payload={payload}
            dashboard={payload.dashboard}
          />
        ) : payload.dashboard &&
          (isFormatsDashboard(payload) || isSlidesDashboard(payload)) ? (
          <KioskSlides
            state={state}
            payload={payload}
            dashboard={payload.dashboard}
            screen={screen}
          />
        ) : payload.dashboard && isTilesDashboard(payload) ? (
          <KioskDashboard state={state} dashboard={payload} />
        ) : (
          <Message title={t("noDashboardTitle")}>
            {t("noDashboardText")}
            <OfflineMarker state={state} />
          </Message>
        )}
      </RotatedScreen>
    );
  }
  return (
    <Message title={BRAND}>
      {state.offline ? t("connecting") : t("loading")}
    </Message>
  );
}

/**
 * The kiosk's own screens around a dashboard (pairing, waiting, nothing
 * assigned) are light like the admin (ADR 0018, #307); only a playing
 * dashboard is dark.
 */
function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="kiosk-message">
      <h1 className="kiosk-title">{title}</h1>
      <p className="kiosk-text">{children}</p>
    </div>
  );
}

/**
 * Design 1d: the code first, for typing on any device, and a QR code of
 * the approval URL (with the code filled in) for a phone.
 */
function PairingScreen({ state }: { state: KioskState }) {
  const { pairing } = state;
  const t = useT("screen.kiosk");
  const address = pairing ? pairingAddress(pairing.pairingUrl) : "";
  return (
    <div className="kiosk-message kiosk-pairing">
      <p className="kiosk-label">{t("pairingLabel")}</p>
      {pairing ? (
        <>
          <p className="kiosk-code" aria-label={t("pairingCode")}>
            {pairing.code}
          </p>
          <p className="kiosk-text">
            {t.rich("pairingGoTo", {
              url: (
                <strong key="url" className="kiosk-url">
                  {address}
                </strong>
              ),
            })}
          </p>
          <div className="kiosk-scan">
            <span className="kiosk-qr">
              <QrCode
                text={pairing.approveUrl}
                label={t("pairingQr", { url: address })}
              />
            </span>
            <span className="kiosk-scan-text">{t("pairingScan")}</span>
          </div>
        </>
      ) : (
        <p className="kiosk-code kiosk-code--pending" aria-hidden="true">
          ····-····
        </p>
      )}
      {state.offline ? (
        <p className="kiosk-offline">{t("unreachable")}</p>
      ) : null}
    </div>
  );
}

/** Refreshes without a confirmed poll before a screen says it is offline. */
export const POLL_STALE_AFTER = 2;

/**
 * Whether a screen says it is offline (#739, #835), as tvOS's
 * `PollHealth.showsOffline`: the last poll failed, or none has confirmed
 * the dashboard for more than two refreshes (a poll that stopped without
 * failing), counted from the last confirmation or, when later, from when
 * this run started polling (a cached dashboard is not offline at start).
 */
export function pollShowsOffline(
  state: Pick<KioskState, "updatedAt" | "offline" | "pollingSince">,
  refreshAfterSec: number,
  now: number,
): boolean {
  if (state.offline) return true;
  if (state.updatedAt === null) return false;
  const seconds =
    refreshAfterSec > 0 ? refreshAfterSec : DEVICE_REFRESH_AFTER_SECONDS;
  const since = Math.max(state.updatedAt, state.pollingSince ?? 0);
  return now - since > POLL_STALE_AFTER * seconds * 1000;
}

/** Now, every `everyMs`: for checks whose answer changes with time alone. */
function useTicking(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/**
 * The offline badge of a dashboard without its header (#835): the marker
 * in a muted badge in the top corner of the canvas padding.
 */
export function KioskOfflineBadge({ state }: { state: KioskState }) {
  return (
    <SlideCornerBadge>
      <OfflineMarker
        state={state}
        shown
        className="kiosk-offline kiosk-offline--badge"
      />
    </SlideCornerBadge>
  );
}

/** The offline note; its last update in the viewer's zone (#736). */
function OfflineMarker({
  state,
  shown = state.offline,
  className = "kiosk-offline",
}: {
  state: KioskState;
  /** Whether to show it; the last poll's failure unless the caller knows more. */
  shown?: boolean;
  className?: string;
}) {
  const t = useT("screen.kiosk");
  const locale = useLocale();
  const viewerZone = useViewerTimeZone();
  if (!shown) {
    return null;
  }
  return (
    <span className={className} role="status" title={state.lastError ?? ""}>
      {state.updatedAt
        ? t("offlineSince", {
            time: clockTime(state.updatedAt, viewerZone, locale),
          })
        : t("offline")}
    </span>
  );
}

/**
 * The device's rotation setting (ADR 0017 section 7): payload schema 3
 * carries it as `device.rotation`; earlier schemas are upright.
 */
export function payloadRotation(payload: object): ScreenRotation {
  const device = (payload as { device?: { rotation?: unknown } }).device;
  return screenRotationOf(device?.rotation);
}

/** The rotation and mode the kiosk renders a payload with. */
export function kioskShown(payload: KioskPayload | null): {
  rotation: ScreenRotation;
  mode: "screen" | "scroll";
} {
  if (!payload) return { rotation: 0, mode: "screen" };
  return {
    rotation: payloadRotation(payload),
    mode:
      isFormatsDashboard(payload) && payload.device.displayMode === "scroll"
        ? "scroll"
        : "screen",
  };
}

type SlidesPayload = DeviceDashboardV2Response | DeviceDashboardV3Response;

/**
 * The kiosk's refresh cadence for the header countdown: the payload's
 * `refreshAfterSec` after the API last answered; none before the first
 * answer or while offline (the header shows the offline marker then).
 */
export function kioskRefreshCycle(
  state: Pick<KioskState, "updatedAt" | "offline">,
  payload: { refreshAfterSec: number },
): RefreshCycle | null {
  // `offline` as shown (pollShowsOffline), as tvOS's RefreshCountdown.
  if (state.updatedAt === null || state.offline) return null;
  const seconds =
    payload.refreshAfterSec > 0
      ? payload.refreshAfterSec
      : DEVICE_REFRESH_AFTER_SECONDS;
  return { since: state.updatedAt, everyMs: seconds * 1000 };
}

/**
 * A slides payload (#221) in screen view: the dashboard's slides rotating
 * by each slide's duration, drawn from the payload alone, in the format of
 * the real (rotated) viewport, live (ADR 0017 sections 2, 7 and 9). Schema
 * 3 brings the primary format and each slide's custom layouts; other
 * formats are reflowed here with the domain's functions (`slideLayoutFor`,
 * whose format table is the payload's `formats`: one source, the same
 * commit). Schema 2 always carries the `16x9` layout, reflowed from it.
 */
function KioskSlides({
  state,
  payload,
  dashboard,
  screen,
}: {
  state: KioskState;
  payload: SlidesPayload;
  dashboard: NonNullable<SlidesPayload["dashboard"]>;
  screen: ScreenSize | null;
}) {
  const idle = useIdle();
  const t = useT("screen.kiosk");
  const locale = useLocale();
  const viewerZone = useViewerTimeZone();
  const { theme, timeZone } = payload;
  const env = {
    timeZone,
    fontScale: theme.tokens.fontScale,
    showHeader: dashboard.showHeader,
    images: state.images,
  };
  const formats = isFormatsDashboard(payload) ? payload : null;
  // Offline by tvOS's rule (#739, #835), checked again as time passes: in
  // the header, or without it in a muted badge in the canvas's corner.
  const now = useTicking(10_000);
  const offline = pollShowsOffline(state, payload.refreshAfterSec, now);
  return (
    <div
      className={idle ? "slide-screen slide-screen--idle" : "slide-screen"}
      style={themeStyle(theme.tokens)}
    >
      <SlidePlayer
        slides={formats ? formats.slides : payload.slides}
        primaryFormat={formats ? formats.primaryFormat : "16x9"}
        autoAdvance={payload.rotation.autoAdvance}
        transition={payload.rotation.transition}
        tokens={theme.tokens}
        showHeader={dashboard.showHeader}
        header={{
          name: dashboard.name,
          logoImageId: dashboard.logo?.imageId ?? null,
          offline: dashboard.showHeader && offline,
          offlineSince:
            state.updatedAt === null
              ? null
              : clockTime(state.updatedAt, viewerZone, locale),
          refresh: kioskRefreshCycle({ ...state, offline }, payload),
          live: state.live === true,
        }}
        screen={screen}
        corner={
          offline && !dashboard.showHeader ? (
            <KioskOfflineBadge state={state} />
          ) : null
        }
        images={state.images}
        renderWidget={(widget) => (
          <DeviceWidgetView widget={widget} env={env} />
        )}
        empty={<p className="kiosk-text slide-screen-empty">{t("noSlides")}</p>}
      />
    </div>
  );
}

/**
 * A kiosk set to scroll view (ADR 0017 sections 5 and 7): the scroll view
 * of the signed-in page, fed by the payload: every slide a section, its
 * widgets in the primary layout's reading order.
 */
function KioskScroll({
  state,
  payload,
  dashboard,
}: {
  state: KioskState;
  payload: DeviceDashboardV3Response;
  dashboard: NonNullable<DeviceDashboardV3Response["dashboard"]>;
}) {
  const { theme, timeZone } = payload;
  const env = {
    timeZone,
    fontScale: theme.tokens.fontScale,
    showHeader: dashboard.showHeader,
    images: state.images,
  };
  return (
    <div className="kiosk-scroll" style={themeStyle(theme.tokens)}>
      <ScrollView
        name={dashboard.name}
        logoImageId={dashboard.logo?.imageId ?? null}
        slides={payload.slides.map((slide) => ({
          ...slide,
          enabled: true,
          logoImageId: slide.logo?.imageId ?? null,
        }))}
        tokens={theme.tokens}
        images={state.images}
        toolbar={<OfflineMarker state={state} />}
        renderWidget={(widget, size) => (
          <DeviceScrollWidget widget={widget} env={env} size={size} />
        )}
      />
    </div>
  );
}

function KioskDashboard({
  state,
  dashboard,
}: {
  state: KioskState;
  dashboard: DeviceDashboardResponse;
}) {
  const clock = useClock();
  const t = useT("screen.kiosk");
  const locale = useLocale();
  return (
    <TvFrame
      title={dashboard.dashboard?.name ?? BRAND}
      tileCount={dashboard.tiles.length}
      meta={
        <>
          <OfflineMarker state={state} />
          <span>{clock}</span>
        </>
      }
    >
      {dashboard.tiles.map((tile) => {
        const notice = deviceTileNotice(tile.status, tile.updatedAt, locale);
        return (
          <TileView
            key={tile.id}
            variant="tv"
            label={tile.label}
            period={tile.period}
            aggregation={tile.aggregation}
            metric={
              tile.kind && tile.granularity
                ? {
                    kind: tile.kind,
                    granularity: tile.granularity,
                    better: tile.better,
                  }
                : null
            }
            reading={
              tile.unit === null
                ? null
                : {
                    value: tile.value,
                    unit: tile.unit,
                    delta: tile.change.delta,
                    ratio: tile.change.ratio,
                    series: tile.spark.map((value) => ({ value })),
                    timeZone: dashboard.timeZone,
                    approximate: tile.conversion !== null,
                  }
            }
            fallback={
              <div className="tile-error">
                <p>{t("tileFailed")}</p>
              </div>
            }
            // Converted amounts cite the ECB and name what was left out
            // (#191), as on tvOS.
            note={
              tile.conversion ? (
                <p className="tile-conversion">
                  {conversionNote(
                    tile.conversion.unconverted.map((entry) => entry.currency),
                    locale,
                  )}
                </p>
              ) : null
            }
            footer={notice ? <TileNotice>{notice}</TileNotice> : null}
          />
        );
      })}
    </TvFrame>
  );
}
