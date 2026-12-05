import type {
  CreatePairingResponse,
  DeviceCredentials,
  DeviceDashboardResponse,
  DeviceDashboardV2Response,
  DeviceDashboardV3Response,
  DeviceImage,
  DevicePlatform,
  DeviceScreen,
  PollPairingResponse,
} from "@netrics/contracts";
import {
  DEVICE_DASHBOARD_MAX_WAIT_SECONDS,
  DEVICE_DASHBOARD_WAIT_HEADER,
  MAX_SCREEN_SIDE,
} from "@netrics/contracts";
import { formatFor } from "@netrics/domain";

/**
 * The browser kiosk's side of the device API (#59, ADR 0010, ADR 0011):
 * pairing, credential storage and rotation, the dashboard poll with ETags,
 * heartbeats and backoff. Framework-free so it can be tested with a fake
 * fetch, fake timers and an in-memory storage; the /kiosk page only renders
 * the state it reports.
 *
 * A wall screen must never go blank because the API is away: the last
 * dashboard stays on screen (and in storage, for a reload while the API is
 * down), marked offline, until a request succeeds again.
 *
 * Slides (#221, ADR 0015 section 7): the kiosk asks for payload schema 2
 * when the server lists it in `/v1/server` (`dashboardSchemas`), else it
 * keeps schema 1. A schema 2 payload references images; they are fetched
 * with the device token, kept in Cache Storage by sha256 (only missing
 * hashes are downloaded) and handed to the page as `blob:` URLs, which are
 * revoked when no payload references them any more.
 *
 * Formats (#277, ADR 0017 section 9): schema 3 is schema 2 with the primary
 * layout, each slide's custom layouts and the device's rotation and display
 * mode. The kiosk asks for the highest schema both the server and the page
 * render (`schemas`, default 1 and 2), so the page opts into schema 3 once
 * it lays slides out per format.
 *
 * Live (#789, ADR 0031): every dashboard request asks the server to wait
 * for a change (`?wait=`, at most the payload's `refreshAfterSec`, so the
 * offline rule keeps its meaning). A server that grants it says so in the
 * `netrics-wait` header and answers as soon as the dashboard changes; the
 * kiosk then asks again at once. Without the header (an older server, or
 * one whose change feed is down) the kiosk polls every `refreshAfterSec`
 * as before. A held request that fails the way a proxy cuts an idle one
 * (a timeout, a dropped connection, 502 or 504) is retried at once without
 * the wait; when that works the kiosk polls plainly for LIVE_COOLDOWN_MS,
 * so a proxy with a short idle timeout never makes the screen look offline.
 */

export const CREDENTIALS_KEY = "netrics.kiosk.credentials";
export const DASHBOARD_KEY = "netrics.kiosk.dashboard";

/** Refresh the access token this long before it expires. */
export const REFRESH_MARGIN_MS = 2 * 60 * 1000;
export const HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000;
/** The first heartbeat, once the kiosk has settled after pairing or load. */
export const FIRST_HEARTBEAT_MS = 10 * 1000;
export const BACKOFF_MIN_MS = 5 * 1000;
export const BACKOFF_MAX_MS = 60 * 1000;
/** A hanging request counts as a failure after this long. */
export const REQUEST_TIMEOUT_MS = 15 * 1000;
/**
 * Live: the shortest time from one dashboard request to the next, so a
 * server that answers a granted wait at once (a payload that keeps
 * changing) is asked at most this often.
 */
export const LIVE_MIN_CYCLE_MS = 2 * 1000;
/**
 * Live: after a held request was cut (a proxy that closes idle requests
 * sooner than the wait) and a plain request worked, how long the kiosk
 * polls plainly before it asks for live updates again.
 */
export const LIVE_COOLDOWN_MS = 10 * 60 * 1000;
const DEFAULT_REFRESH_AFTER_SECONDS = 60;
/** The payload schema with slides; 1 is the tile list. */
export const SLIDES_SCHEMA = 2;
/** The payload schema with formats, custom layouts and device settings. */
export const FORMATS_SCHEMA = 3;
/** A device payload schema the kiosk knows. */
export type KioskSchema = 1 | 2 | 3;
/** What the kiosk renders unless the page says otherwise. */
const DEFAULT_SCHEMAS: readonly KioskSchema[] = [1, 2];
const MAX_ERROR_LENGTH = 500;

export interface KioskStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface KioskClock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface KioskPairing {
  code: string;
  pairingUrl: string;
  approveUrl: string;
  expiresAt: string;
}

/** Any payload schema: tiles (1), slides (2) or slides with formats (3). */
export type KioskDashboard =
  | DeviceDashboardResponse
  | DeviceDashboardV2Response
  | DeviceDashboardV3Response;

/** An image of the payload, ready to show: `url` is a `blob:` URL. */
export interface KioskImage {
  id: string;
  url: string;
  width: number;
  height: number;
}

/**
 * Where image bytes are kept between page loads, by sha256: Cache Storage
 * in the browser (see `browserImageCache`), memory in tests.
 */
export interface KioskImageCache {
  get(sha256: string): Promise<Blob | null>;
  put(sha256: string, blob: Blob): Promise<void>;
  /** Drops every entry whose hash is not in `keep`. */
  prune(keep: ReadonlySet<string>): Promise<void>;
}

export interface KioskBlobUrls {
  create(blob: Blob): string;
  revoke(url: string): void;
}

export interface KioskState {
  /** starting: reading storage; pairing: showing a code; paired: dashboard. */
  phase: "starting" | "pairing" | "paired";
  pairing: KioskPairing | null;
  /** The last dashboard the API returned; kept through outages. */
  dashboard: KioskDashboard | null;
  /** The payload's images that are loaded, by image id (schema 2). */
  images: ReadonlyMap<string, KioskImage>;
  /** When the API last confirmed the dashboard (200 or 304), epoch ms. */
  updatedAt: number | null;
  /** The latest request failed; the screen shows the last known state. */
  offline: boolean;
  /**
   * The server waits for changes and answers them at once (#789): the
   * screen shows "Live" instead of the countdown to the next poll.
   */
  live?: boolean;
  lastError: string | null;
  /**
   * When this run started polling, epoch ms (#835): a dashboard from the
   * cache with an old `updatedAt` is not "offline" before this run had its
   * chance. tvOS: `DeviceState.pollingSince`.
   */
  pollingSince?: number | null;
}

export interface KioskClientOptions {
  fetch: typeof fetch;
  storage: KioskStorage;
  clock?: KioskClock;
  /** Prefix for API paths; "" for the same-origin /v1 proxy. */
  baseUrl?: string;
  /** The web app's version; reported as "web <version>". */
  appVersion: string;
  onChange?: (state: KioskState) => void;
  /** Keeps image bytes across reloads; memory only without it. */
  imageCache?: KioskImageCache | null;
  /** Defaults to URL.createObjectURL / revokeObjectURL. */
  blobUrls?: KioskBlobUrls;
  /**
   * The screen to report with each heartbeat (#276), read when it is sent;
   * null (or no function) sends none.
   */
  screen?: () => DeviceScreen | null;
  /**
   * The payload schemas the page renders (default 1 and 2); the kiosk asks
   * for the highest one the server lists too. Schema 1 is always the
   * fallback.
   */
  schemas?: readonly KioskSchema[];
}

/**
 * A rotation's result (#990): the new pair, and whether it was stored over
 * the pair it rotated; or the refresh token was refused.
 */
type Rotation =
  | {
      pair: DeviceCredentials;
      /**
       * stored: over this pairing's pair in storage. unwritable: storage
       * still holds that pair but refused the new one, or could not be
       * read (memory keeps it). moved: storage holds another pairing now,
       * or none.
       */
      stored: "stored" | "unwritable" | "moved";
    }
  | "revoked";

/**
 * Which pair each rotation in this tab produced, per storage (#990): a pair
 * found in storage is this pairing's own successor only when one of its
 * rotations produced it; any other is an unrelated pairing.
 */
const successorsByStorage = new WeakMap<KioskStorage, Map<string, string>>();

function successorsOf(storage: KioskStorage): Map<string, string> {
  let successors = successorsByStorage.get(storage);
  if (!successors) {
    successors = new Map();
    successorsByStorage.set(storage, successors);
  }
  return successors;
}

/**
 * Cached payloads removed from a full storage to make room for the tab's
 * ownership record (#992), per storage: the client that starts next in
 * this tab still shows it, also offline.
 */
const setAsideByStorage = new WeakMap<KioskStorage, string>();

/**
 * Removes the cached payload from storage to make room, keeping it for the
 * client that starts next in this tab.
 */
export function setAsideCachedDashboard(storage: KioskStorage): void {
  const raw = storage.getItem(DASHBOARD_KEY);
  storage.removeItem(DASHBOARD_KEY);
  if (raw) setAsideByStorage.set(storage, raw);
}

/**
 * Rotations under way in this tab, per storage and presented refresh token
 * (#990): a kiosk that remounts while its predecessor rotates joins that
 * rotation instead of presenting the same refresh token a second time.
 * The server would accept the second as a retry and issue a sibling pair
 * (#992), so this only saves a request and a sibling.
 */
const rotationsByStorage = new WeakMap<
  KioskStorage,
  Map<string, Promise<Rotation>>
>();

function rotationsOf(storage: KioskStorage): Map<string, Promise<Rotation>> {
  let rotations = rotationsByStorage.get(storage);
  if (!rotations) {
    rotations = new Map();
    rotationsByStorage.set(storage, rotations);
  }
  return rotations;
}

export interface KioskClient {
  start(): void;
  stop(): void;
  /**
   * Unpairs this screen: revokes the device on the server (ADR 0021), then
   * forgets its credentials and dashboard and shows a new code. Offline, or
   * on an older server (404), only the local state goes.
   */
  unpair(): Promise<void>;
  getState(): KioskState;
}

interface CachedDashboard {
  etag: string | null;
  payload: KioskDashboard;
  updatedAt: number;
}

/**
 * ok: this pairing's tokens are current. replaced: storage held another
 * pairing, which the kiosk now uses (#990). revoked: the refresh token was
 * refused. failed: nothing changed.
 */
type RefreshOutcome = "ok" | "replaced" | "revoked" | "failed";

const systemClock: KioskClock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) =>
    clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** 5 s, 10 s, 20 s, 40 s, then 60 s for every further failure. */
export function backoffMs(failures: number): number {
  const exponent = Math.max(failures - 1, 0);
  return Math.min(BACKOFF_MIN_MS * 2 ** exponent, BACKOFF_MAX_MS);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * The kiosk's screen as the heartbeat reports it (#276): the viewport in
 * CSS px after the device's rotation (a quarter turn swaps the sides, ADR
 * 0017 section 7) and the device pixel ratio, kept inside the bounds the
 * API accepts; the format its screen view renders in (#281) and the mode
 * it shows. Null when the viewport is not measurable (zero or not a
 * number).
 */
export function kioskScreen(
  width: number,
  height: number,
  devicePixelRatio: number,
  shown: { rotation?: number; mode?: DeviceScreen["mode"] } = {},
): DeviceScreen | null {
  if (!(width > 0) || !(height > 0)) {
    return null;
  }
  const quarter = shown.rotation === 90 || shown.rotation === 270;
  const [sideX, sideY] = quarter ? [height, width] : [width, height];
  return {
    width: clamp(Math.round(sideX), 1, MAX_SCREEN_SIDE),
    height: clamp(Math.round(sideY), 1, MAX_SCREEN_SIDE),
    scale:
      devicePixelRatio > 0
        ? clamp(Math.round(devicePixelRatio * 100) / 100, 0.5, 8)
        : 1,
    format: formatFor(sideX, sideY),
    mode: shown.mode ?? "screen",
  };
}

/** What a browser kiosk reports as its platform (#406). */
export const KIOSK_PLATFORM = "web" satisfies DevicePlatform;

/** The heartbeat's appVersion field accepts at most this many characters. */
const MAX_APP_VERSION_LENGTH = 50;

/**
 * What a browser kiosk reports as its app version: "web <version>" (#125),
 * so the TV list can tell kiosks from the Apple TV app, which reports
 * "tvos <version>". "web" alone when the build carries no version.
 */
export function kioskAppVersion(webVersion: string): string {
  const version = webVersion.trim();
  return (version ? `web ${version}` : "web").slice(0, MAX_APP_VERSION_LENGTH);
}

function isString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function parseCredentials(raw: string | null): DeviceCredentials | null {
  if (!raw) {
    return null;
  }
  try {
    const value = JSON.parse(raw) as Partial<DeviceCredentials>;
    if (
      isString(value.accessToken) &&
      isString(value.accessTokenExpiresAt) &&
      isString(value.refreshToken) &&
      isString(value.refreshTokenExpiresAt)
    ) {
      return {
        accessToken: value.accessToken,
        accessTokenExpiresAt: value.accessTokenExpiresAt,
        refreshToken: value.refreshToken,
        refreshTokenExpiresAt: value.refreshTokenExpiresAt,
      };
    }
  } catch {
    // Unreadable: pair again.
  }
  return null;
}

/** Whether a payload is schema 2 (slides) rather than schema 1 (tiles). */
export function isSlidesDashboard(
  dashboard: KioskDashboard,
): dashboard is DeviceDashboardV2Response {
  return (dashboard as { schema?: unknown }).schema === SLIDES_SCHEMA;
}

/** Whether a payload is schema 1: the tile list. */
export function isTilesDashboard(
  dashboard: KioskDashboard,
): dashboard is DeviceDashboardResponse {
  return dashboardSchemaOf(dashboard) === 1;
}

/** Whether a payload is schema 3: slides with formats and device settings. */
export function isFormatsDashboard(
  dashboard: KioskDashboard,
): dashboard is DeviceDashboardV3Response {
  return (dashboard as { schema?: unknown }).schema === FORMATS_SCHEMA;
}

/** A payload's schema. */
export function dashboardSchemaOf(dashboard: KioskDashboard): KioskSchema {
  return isFormatsDashboard(dashboard)
    ? 3
    : isSlidesDashboard(dashboard)
      ? 2
      : 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * A light shape check, not the contract's full parse: a newer server may
 * add widget types, which the canvas shows as a notice in their box.
 */
function isDashboard(
  value: unknown,
  schemas: readonly KioskSchema[],
): value is KioskDashboard {
  if (!isRecord(value) || !isString(value.version)) {
    return false;
  }
  if (!isString(value.timeZone)) {
    return false;
  }
  const slides =
    Array.isArray(value.slides) &&
    Array.isArray(value.images) &&
    isRecord(value.theme) &&
    isRecord(value.theme.tokens) &&
    isRecord(value.rotation);
  if (value.schema === SLIDES_SCHEMA) {
    return slides;
  }
  if (value.schema === FORMATS_SCHEMA) {
    // Only for a page that renders it (a cached one after a downgrade is
    // dropped, and the next poll asks again).
    return (
      schemas.includes(FORMATS_SCHEMA) &&
      slides &&
      isString(value.primaryFormat) &&
      isRecord(value.formats) &&
      isRecord(value.device)
    );
  }
  return Array.isArray(value.tiles);
}

/** The only image URLs the kiosk sends its token to: the device API's. */
const DEVICE_IMAGE_URL =
  /^\/v1\/device\/images\/[0-9a-f-]{36}\?v=[0-9a-f]{64}$/;
const SHA256 = /^[0-9a-f]{64}$/;

function usableImage(image: DeviceImage): boolean {
  return (
    isRecord(image) &&
    isString(image.id) &&
    typeof image.sha256 === "string" &&
    SHA256.test(image.sha256) &&
    typeof image.url === "string" &&
    DEVICE_IMAGE_URL.test(image.url)
  );
}

/** The schemas a `/v1/server` body lists; [] when it lists none. */
export function serverDashboardSchemas(body: unknown): number[] {
  if (!isRecord(body) || !Array.isArray(body.dashboardSchemas)) {
    return [];
  }
  return body.dashboardSchemas.filter(
    (schema): schema is number => typeof schema === "number",
  );
}

const defaultBlobUrls: KioskBlobUrls = {
  create: (blob) => URL.createObjectURL(blob),
  revoke: (url) => URL.revokeObjectURL(url),
};

function parseCachedDashboard(
  raw: string | null,
  schemas: readonly KioskSchema[],
): CachedDashboard | null {
  if (!raw) {
    return null;
  }
  try {
    const value = JSON.parse(raw) as Partial<CachedDashboard>;
    if (
      isDashboard(value.payload, schemas) &&
      typeof value.updatedAt === "number"
    ) {
      return {
        etag: typeof value.etag === "string" ? value.etag : null,
        payload: value.payload,
        updatedAt: value.updatedAt,
      };
    }
  } catch {
    // Ignore a damaged cache; the next fetch replaces it.
  }
  return null;
}

/**
 * Whether a held dashboard request failed the way a proxy cuts an idle
 * one (#789): our own timeout, a dropped connection, or 502/504.
 */
export function cutByProxy(cause: unknown): boolean {
  if (cause instanceof HttpError) {
    return cause.status === 502 || cause.status === 504;
  }
  return (
    cause instanceof TypeError ||
    (cause as { name?: unknown } | null)?.name === "AbortError"
  );
}

function errorMessage(cause: unknown): string {
  const text =
    cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
  return text.slice(0, MAX_ERROR_LENGTH);
}

class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
    this.name = "HttpError";
  }
}

export function createKioskClient(options: KioskClientOptions): KioskClient {
  const clock = options.clock ?? systemClock;
  const baseUrl = options.baseUrl ?? "";
  const { storage } = options;

  const imageCache = options.imageCache ?? null;
  const schemas = options.schemas ?? DEFAULT_SCHEMAS;
  const blobUrls = options.blobUrls ?? defaultBlobUrls;

  let state: KioskState = {
    phase: "starting",
    pairing: null,
    dashboard: null,
    images: new Map(),
    updatedAt: null,
    offline: false,
    lastError: null,
  };
  let credentials: DeviceCredentials | null = null;
  /**
   * Whether `credentials` are in storage (#990); false when the browser
   * refused to store them, and the pairing lives in memory only.
   */
  let persisted = false;
  /**
   * The refresh token of this pairing that storage holds, as far as this
   * client knows (#992): the last one it read or wrote there; null when
   * none of this pairing was ever stored. A rotation stores its pair only
   * over this one, also after a pair lived in memory for a while.
   */
  let storedOwn: string | null = null;
  let etag: string | null = null;
  let pairingSecret: { pairingId: string; pollSecret: string } | null = null;
  let pollIntervalMs = 5000;
  let failures = 0;
  let startedAt = 0;
  let running = false;
  // Bumped on stop and on every phase change: late responses of an earlier
  // phase are dropped instead of acting on the new one.
  let epoch = 0;
  let loopTimer: unknown = null;
  let heartbeatTimer: unknown = null;
  let refreshing: Promise<RefreshOutcome> | null = null;
  /** Live: the next dashboard request goes without a wait (#789). */
  let plainRetry = false;
  /** Live: no wait is asked for before this time, epoch ms. */
  let liveCooldownUntil = 0;
  /**
   * Live: the API is unreachable (a plain request failed too); requests go
   * without a wait until one is answered, so an outage costs no extra
   * request per attempt.
   */
  let outage = false;
  /**
   * Dashboard requests under way: stop and unpair end them (a held one
   * waits 25 s). Never the token refresh or the revocation: unpair needs
   * them (#988).
   */
  const dashboardRequests = new Set<AbortController>();
  /** The schema to ask for; null until `/v1/server` has answered. */
  let schema: KioskSchema | null = null;
  /** Blob URLs of loaded images, by sha256. */
  const loaded = new Map<string, string>();
  /** Image syncs run one after another; a newer payload ends an older one. */
  let imageQueue: Promise<void> = Promise.resolve();

  function update(patch: Partial<KioskState>) {
    state = { ...state, ...patch };
    options.onChange?.(state);
  }

  // Storage can throw (private mode, quota); the kiosk keeps running on
  // what it holds in memory.
  function read(key: string): string | null {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  }
  /**
   * The stored pair's refresh token (null without one), or unreadable
   * storage (`ok: false`): rotations compare and set against it.
   */
  function storedRefreshToken():
    | { ok: true; token: string | null }
    | {
        ok: false;
      } {
    try {
      return {
        ok: true,
        token:
          parseCredentials(storage.getItem(CREDENTIALS_KEY))?.refreshToken ??
          null,
      };
    } catch {
      return { ok: false };
    }
  }
  function write(key: string, value: string): boolean {
    try {
      storage.setItem(key, value);
      return true;
    } catch {
      // See above.
    }
    if (key !== CREDENTIALS_KEY) return false;
    // A full storage (#992): the cached payload makes room for the pair,
    // which the screen cannot do without.
    try {
      storage.removeItem(DASHBOARD_KEY);
      storage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }
  function remove(key: string) {
    try {
      storage.removeItem(key);
    } catch {
      // See above.
    }
  }
  /**
   * Removes this pairing's pair from storage, checked when it is removed
   * (#992): another pairing stored meanwhile stays.
   */
  function forgetStored() {
    const saved = storedRefreshToken();
    if (!saved.ok) return;
    const own = credentials?.refreshToken;
    if (
      saved.token === null ||
      saved.token === storedOwn ||
      saved.token === own ||
      (own !== undefined && successorsOf(storage).get(own) === saved.token)
    ) {
      remove(CREDENTIALS_KEY);
    }
  }

  function schedule(ms: number, step: () => Promise<void>) {
    clock.clearTimeout(loopTimer);
    const scheduledIn = epoch;
    loopTimer = clock.setTimeout(() => {
      if (running && scheduledIn === epoch) {
        void step();
      }
    }, ms);
  }

  function stopTimers() {
    clock.clearTimeout(loopTimer);
    clock.clearTimeout(heartbeatTimer);
    loopTimer = null;
    heartbeatTimer = null;
  }

  async function request(
    path: string,
    init: {
      method?: string;
      body?: unknown;
      headers?: Record<string, string>;
      /** Beyond REQUEST_TIMEOUT_MS: a request the server may hold. */
      waitMs?: number;
    },
  ): Promise<Response> {
    const controller = new AbortController();
    // Only dashboard requests (they carry `waitMs`) can be ended early.
    const endable = init.waitMs !== undefined;
    if (endable) dashboardRequests.add(controller);
    const timer = clock.setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT_MS + (init.waitMs ?? 0),
    );
    try {
      return await options.fetch(`${baseUrl}${path}`, {
        method: init.method ?? "GET",
        headers: {
          accept: "application/json",
          ...(init.body !== undefined
            ? { "content-type": "application/json" }
            : {}),
          ...init.headers,
        },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
        cache: "no-store",
        credentials: "omit",
        signal: controller.signal,
      });
    } finally {
      clock.clearTimeout(timer);
      if (endable) dashboardRequests.delete(controller);
    }
  }

  /**
   * Ends the dashboard requests under way (stop, unpair): a held one would
   * outlive the screen by up to its wait. A token refresh under way is left
   * to finish: unpair revokes with the tokens it brings.
   */
  function abortDashboardRequests() {
    for (const controller of dashboardRequests) controller.abort();
    dashboardRequests.clear();
  }

  // ── Pairing ────────────────────────────────────────────────────────────

  /**
   * Shows a new code. `keepStored`: storage holds another pairing, which
   * stays (#990); only this client's own pair is forgotten.
   */
  function enterPairing(keepStored = false) {
    epoch += 1;
    stopTimers();
    if (!keepStored) forgetStored();
    credentials = null;
    persisted = false;
    storedOwn = null;
    etag = null;
    pairingSecret = null;
    remove(DASHBOARD_KEY);
    failures = 0;
    releaseImages();
    void imageCache?.prune(new Set()).catch(() => undefined);
    update({
      phase: "pairing",
      pairing: null,
      dashboard: null,
      images: new Map(),
      updatedAt: null,
      offline: false,
      live: false,
    });
    void startPairing();
  }

  async function startPairing(): Promise<void> {
    const at = epoch;
    try {
      // The platform (#406); servers before it ignore the body.
      const response = await request("/v1/device/pairings", {
        method: "POST",
        body: { platform: KIOSK_PLATFORM },
      });
      if (!response.ok) {
        throw new HttpError(response.status);
      }
      const pairing = (await response.json()) as CreatePairingResponse;
      if (at !== epoch) {
        return;
      }
      failures = 0;
      pairingSecret = {
        pairingId: pairing.pairingId,
        pollSecret: pairing.pollSecret,
      };
      pollIntervalMs = Math.max(pairing.pollIntervalSeconds, 1) * 1000;
      update({
        pairing: {
          code: pairing.code,
          pairingUrl: pairing.pairingUrl,
          approveUrl: pairing.approveUrl,
          expiresAt: pairing.expiresAt,
        },
        offline: false,
        lastError: null,
      });
      schedule(pollIntervalMs, pollPairing);
    } catch (cause) {
      if (at !== epoch) {
        return;
      }
      failures += 1;
      update({ offline: true, lastError: errorMessage(cause) });
      schedule(backoffMs(failures), startPairing);
    }
  }

  async function pollPairing(): Promise<void> {
    const at = epoch;
    const pairing = state.pairing;
    if (!pairingSecret || !pairing) {
      return startPairing();
    }
    if (clock.now() >= Date.parse(pairing.expiresAt)) {
      // Expired unclaimed: show a fresh code.
      update({ pairing: null });
      return startPairing();
    }
    try {
      const response = await request("/v1/device/pairings/poll", {
        method: "POST",
        body: pairingSecret,
      });
      if (at !== epoch) {
        return;
      }
      if (response.status === 404 || response.status === 410) {
        update({ pairing: null });
        return startPairing();
      }
      if (!response.ok) {
        throw new HttpError(response.status);
      }
      const result = (await response.json()) as PollPairingResponse;
      if (at !== epoch) {
        return;
      }
      failures = 0;
      if (result.status === "approved") {
        return enterPaired(result.credentials);
      }
      update({ offline: false, lastError: null });
      schedule(pollIntervalMs, pollPairing);
    } catch (cause) {
      if (at !== epoch) {
        return;
      }
      failures += 1;
      update({ offline: true, lastError: errorMessage(cause) });
      schedule(Math.max(backoffMs(failures), pollIntervalMs), pollPairing);
    }
  }

  // ── Paired: credentials, dashboard, heartbeat ───────────────────────────

  function persistCredentials(next: DeviceCredentials) {
    // Stored before first use: a crash after the server rotated the pair
    // must not leave only the retired refresh token behind.
    persisted = write(CREDENTIALS_KEY, JSON.stringify(next));
    if (persisted) storedOwn = next.refreshToken;
    credentials = next;
  }

  function enterPaired(next: DeviceCredentials) {
    epoch += 1;
    stopTimers();
    persistCredentials(next);
    remove(DASHBOARD_KEY);
    etag = null;
    pairingSecret = null;
    failures = 0;
    update({
      phase: "paired",
      pairing: null,
      dashboard: null,
      images: new Map(),
      updatedAt: null,
      offline: false,
      lastError: null,
    });
    startPairedLoops();
  }

  function startPairedLoops() {
    void fetchDashboard();
    scheduleHeartbeat(FIRST_HEARTBEAT_MS);
  }

  /** One refresh at a time; concurrent callers share its outcome. */
  function refresh(): Promise<RefreshOutcome> {
    if (!refreshing) {
      refreshing = doRefresh().finally(() => {
        refreshing = null;
      });
    }
    return refreshing;
  }

  /**
   * Rotates the token pair. Not tied to the loops (#990): a rotation under
   * way always completes and stores its new pair, also after `stop()` or
   * during `unpair()`, as long as the pair it rotated is still this
   * screen's (no new pairing, no unpair that cleared it). Otherwise the
   * server's new pair would be lost and the retired refresh token kept,
   * whose next use revokes the device.
   */
  async function doRefresh(): Promise<RefreshOutcome> {
    const stored = parseCredentials(read(CREDENTIALS_KEY));
    if (
      stored &&
      credentials &&
      stored.refreshToken !== credentials.refreshToken &&
      stored.refreshToken !== storedOwn
    ) {
      // Storage holds a pair this client did not put there: another tab's
      // rotation (a sibling or successor of this pairing), or another
      // pairing (#992). It is used only once the server confirms it.
      const own =
        successorsOf(storage).get(credentials.refreshToken) ===
        stored.refreshToken;
      const fresh =
        Date.parse(stored.accessTokenExpiresAt) - clock.now() >
        REFRESH_MARGIN_MS;
      if (fresh) {
        // No answer from the server (offline, a timeout, 429, 5xx) throws:
        // nothing is rotated or adopted, the working pair and the cached
        // payload stay, and the next attempt asks again after a backoff.
        // Presenting the pair in memory now could present a token another
        // tab already rotated, which after the retry window is reuse.
        if (own || (await verified(stored.accessToken))) {
          adopt(stored);
          return own ? "ok" : "replaced";
        }
        // Refused (ended by a rotation of another sibling): this client's
        // working pair goes on, and is stored over it.
      } else {
        // Due as well: the stored pair is rotated, not the one in memory,
        // so storage never keeps a pair this rotation ended. When the two
        // are siblings, the one in memory ends with it.
        const result = await rotateOnce(
          stored.refreshToken,
          stored.refreshToken,
        );
        if (result !== "revoked") {
          // This client goes on with the stored line: storage holds its
          // pair, also when it refuses the next one (#992).
          adopt(stored);
          const outcome = await settle(stored.refreshToken, result, false);
          return outcome === "ok" && !own ? "replaced" : outcome;
        }
        // Refused (an ended sibling): this client's own pair goes on.
      }
    }
    if (!credentials) {
      return "revoked";
    }
    const presented = credentials.refreshToken;
    /** The pair being rotated lives in memory only (storage refused it). */
    const memoryOnly = !persisted;
    /**
     * The pair the new one may replace in storage: the one rotated, or the
     * last one of this pairing stored before storage refused (#992).
     */
    const expected = persisted ? presented : storedOwn;
    const result = await rotateOnce(presented, expected);
    return settle(presented, result, memoryOnly);
  }

  /** Takes a rotation's result: the pair kept, stored or adopted. */
  async function settle(
    presented: string,
    result: Rotation,
    memoryOnly: boolean,
  ): Promise<RefreshOutcome> {
    if (memoryOnly) {
      // Nothing of this pairing in storage: memory is the only copy.
      if (credentials?.refreshToken !== presented) return "failed";
      if (result === "revoked") return "revoked";
      keep(result);
      return "ok";
    }
    if (result !== "revoked" && result.stored !== "moved") {
      // Stored, or storage refused it (or could not be read) while still
      // holding the old pair: the successor is kept, in memory then (#990).
      keep(result);
      return "ok";
    }
    // Storage no longer holds the pair this rotation started from: another
    // pairing replaced it (adopted, never wiped), a sibling of another tab
    // was written there, or it was cleared.
    const other = parseCredentials(read(CREDENTIALS_KEY));
    if (other && other.refreshToken !== presented) {
      if (result === "revoked") {
        adopt(other);
        return "replaced";
      }
      // Adopted only when the server confirms it (#992).
      const verdict = await accepted(other.accessToken);
      if (verdict === true) {
        adopt(other);
        return "replaced";
      }
      // Refused: a pair the server ended, likely by this very rotation (a
      // sibling); the new pair goes over it. Cannot tell: the working pair
      // goes on in memory, and the next refresh asks again.
      keep({
        pair: result.pair,
        stored:
          verdict === false && replaceStored(other.refreshToken, result.pair)
            ? "stored"
            : "unwritable",
      });
      return "ok";
    }
    if (result === "revoked") {
      return credentials?.refreshToken === presented ? "revoked" : "failed";
    }
    return "failed";
  }

  function adopt(pair: DeviceCredentials) {
    credentials = pair;
    persisted = true;
    storedOwn = pair.refreshToken;
  }

  /**
   * Whether the server accepts an access token: false on 401, null when
   * it cannot tell (offline, an error).
   */
  async function accepted(accessToken: string): Promise<boolean | null> {
    try {
      return await verified(accessToken);
    } catch {
      return null;
    }
  }

  /**
   * Whether the server accepts an access token, only from a definitive
   * answer (200 or 401); anything else (offline, a timeout, 429, 5xx)
   * throws, as a failed request does.
   */
  async function verified(accessToken: string): Promise<boolean> {
    const response = await request("/v1/device/me", {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    if (response.status === 401) return false;
    if (response.ok) return true;
    throw new HttpError(response.status);
  }

  /** Writes `pair` only while storage still holds `expected` (#992). */
  function replaceStored(expected: string, pair: DeviceCredentials): boolean {
    const saved = storedRefreshToken();
    return (
      saved.ok &&
      saved.token === expected &&
      write(CREDENTIALS_KEY, JSON.stringify(pair))
    );
  }

  /**
   * One rotation per refresh token in this tab: a kiosk that remounts
   * joins the one under way (#990).
   */
  function rotateOnce(
    presented: string,
    expected: string | null,
  ): Promise<Rotation> {
    const rotations = rotationsOf(storage);
    let rotation = rotations.get(presented);
    if (!rotation) {
      rotation = rotate(presented, expected).finally(() => {
        if (rotations.get(presented) === rotation) rotations.delete(presented);
      });
      rotations.set(presented, rotation);
    }
    return rotation;
  }

  function keep(result: Exclude<Rotation, "revoked">) {
    credentials = result.pair;
    persisted = result.stored === "stored";
    if (persisted) storedOwn = result.pair.refreshToken;
  }

  /**
   * Presents `presented` to the server and stores the new pair before the
   * rotation resolves (#990), only over `expected`, this pairing's pair in
   * storage (compare and set): a pairing replaced or cleared meanwhile
   * stays. `expected` null: only into an empty storage.
   */
  async function rotate(
    presented: string,
    expected: string | null,
  ): Promise<Rotation> {
    const response = await request("/v1/device/token", {
      method: "POST",
      body: { refreshToken: presented },
    });
    if (response.status === 401) {
      return "revoked";
    }
    if (!response.ok) {
      throw new HttpError(response.status);
    }
    const body = (await response.json()) as {
      credentials: DeviceCredentials;
    };
    successorsOf(storage).set(presented, body.credentials.refreshToken);
    const saved = storedRefreshToken();
    if (!saved.ok) {
      // Unreadable for now: the new pair is kept in memory, never dropped
      // (#992); the next rotation stores it once storage reads again.
      return { pair: body.credentials, stored: "unwritable" };
    }
    if (saved.token !== expected) {
      return { pair: body.credentials, stored: "moved" };
    }
    return {
      pair: body.credentials,
      stored: write(CREDENTIALS_KEY, JSON.stringify(body.credentials))
        ? "stored"
        : "unwritable",
    };
  }

  /**
   * `POST /v1/device/me/revoke` with the access token, refreshed first when
   * due and once after a 401. Best effort: 204 (revoked), 401 (revoked
   * already), 404 (an older server) and every failure end the same way.
   */
  /**
   * Returns "foreign" when storage turned out to hold an unrelated pairing
   * meanwhile (#990): that device is not this screen's to revoke.
   */
  async function revokeOnServer(): Promise<"foreign" | void> {
    const send = () =>
      request("/v1/device/me/revoke", {
        method: "POST",
        headers: { authorization: `Bearer ${credentials?.accessToken ?? ""}` },
      });
    try {
      // A rotation under way first: revoke with the newest pair (#990).
      const rotating = refreshing?.catch((): RefreshOutcome => "failed");
      const first = rotating ? await rotating : "ok";
      if (first === "revoked") return;
      if (first === "replaced") return "foreign";
      if (needsRefresh()) {
        const outcome = await refresh();
        if (outcome === "revoked") return;
        if (outcome === "replaced") return "foreign";
      }
      const response = await send();
      if (response.status === 401) {
        const outcome = await refresh();
        if (outcome === "replaced") return "foreign";
        if (outcome === "ok") await send();
      }
    } catch {
      // Offline: unpair locally only.
    }
  }

  function needsRefresh(): boolean {
    return (
      credentials !== null &&
      Date.parse(credentials.accessTokenExpiresAt) - clock.now() <=
        REFRESH_MARGIN_MS
    );
  }

  async function fetchDashboard(): Promise<void> {
    const at = epoch;
    const started = clock.now();
    /** This request asked a live server to hold it (#789). */
    let held = false;
    try {
      if (needsRefresh()) {
        const outcome = await refresh();
        if (at !== epoch) {
          return;
        }
        if (outcome === "revoked") {
          return enterPairing();
        }
      }
      const wanted = await dashboardSchema();
      if (at !== epoch) {
        return;
      }
      // None for a plain retry, during an outage or the cooldown.
      const wait =
        plainRetry || outage || clock.now() < liveCooldownUntil
          ? 0
          : liveWaitSeconds(state.dashboard);
      // Whether the server may hold this request: it asks for a wait, even
      // before any answer granted one (a cached ETag after a restart).
      held = wait > 0;
      let response = await getDashboard(wanted, wait);
      if (at !== epoch) {
        return;
      }
      if (response.status === 401) {
        // Expired early or rotated elsewhere: one refresh, one retry.
        const outcome = await refresh();
        if (at !== epoch) {
          return;
        }
        if (outcome === "revoked") {
          return enterPairing();
        }
        response = await getDashboard(wanted, wait);
        if (at !== epoch) {
          return;
        }
        if (response.status === 401) {
          // A fresh token refused: the device was revoked.
          return enterPairing();
        }
      }
      const now = clock.now();
      if (response.ok || response.status === 304) {
        if (plainRetry) {
          // The plain request worked where the held one was cut: poll
          // plainly for a while.
          liveCooldownUntil = now + LIVE_COOLDOWN_MS;
        }
        plainRetry = false;
        outage = false;
      }
      const live = response.headers.has(DEVICE_DASHBOARD_WAIT_HEADER);
      // Granted a wait: ask again at once (it answers the next change).
      const next = (dashboard: KioskDashboard) =>
        live
          ? Math.max(LIVE_MIN_CYCLE_MS - (now - started), 0)
          : refreshAfterMs(dashboard);
      if (response.status === 304 && state.dashboard) {
        failures = 0;
        update({ updatedAt: now, offline: false, lastError: null, live });
        cache(state.dashboard, now);
        schedule(next(state.dashboard), fetchDashboard);
        // Images that could not be loaded before are tried again.
        if (missingImages(state.dashboard)) {
          syncImages(state.dashboard, { download: true, prune: false });
        }
        return;
      }
      if (!response.ok) {
        throw new HttpError(response.status);
      }
      const payload: unknown = await response.json();
      if (at !== epoch) {
        return;
      }
      if (!isDashboard(payload, schemas)) {
        throw new Error("Unexpected dashboard response");
      }
      failures = 0;
      etag = response.headers.get("etag") ?? `"${payload.version}"`;
      cache(payload, now);
      update({
        dashboard: payload,
        updatedAt: now,
        offline: false,
        lastError: null,
        live,
      });
      schedule(next(payload), fetchDashboard);
      syncImages(payload, { download: true, prune: true });
    } catch (cause) {
      if (at !== epoch) {
        return;
      }
      if (held && cutByProxy(cause)) {
        // Perhaps a proxy that cuts idle requests: ask again at once,
        // without the wait, before calling the screen offline.
        plainRetry = true;
        schedule(0, fetchDashboard);
        return;
      }
      // Not a proxy then: the API is away. Ask plainly until it answers.
      outage = true;
      plainRetry = false;
      failures += 1;
      update({ offline: true, lastError: errorMessage(cause), live: false });
      schedule(backoffMs(failures), fetchDashboard);
    }
  }

  /**
   * The payload schema to ask for: the highest the page renders that
   * `/v1/server` lists, else 1 (a server from before slides). The answer is
   * kept for this page load (a deploy reloads the kiosk). When the server
   * info cannot be read, the schema of the payload on screen is kept, so an
   * outage never switches a slide screen back to tiles.
   */
  async function dashboardSchema(): Promise<KioskSchema> {
    if (schema !== null) {
      return schema;
    }
    try {
      const response = await request("/v1/server", {});
      if (!response.ok) {
        throw new HttpError(response.status);
      }
      const listed = serverDashboardSchemas(await response.json());
      schema =
        ([3, 2] as const).find(
          (candidate) =>
            schemas.includes(candidate) && listed.includes(candidate),
        ) ?? 1;
      return schema;
    } catch {
      return state.dashboard ? dashboardSchemaOf(state.dashboard) : 1;
    }
  }

  function getDashboard(wanted: KioskSchema, wait: number): Promise<Response> {
    // ETags are per schema: only offer one for the schema asked for.
    const current = state.dashboard;
    const sameSchema =
      current !== null && dashboardSchemaOf(current) === wanted;
    const query = [
      ...(wanted === 1
        ? []
        : // What the kiosk draws beyond its schema (#784).
          [`schema=${wanted}`, "features=measure_split,items,state,rows"]),
      ...(wait > 0 ? [`wait=${wait}`] : []),
    ];
    return request(
      `/v1/device/dashboard${query.length > 0 ? `?${query.join("&")}` : ""}`,
      {
        headers: {
          authorization: `Bearer ${credentials?.accessToken ?? ""}`,
          ...(etag && sameSchema ? { "if-none-match": etag } : {}),
        },
        waitMs: wait * 1000,
      },
    );
  }

  // ── Images (schema 2) ──────────────────────────────────────────────────

  function payloadImages(dashboard: KioskDashboard | null): DeviceImage[] {
    return dashboard &&
      (isSlidesDashboard(dashboard) || isFormatsDashboard(dashboard))
      ? dashboard.images.filter(usableImage)
      : [];
  }

  function missingImages(dashboard: KioskDashboard): boolean {
    return payloadImages(dashboard).some((image) => !loaded.has(image.sha256));
  }

  function releaseImages(keep: ReadonlySet<string> = new Set()) {
    for (const [sha256, url] of loaded) {
      if (!keep.has(sha256)) {
        blobUrls.revoke(url);
        loaded.delete(sha256);
      }
    }
  }

  function publishImages(images: readonly DeviceImage[]) {
    const ready = new Map<string, KioskImage>();
    for (const image of images) {
      const url = loaded.get(image.sha256);
      if (url) {
        ready.set(image.id, {
          id: image.id,
          url,
          width: image.width,
          height: image.height,
        });
      }
    }
    update({ images: ready });
  }

  async function downloadImage(image: DeviceImage): Promise<Blob | null> {
    if (!credentials) {
      return null;
    }
    try {
      const response = await request(image.url, {
        headers: {
          accept: image.contentType,
          authorization: `Bearer ${credentials.accessToken}`,
        },
      });
      // A refused or missing image stays missing until the next poll.
      return response.ok ? await response.blob() : null;
    } catch {
      return null;
    }
  }

  /**
   * Makes the payload's images showable: blob URLs already made are kept,
   * then Cache Storage, then (when `download`) the device API, one image
   * at a time. URLs of images the payload no longer references are
   * revoked; with `prune`, so are their cache entries.
   */
  function syncImages(
    dashboard: KioskDashboard,
    mode: { download: boolean; prune: boolean },
  ) {
    const at = epoch;
    const current = () => at === epoch && state.dashboard === dashboard;
    imageQueue = imageQueue.then(async () => {
      if (!current()) {
        return;
      }
      const images = payloadImages(dashboard);
      const hashes = new Set(images.map((image) => image.sha256));
      releaseImages(hashes);
      publishImages(images);
      for (const image of images) {
        if (loaded.has(image.sha256)) {
          continue;
        }
        let blob = await imageCache?.get(image.sha256).catch(() => null);
        let fresh = false;
        if (!blob && mode.download) {
          blob = await downloadImage(image);
          fresh = blob !== null;
        }
        if (!current()) {
          return;
        }
        if (!blob || loaded.has(image.sha256)) {
          continue;
        }
        if (fresh) {
          await imageCache?.put(image.sha256, blob).catch(() => undefined);
        }
        loaded.set(image.sha256, blobUrls.create(blob));
        publishImages(images);
      }
      if (mode.prune && current()) {
        await imageCache?.prune(hashes).catch(() => undefined);
      }
    });
  }

  /**
   * How long the server may hold a dashboard request (#789): at most its
   * cap, and at most one refresh, so a held request never looks like a
   * stalled poll (`pollShowsOffline`).
   */
  function liveWaitSeconds(dashboard: KioskDashboard | null): number {
    const refresh = dashboard
      ? refreshAfterMs(dashboard) / 1000
      : DEFAULT_REFRESH_AFTER_SECONDS;
    return Math.max(
      Math.floor(Math.min(DEVICE_DASHBOARD_MAX_WAIT_SECONDS, refresh)),
      0,
    );
  }

  function refreshAfterMs(dashboard: KioskDashboard): number {
    const seconds =
      dashboard.refreshAfterSec > 0
        ? dashboard.refreshAfterSec
        : DEFAULT_REFRESH_AFTER_SECONDS;
    return seconds * 1000;
  }

  function cache(payload: KioskDashboard, updatedAt: number) {
    const entry: CachedDashboard = { etag, payload, updatedAt };
    write(DASHBOARD_KEY, JSON.stringify(entry));
  }

  function scheduleHeartbeat(ms: number) {
    clock.clearTimeout(heartbeatTimer);
    const scheduledIn = epoch;
    heartbeatTimer = clock.setTimeout(() => {
      if (running && scheduledIn === epoch) {
        void sendHeartbeat().finally(() => {
          if (running && scheduledIn === epoch) {
            scheduleHeartbeat(HEARTBEAT_INTERVAL_MS);
          }
        });
      }
    }, ms);
  }

  function screenReport(): { screen?: DeviceScreen } {
    try {
      const screen = options.screen?.() ?? null;
      return screen ? { screen } : {};
    } catch {
      return {};
    }
  }

  async function sendHeartbeat(): Promise<void> {
    if (!credentials) {
      return;
    }
    try {
      await request("/v1/device/heartbeat", {
        method: "POST",
        headers: { authorization: `Bearer ${credentials.accessToken}` },
        body: {
          appVersion: kioskAppVersion(options.appVersion),
          uptimeSeconds: Math.max(
            Math.floor((clock.now() - startedAt) / 1000),
            0,
          ),
          lastError: state.lastError,
          ...screenReport(),
          platform: KIOSK_PLATFORM,
        },
      });
    } catch {
      // Best effort: the dashboard loop reports outages.
    }
  }

  return {
    start() {
      if (running) {
        return;
      }
      running = true;
      epoch += 1;
      startedAt = clock.now();
      credentials = parseCredentials(read(CREDENTIALS_KEY));
      persisted = credentials !== null;
      storedOwn = credentials?.refreshToken ?? null;
      if (!credentials) {
        enterPairing();
        return;
      }
      // The stored payload, or the one set aside to make room (#992).
      const setAside = setAsideByStorage.get(storage) ?? null;
      setAsideByStorage.delete(storage);
      const cached = parseCachedDashboard(
        read(DASHBOARD_KEY) ?? setAside,
        schemas,
      );
      etag = cached?.etag ?? null;
      failures = 0;
      update({
        phase: "paired",
        pairing: null,
        dashboard: cached?.payload ?? null,
        images: new Map(),
        updatedAt: cached?.updatedAt ?? null,
        pollingSince: clock.now(),
        offline: false,
        lastError: null,
      });
      // Offline start: the cached payload with its cached images. The
      // first poll downloads whatever is missing.
      if (cached) {
        syncImages(cached.payload, { download: false, prune: false });
      }
      startPairedLoops();
    },
    stop() {
      running = false;
      epoch += 1;
      stopTimers();
      abortDashboardRequests();
      releaseImages();
    },
    async unpair() {
      // The loops stop first; nothing else acts while the device is revoked.
      epoch += 1;
      stopTimers();
      abortDashboardRequests();
      // Another pairing in storage is not this screen's: kept as it is.
      const foreign = credentials
        ? (await revokeOnServer()) === "foreign"
        : false;
      if (running) {
        enterPairing(foreign);
      } else {
        epoch += 1;
        if (!foreign) forgetStored();
        credentials = null;
        persisted = false;
        storedOwn = null;
        etag = null;
        remove(DASHBOARD_KEY);
        releaseImages();
        void imageCache?.prune(new Set()).catch(() => undefined);
        update({
          phase: "starting",
          pairing: null,
          dashboard: null,
          images: new Map(),
          updatedAt: null,
          offline: false,
          lastError: null,
        });
      }
    },
    getState() {
      return state;
    },
  };
}
