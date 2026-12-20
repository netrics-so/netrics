import { createHash, randomInt } from "node:crypto";
import { withoutItems, withoutRows, withoutStates } from "./items-compat.js";
import { withoutMeasureSplits, type DeviceFeature } from "./measure-compat.js";

import type {
  ApproveDeviceRequest,
  CreatePairingResponse,
  Device,
  DeviceCredentials,
  DeviceDashboardResponse,
  DeviceDashboardV2Response,
  DeviceDashboardV3Response,
  DeviceHeartbeatRequest,
  DevicePlatform,
  DeviceSelfResponse,
  DisplayMode,
  LookupPairingResponse,
  PollPairingResponse,
  UpdateDeviceRequest,
} from "@netrics/contracts";
import {
  DEVICE_REVOKED,
  dashboardDataFiltersSchema,
  deviceFilterScopeSchema,
  devicePlatformSchema,
  deviceRotationSchema,
  deviceScopeSchema,
  deviceScreenSchema,
  displayModeSchema,
  itemsWidgetBindingSchema,
  stateWidgetBindingSchema,
  storedRowsWidgetBindingSchema,
  measureWidgetBindingSchema,
} from "@netrics/contracts";
import {
  approvePairing,
  claimPairing,
  countPairingFailures,
  countRecentPairings,
  findDashboard,
  findDashboardVersion,
  dashboardHasModelWidgets,
  findDevice,
  findPendingPairing,
  findWorkspace,
  insertAuditEvent,
  insertDevice,
  insertPairing,
  issueDeviceTokens,
  lockDashboardArchive,
  listDevices,
  pruneStalePairings,
  readPairing,
  recordDeviceHeartbeat,
  recordPairingFailure,
  revokeDevice,
  rotateDeviceRefreshToken,
  updateDevice,
  withWorkspace,
  type Database,
  type DeviceRow,
  rethrowWorkspaceGone,
} from "@netrics/database";
import {
  dashboardModelQuery,
  dataWidgetCost,
  resolveLocale,
  validateDeviceFilterScope,
  DataProcessingError,
  type DeviceFilterScope,
  type Locale,
  measureQueryBinding,
} from "@netrics/domain";

import { generatePrincipalToken, generateToken, hashToken } from "../tokens.js";
import type { CredentialKeyring } from "../credentials.js";
import type { FreshnessManifests } from "../dashboards/freshness.js";
import { storedReviewsKey } from "../reviews/latest.js";
import {
  buildDeviceDashboard,
  buildDeviceDashboardV2,
  buildDeviceDashboardV3,
  withDevice,
  type DeviceDashboardV3Content,
  type TileErrorLogger,
} from "./dashboard.js";
import {
  createPayloadCache,
  DEVICE_PAYLOAD_CACHE_MS,
} from "./payload-cache.js";

// Device pairing and credentials (ADR 0011).

/** How long a code can be approved. */
export const PAIRING_TTL_MS = 10 * 60 * 1000;
export const PAIRING_POLL_INTERVAL_SECONDS = 5;
/** New pairings per client IP and window. */
export const PAIRING_RATE_LIMIT = { max: 10, windowMs: 10 * 60 * 1000 };
/** Failed approvals per user and window before 429. */
export const APPROVAL_FAILURE_LIMIT = { max: 10, windowMs: 15 * 60 * 1000 };
export const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000;
export const REFRESH_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;
/**
 * How long a rotated refresh token may come back as a retry (the device
 * lost the response, or two browser tabs rotated it) before it counts as
 * reuse. A retry issues a sibling pair and keeps the earlier ones (#992).
 */
export const REFRESH_RETRY_WINDOW_SECONDS = 5 * 60;
/** Expired pairings and failed approvals are deleted after a day. */
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

/** No look-alikes: 0/O, 1/I/L, 2/Z, 5/S, 8/B are left out. */
export const CODE_ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679";
const CODE_LENGTH = 8;

type ErrorStatus = 400 | 401 | 404 | 409 | 410 | 429;

export type Result<T> =
  { ok: true; value: T } | { ok: false; status: ErrorStatus; error: string };

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function fail<T>(status: ErrorStatus, error: string): Result<T> {
  return { ok: false, status, error };
}

export function generatePairingCode(): string {
  let code = "";
  for (let index = 0; index < CODE_LENGTH; index += 1) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** The code as stored (hashed): upper case, without spaces and dashes. */
export function normalizePairingCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, "");
}

/**
 * Where the TV's QR code points. A pairing URL that is just an origin (the
 * hosted https://netrics.tv) takes the code as its path, netrics.tv/ABCD-EFGH;
 * any other URL (a self-hosted <WEB_ORIGIN>/devices/approve) gets ?code=.
 */
export function approveUrlFor(pairingUrl: string, code: string): string {
  const url = new URL(pairingUrl);
  if (url.pathname === "/" && url.search === "" && url.hash === "") {
    return `${url.origin}/${encodeURIComponent(code)}`;
  }
  url.searchParams.set("code", code);
  return url.toString();
}

/**
 * A device's screen settings as the API shows them. The database checks
 * both columns; the fallbacks only guard against a value a later migration
 * might add before this code knows it.
 */
export function deviceSettings(
  row: DeviceRow,
): Pick<Device, "rotation" | "displayMode"> {
  const rotation = deviceRotationSchema.safeParse(row.rotation);
  const displayMode = displayModeSchema.safeParse(row.displayMode);
  return {
    rotation: rotation.success ? rotation.data : 0,
    displayMode: displayMode.success ? displayMode.data : "screen",
  };
}

/**
 * The display mode a new device starts with (ADR 0021): scroll view for an
 * iPhone, screen view for everything else, including devices that report
 * no platform. Only a default; the device setting changes it later.
 */
export function defaultDisplayMode(
  platform: DevicePlatform | null,
): DisplayMode {
  return platform === "ios" ? "scroll" : "screen";
}

/** A stored platform; null for none (and, defensively, an unknown one). */
function storedPlatform(value: string | null): DevicePlatform | null {
  const platform = devicePlatformSchema.safeParse(value);
  return platform.success ? platform.data : null;
}

/**
 * The stored fixed scope of a screen (#500); {} for none. A stored scope
 * that no longer reads is never treated as "no scope": computing the
 * payload fails instead.
 */
export function storedScope(row: DeviceRow): DeviceFilterScope {
  if (row.scope === null) {
    return {};
  }
  const scope = deviceScopeSchema.safeParse(row.scope);
  if (!scope.success) {
    throw new Error("device scope unreadable");
  }
  return scope.data.values as DeviceFilterScope;
}

/**
 * Whether `values` can be the fixed scope of a screen on `dashboard`: every
 * entry names one of its shared filters, restricts something of the right
 * type, and every widget that reads data follows it. Widgets that cannot
 * follow shared filters (older observation, goal and review widgets) or
 * measure widgets that exclude a scoped filter make the scope inapplicable,
 * as for a dashboard's own fixed scope; disabled slides count, since they
 * can be enabled later.
 */
export function validateScope(
  dashboard: NonNullable<Awaited<ReturnType<typeof findDashboard>>>,
  values: DeviceFilterScope,
): string | null {
  const filters = dashboardDataFiltersSchema.safeParse(
    dashboard.dataFilters ?? [],
  );
  if (!filters.success) {
    return "device_scope_filter_unknown";
  }
  try {
    validateDeviceFilterScope(filters.data, values);
    for (const widget of dashboard.slides.flatMap((slide) => slide.widgets)) {
      if (widget.type === "measure") {
        dashboardModelQuery(
          filters.data,
          {},
          measureQueryBinding(
            measureWidgetBindingSchema.parse(widget.modelBinding),
          ),
          1,
          "first",
          values,
        );
      } else if (widget.type === "rows") {
        // Follows shared filters through its source's mappings (#948).
        const binding = storedRowsWidgetBindingSchema.parse(
          widget.modelBinding,
        );
        dashboardModelQuery(
          filters.data,
          {},
          {
            ...binding.source,
            measureIds: [],
            groupBy: [],
            exclusions: binding.exclusions,
          },
          1,
          "first",
          values,
        );
      } else if (widget.type === "items" || widget.type === "state") {
        // Follows shared filters like a measure widget (#810, #875).
        const binding = (
          widget.type === "items"
            ? itemsWidgetBindingSchema
            : stateWidgetBindingSchema
        ).parse(widget.modelBinding);
        dashboardModelQuery(
          filters.data,
          {},
          {
            modelId: binding.modelId,
            measureIds: [],
            groupBy: [],
            exclusions: binding.exclusions,
          },
          1,
          "first",
          values,
        );
      } else if (dataWidgetCost(widget.type) > 0) {
        return "device_scope_not_applicable";
      }
    }
  } catch (error) {
    rethrowWorkspaceGone(error);
    return error instanceof DataProcessingError &&
      error.code.startsWith("device_scope_")
      ? error.code
      : "device_scope_not_applicable";
  }
  return null;
}

/** Part of the payload memo key: screens with different scopes never share. */
function scopeKey(scope: DeviceFilterScope): string {
  return Object.keys(scope).length === 0
    ? "-"
    : createHash("sha256").update(JSON.stringify(scope)).digest("hex");
}

export function presentDevice(row: DeviceRow): Device {
  const screen =
    row.screen === null ? null : deviceScreenSchema.safeParse(row.screen);
  return {
    id: row.id,
    name: row.name,
    dashboardId: row.dashboardId,
    ...deviceSettings(row),
    screen: screen?.success ? screen.data : null,
    platform: storedPlatform(row.platform),
    scope: deviceScopeSchema.safeParse(row.scope).data ?? null,
    createdAt: row.createdAt.toISOString(),
    lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    heartbeat:
      row.lastHeartbeatAt && row.appVersion !== null
        ? {
            at: row.lastHeartbeatAt.toISOString(),
            appVersion: row.appVersion,
            uptimeSeconds: row.uptimeSeconds ?? 0,
            lastError: row.lastError,
          }
        : null,
  };
}

/** Longest device-reported error kept. */
export const MAX_DEVICE_ERROR_LENGTH = 500;

export interface DeviceServiceDeps {
  db: Database;
  dataPolicy?: import("@netrics/domain").DataPolicy;
  pairingUrl: string;
  now?: () => Date;
  /** NETRICS_EXCHANGE_RATES: display-currency conversion (#191). */
  exchangeRates?: boolean;
  /**
   * How long a computed dashboard payload is reused by every screen that
   * shows it (default 30 s); 0 computes it on every request.
   */
  payloadCacheMs?: number;
  /**
   * NETRICS_DEFAULT_LOCALE: the language of screens whose workspace has no
   * screen language (ADR 0016 section 3).
   */
  defaultLocale?: Locale | null;
  /**
   * Opens stored envelopes, only to tell whether a connection holds a
   * reviews key (latest-review widgets, ADR 0019 section 12).
   */
  credentialKeyring?: CredentialKeyring;
  /**
   * The connector registry: the freshness streams of widgets' connectors
   * (ADR 0025). Absent: no widget has `freshness`.
   */
  registry?: FreshnessManifests;
}

/** The device dashboard payload in schema 1, 2 or 3 (ADR 0015, ADR 0017). */
export type DeviceDashboardPayload =
  | DeviceDashboardResponse
  | DeviceDashboardV2Response
  | DeviceDashboardV3Response;

/** A payload schema the server answers (`dashboardSchemas`). */
export type DeviceDashboardSchema = 1 | 2 | 3;

export function createDeviceService(deps: DeviceServiceDeps) {
  const { db } = deps;
  const now = deps.now ?? (() => new Date());
  const payloads = createPayloadCache({
    ttlMs: deps.payloadCacheMs ?? DEVICE_PAYLOAD_CACHE_MS,
    now: () => now().getTime(),
  });

  return {
    /**
     * A new pairing for an unauthenticated device, rate-limited per IP.
     * The platform it reports (#406) is kept for the approval.
     */
    async createPairing(
      clientIp: string,
      platform: DevicePlatform | null = null,
    ): Promise<Result<CreatePairingResponse>> {
      const at = now();
      const clientKey = hashToken(`pairing:${clientIp}`);
      const recent = await countRecentPairings(
        db,
        clientKey,
        new Date(at.getTime() - PAIRING_RATE_LIMIT.windowMs),
      );
      if (recent >= PAIRING_RATE_LIMIT.max) {
        return fail(429, "too_many_requests");
      }
      // Pairings and failed approvals are only needed briefly.
      await pruneStalePairings(db, new Date(at.getTime() - STALE_AFTER_MS));
      const pollSecret = generateToken();
      // A code collision with a live pairing is astronomically unlikely;
      // the unique index turns it into a retry.
      for (let attempt = 0; ; attempt += 1) {
        const code = generatePairingCode();
        try {
          const pairing = await insertPairing(db, {
            codeHash: hashToken(normalizePairingCode(code)),
            pollSecretHash: hashToken(pollSecret),
            clientKey,
            expiresAt: new Date(at.getTime() + PAIRING_TTL_MS),
            platform,
          });
          return ok({
            pairingId: pairing.id,
            code,
            pollSecret,
            expiresAt: pairing.expiresAt.toISOString(),
            pollIntervalSeconds: PAIRING_POLL_INTERVAL_SECONDS,
            pairingUrl: deps.pairingUrl,
            approveUrl: approveUrlFor(deps.pairingUrl, code),
          });
        } catch (error) {
          if (attempt >= 2) throw error;
        }
      }
    },

    /**
     * A pending code's platform, so the approve form can suggest a name
     * (#406). Limited and counted like approvals: unknown, expired and used
     * codes answer 404 and count as failures, so the lookup is no cheaper a
     * way to guess codes than approving.
     */
    async lookup(
      userId: string,
      code: string,
    ): Promise<Result<LookupPairingResponse["pairing"]>> {
      const at = now();
      const failures = await countPairingFailures(
        db,
        userId,
        new Date(at.getTime() - APPROVAL_FAILURE_LIMIT.windowMs),
      );
      if (failures >= APPROVAL_FAILURE_LIMIT.max) {
        return fail(429, "too_many_attempts");
      }
      const pairing = await findPendingPairing(
        db,
        hashToken(normalizePairingCode(code)),
        at,
      );
      if (!pairing) {
        await recordPairingFailure(db, userId);
        return fail(404, "pairing_not_found");
      }
      return ok({ platform: storedPlatform(pairing.platform) });
    },

    /**
     * Approves a code for a new device in the caller's workspace. Unknown,
     * expired and already used codes all answer 404 and count as failures.
     * The device takes the pairing's platform and the display mode for it.
     */
    async approve(
      actor: { workspaceId: string; userId: string },
      body: ApproveDeviceRequest,
    ): Promise<Result<Device>> {
      const at = now();
      const failures = await countPairingFailures(
        db,
        actor.userId,
        new Date(at.getTime() - APPROVAL_FAILURE_LIMIT.windowMs),
      );
      if (failures >= APPROVAL_FAILURE_LIMIT.max) {
        return fail(429, "too_many_attempts");
      }
      const pairing = await findPendingPairing(
        db,
        hashToken(normalizePairingCode(body.code)),
        at,
      );
      if (!pairing) {
        await recordPairingFailure(db, actor.userId);
        return fail(404, "pairing_not_found");
      }
      const result = await withWorkspace(
        db,
        { workspaceId: actor.workspaceId, userId: actor.userId },
        async (tx): Promise<Result<DeviceRow>> => {
          if (body.dashboardId) {
            const dashboard = await lockDashboardArchive(
              tx,
              actor.workspaceId,
              body.dashboardId,
            );
            if (!dashboard) return fail(404, "dashboard_not_found");
            // Replaced by an updated store-template copy (11E).
            if (dashboard.archivedAt) return fail(409, "dashboard_archived");
            // An archived project takes no new screens (#648).
            if (dashboard.projectArchivedAt) {
              return fail(409, "project_archived");
            }
          }
          const platform = storedPlatform(pairing.platform);
          const device = await insertDevice(tx, {
            workspaceId: actor.workspaceId,
            name: body.name,
            dashboardId: body.dashboardId,
            approvedByUserId: actor.userId,
            platform,
            displayMode: defaultDisplayMode(platform),
          });
          const approved = await approvePairing(tx, {
            pairingId: pairing.id,
            workspaceId: actor.workspaceId,
            deviceId: device.id,
            now: at,
          });
          if (!approved) {
            // Approved elsewhere or expired since the lookup: undo the device.
            throw new PairingRaceError();
          }
          await insertAuditEvent(tx, {
            workspaceId: actor.workspaceId,
            actorUserId: actor.userId,
            action: "device.approved",
            target: device.id,
            metadata: {
              name: device.name,
              dashboardId: device.dashboardId,
              platform: device.platform,
            },
          });
          return ok(device);
        },
      ).catch((error: unknown) => {
        if (error instanceof PairingRaceError) {
          return fail<DeviceRow>(404, "pairing_not_found");
        }
        throw error;
      });
      return result.ok ? ok(presentDevice(result.value)) : result;
    },

    /**
     * The device's poll. The first poll after approval receives the
     * credentials; the pairing is spent afterwards.
     */
    async poll(input: {
      pairingId: string;
      pollSecret: string;
    }): Promise<Result<PollPairingResponse>> {
      const at = now();
      const pollSecretHash = hashToken(input.pollSecret);
      const state = await readPairing(db, {
        pairingId: input.pairingId,
        pollSecretHash,
        now: at,
      });
      switch (state.status) {
        case "unknown":
          return fail(404, "pairing_not_found");
        case "expired":
          return fail(410, "pairing_expired");
        case "claimed":
          return fail(410, "pairing_claimed");
        case "pending":
          return ok({
            status: "pending",
            expiresAt: state.expiresAt.toISOString(),
          });
      }
      const { workspaceId, deviceId } = state;
      return withWorkspace(db, { workspaceId }, async (tx) => {
        const device = await findDevice(tx, workspaceId, deviceId);
        if (!device || device.revokedAt) {
          return fail<PollPairingResponse>(410, "pairing_claimed");
        }
        const claimed = await claimPairing(tx, {
          pairingId: input.pairingId,
          pollSecretHash,
          now: at,
        });
        if (!claimed) {
          return fail<PollPairingResponse>(410, "pairing_claimed");
        }
        const accessToken = generatePrincipalToken();
        const refreshToken = generatePrincipalToken();
        const accessExpiresAt = new Date(at.getTime() + ACCESS_TOKEN_TTL_MS);
        const refreshExpiresAt = new Date(at.getTime() + REFRESH_TOKEN_TTL_MS);
        await issueDeviceTokens(tx, {
          deviceId,
          workspaceId,
          name: device.name,
          accessHash: hashToken(accessToken),
          accessExpiresAt,
          refreshHash: hashToken(refreshToken),
          refreshExpiresAt,
        });
        return ok<PollPairingResponse>({
          status: "approved",
          device: { id: device.id, name: device.name },
          credentials: {
            accessToken,
            accessTokenExpiresAt: accessExpiresAt.toISOString(),
            refreshToken,
            refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
          },
        });
      });
    },

    async list(workspaceId: string): Promise<Device[]> {
      const rows = await withWorkspace(db, { workspaceId }, (tx) =>
        listDevices(tx, workspaceId),
      );
      return rows.map(presentDevice);
    },

    /** Revokes the device and all its tokens; the next request gets 401. */
    async revoke(
      actor: { workspaceId: string; userId: string },
      deviceId: string,
    ): Promise<Result<Device>> {
      return withWorkspace(
        db,
        { workspaceId: actor.workspaceId, userId: actor.userId },
        async (tx) => {
          const revoked = await revokeDevice(tx, actor.workspaceId, deviceId);
          const device = await findDevice(tx, actor.workspaceId, deviceId);
          if (!device) {
            return fail<Device>(404, "device_not_found");
          }
          if (revoked) {
            await insertAuditEvent(tx, {
              workspaceId: actor.workspaceId,
              actorUserId: actor.userId,
              action: "device.revoked",
              target: deviceId,
              metadata: { name: device.name },
            });
          }
          return ok(presentDevice(device));
        },
      );
    },
    /**
     * Settings → Unpair on the device itself (ADR 0021): revokes the calling
     * device and all its tokens in one transaction, audited with the device
     * as actor (no user; `by: "device"`). The token that authorized the call
     * is revoked with the rest, so a repeat gets 401 from the device guard;
     * one that races past the guard finds the device revoked and gets 401
     * too, without a second audit event.
     */
    async selfRevoke(principal: {
      workspaceId: string;
      deviceId: string;
    }): Promise<Result<null>> {
      const { workspaceId, deviceId } = principal;
      return withWorkspace(db, { workspaceId }, async (tx) => {
        const device = await findDevice(tx, workspaceId, deviceId);
        if (!device || !(await revokeDevice(tx, workspaceId, deviceId))) {
          return fail<null>(401, "unauthorized");
        }
        await insertAuditEvent(tx, {
          workspaceId,
          actorUserId: null,
          action: "device.revoked",
          target: deviceId,
          metadata: { name: device.name, by: "device", reason: "unpaired" },
        });
        return ok(null);
      });
    },

    /**
     * Exchanges a refresh token for a new pair. A refresh token that comes
     * back after it was replaced revokes the device, unless it is a retry:
     * then a sibling pair is issued (ADR 0011, #992).
     */
    async refresh(refreshToken: string): Promise<Result<DeviceCredentials>> {
      const at = now();
      const accessToken = generatePrincipalToken();
      const nextRefreshToken = generatePrincipalToken();
      const accessExpiresAt = new Date(at.getTime() + ACCESS_TOKEN_TTL_MS);
      const refreshExpiresAt = new Date(at.getTime() + REFRESH_TOKEN_TTL_MS);
      const outcome = await rotateDeviceRefreshToken(db, {
        refreshHash: hashToken(refreshToken),
        accessHash: hashToken(accessToken),
        accessExpiresAt,
        newRefreshHash: hashToken(nextRefreshToken),
        refreshExpiresAt,
        retryWindowSeconds: REFRESH_RETRY_WINDOW_SECONDS,
      });
      if (outcome.status === "reused") {
        // Its tokens are already revoked; mark the device so it shows up.
        await withWorkspace(
          db,
          { workspaceId: outcome.workspaceId },
          async (tx) => {
            if (await revokeDevice(tx, outcome.workspaceId, outcome.deviceId)) {
              await insertAuditEvent(tx, {
                workspaceId: outcome.workspaceId,
                actorUserId: null,
                action: "device.revoked",
                target: outcome.deviceId,
                metadata: { reason: "refresh_token_reuse" },
              });
            }
          },
        );
        return fail(401, "unauthorized");
      }
      if (outcome.status === "invalid") {
        return fail(401, "unauthorized");
      }
      return ok({
        accessToken,
        accessTokenExpiresAt: accessExpiresAt.toISOString(),
        refreshToken: nextRefreshToken,
        refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
      });
    },

    /** The calling device (after the device guard). */
    async self(principal: {
      workspaceId: string;
      deviceId: string;
    }): Promise<Result<DeviceSelfResponse["device"]>> {
      const device = await withWorkspace(
        db,
        { workspaceId: principal.workspaceId },
        (tx) => findDevice(tx, principal.workspaceId, principal.deviceId),
      );
      if (!device || device.revokedAt) {
        return fail(401, "unauthorized");
      }
      return ok({
        id: device.id,
        name: device.name,
        dashboardId: device.dashboardId,
        ...deviceSettings(device),
      });
    },

    /**
     * The read model of the calling device's dashboard (ADR 0007), in
     * schema 1, 2 (ADR 0015 section 7) or 3 (ADR 0017 section 9).
     * Computed inside the device's workspace transaction, and reused for
     * up to 30 s per (workspace, dashboard, dashboard version, schema,
     * language, change generation). Schema 3 adds the device's settings
     * after the reused part, so they are in its version without splitting
     * the memo per device.
     * Labels are in the workspace's screen language, else the instance
     * default (ADR 0016).
     */
    async dashboard(
      principal: { workspaceId: string; deviceId: string },
      log?: TileErrorLogger,
      schema: DeviceDashboardSchema = 1,
      /** What the client draws beyond its schema (`?features=`, #784). */
      features: ReadonlySet<DeviceFeature> = new Set(),
      /**
       * The workspace's change generation (#789, ScreenChanges), taken by
       * the caller before this call: part of the memo key, so a change
       * notified after it is never answered from a payload built before.
       * Read before the transaction's snapshot, never inside it: a change
       * that commits between the two would otherwise be keyed as seen.
       */
      generation = "",
    ): Promise<Result<DeviceDashboardPayload>> {
      const { workspaceId } = principal;
      return withWorkspace(
        db,
        { workspaceId },
        async (tx) => {
          const device = await findDevice(tx, workspaceId, principal.deviceId);
          if (!device || device.revokedAt) {
            return fail<DeviceDashboardPayload>(401, "unauthorized");
          }
          const workspace = await findWorkspace(tx, workspaceId);
          const locale = resolveLocale([
            workspace?.screenLocale,
            deps.defaultLocale,
          ]);
          const keyring = deps.credentialKeyring;
          // From the device row only: a device cannot send or widen it.
          const scope = storedScope(device);
          const options = {
            now: now(),
            scope,
            locale,
            // Rows widgets are read only for clients that draw them (#948).
            skipRows: !features.has("rows"),
            exchangeRates: deps.exchangeRates ?? false,
            ...(deps.dataPolicy ? { dataPolicy: deps.dataPolicy } : {}),
            ...(deps.registry ? { freshness: deps.registry } : {}),
            ...(log ? { log } : {}),
            ...(keyring
              ? {
                  reviewsKey: (row: Parameters<typeof storedReviewsKey>[0]) =>
                    storedReviewsKey(row, keyring),
                }
              : {}),
          };
          const build = (): Promise<
            | DeviceDashboardResponse
            | DeviceDashboardV2Response
            | DeviceDashboardV3Content
          > =>
            schema === 3
              ? buildDeviceDashboardV3(
                  tx,
                  workspaceId,
                  device.dashboardId,
                  options,
                )
              : schema === 2
                ? buildDeviceDashboardV2(
                    tx,
                    workspaceId,
                    device.dashboardId,
                    options,
                  )
                : buildDeviceDashboard(
                    tx,
                    workspaceId,
                    device.dashboardId,
                    options,
                  );
          const version = device.dashboardId
            ? await findDashboardVersion(tx, workspaceId, device.dashboardId)
            : null;
          const key = [
            workspaceId,
            device.dashboardId,
            version,
            generation,
            schema,
            locale,
            scopeKey(scope),
          ].join(":");
          // Semantic payloads carry expiring source generations and live model releases.
          // Bypass the legacy TTL cache until it can key and expire by the full source vector.
          const semantic = device.dashboardId
            ? await dashboardHasModelWidgets(
                tx,
                workspaceId,
                device.dashboardId,
              )
            : false;
          const built =
            version === null || semantic
              ? await build()
              : await payloads.get(key, build);
          // Older screens draw a grouped value view as its first row: they
          // get the total alone (#784).
          const split = features.has("measure_split")
            ? built
            : withoutMeasureSplits(built);
          // Screens that do not know the latest-items widget get a text in
          // its place, and none of its images (#810).
          const withItems = features.has("items")
            ? split
            : withoutItems(split, locale);
          // Likewise the state widget (#875).
          const withStates = features.has("state")
            ? withItems
            : withoutStates(withItems, locale);
          // And the rows widget (#948).
          const payload = features.has("rows")
            ? withStates
            : withoutRows(withStates, locale);
          return ok<DeviceDashboardPayload>(
            "schema" in payload && payload.schema === 3
              ? withDevice(payload, deviceSettings(device))
              : payload,
          );
        },
        { isolationLevel: "repeatable read" },
      );
    },

    /**
     * Stores the device's heartbeat. The error text is kept short. A
     * heartbeat without `screen` (older apps) keeps the last reported one;
     * `platform` fills in a device without one and never replaces it.
     */
    async heartbeat(
      principal: { workspaceId: string; deviceId: string },
      body: DeviceHeartbeatRequest,
    ): Promise<Result<null>> {
      const lastError =
        body.lastError?.trim().slice(0, MAX_DEVICE_ERROR_LENGTH) || null;
      const stored = await withWorkspace(
        db,
        { workspaceId: principal.workspaceId },
        (tx) =>
          recordDeviceHeartbeat(tx, principal.workspaceId, principal.deviceId, {
            appVersion: body.appVersion,
            uptimeSeconds: body.uptimeSeconds,
            lastError,
            // Parsed and bounded by the contract; unknown keys are gone.
            ...(body.screen ? { screen: body.screen } : {}),
            ...(body.platform ? { platform: body.platform } : {}),
          }),
      );
      return stored ? ok(null) : fail(401, "unauthorized");
    },

    /**
     * Renames a device, assigns another dashboard or changes its screen
     * settings (rotation, display mode).
     */
    async update(
      actor: { workspaceId: string; userId: string },
      deviceId: string,
      body: UpdateDeviceRequest,
    ): Promise<Result<Device>> {
      return withWorkspace(
        db,
        { workspaceId: actor.workspaceId, userId: actor.userId },
        async (tx) => {
          // Under a share lock: a concurrent template swap archiving it
          // either moves this screen too or is seen here (11E), and so is a
          // concurrent archive of its project (#648).
          const assigned = body.dashboardId
            ? await lockDashboardArchive(
                tx,
                actor.workspaceId,
                body.dashboardId,
              )
            : null;
          if (body.dashboardId && !assigned) {
            return fail<Device>(404, "dashboard_not_found");
          }
          const current = await findDevice(tx, actor.workspaceId, deviceId, {
            forUpdate: true,
          });
          if (!current) {
            return fail<Device>(404, "device_not_found");
          }
          // A revoked screen shows nothing and takes no changes, whatever
          // the request holds (#1271). Read under the row lock above: a
          // revocation either committed before (and is seen here) or waits
          // until this update is done; updateDevice checks it once more.
          if (current.revokedAt) {
            return fail<Device>(409, DEVICE_REVOKED);
          }
          // An archived dashboard (replaced by an updated store-template
          // copy, 11E) takes no new screens; one already on it keeps it.
          if (
            assigned?.archivedAt &&
            body.dashboardId !== current.dashboardId
          ) {
            return fail<Device>(409, "dashboard_archived");
          }
          // Nor does an archived project's dashboard (#648); screens on it
          // keep it. A template swap moves screens on its own path.
          if (
            assigned?.projectArchivedAt &&
            body.dashboardId !== current.dashboardId
          ) {
            return fail<Device>(409, "project_archived");
          }
          const dashboardId =
            body.dashboardId !== undefined
              ? body.dashboardId
              : current.dashboardId;
          // A scope belongs to its dashboard: another dashboard's filters
          // are other filters, so the scope is never carried over silently.
          if (
            body.scope === undefined &&
            current.scope !== null &&
            dashboardId !== current.dashboardId
          ) {
            return fail<Device>(409, "device_scope_dashboard_changed");
          }
          let scope: DeviceRow["scope"] | undefined;
          if (body.scope === null) {
            scope = null;
          } else if (body.scope !== undefined) {
            const dashboard = dashboardId
              ? await findDashboard(tx, actor.workspaceId, dashboardId)
              : null;
            if (!dashboard) {
              return fail<Device>(400, "device_scope_dashboard_required");
            }
            const values = deviceFilterScopeSchema.parse(
              body.scope.values,
            ) as DeviceFilterScope;
            const problem = validateScope(dashboard, values);
            if (problem) {
              return fail<Device>(400, problem);
            }
            scope = { dashboardId: dashboard.id, values };
          }
          const changes = {
            ...(body.name !== undefined ? { name: body.name } : {}),
            ...(body.dashboardId !== undefined
              ? { dashboardId: body.dashboardId }
              : {}),
            ...(body.rotation !== undefined ? { rotation: body.rotation } : {}),
            ...(body.displayMode !== undefined
              ? { displayMode: body.displayMode }
              : {}),
            ...(scope !== undefined ? { scope } : {}),
          };
          const device = await updateDevice(
            tx,
            actor.workspaceId,
            deviceId,
            changes,
          );
          if (!device) {
            // Cannot happen under the row lock (checked above); kept as a
            // second guard, not as the decision.
            return fail<Device>(409, DEVICE_REVOKED);
          }
          await insertAuditEvent(tx, {
            workspaceId: actor.workspaceId,
            actorUserId: actor.userId,
            action: "device.updated",
            target: deviceId,
            metadata: changes,
          });
          return ok(presentDevice(device));
        },
      );
    },
  };
}

class PairingRaceError extends Error {
  constructor() {
    super("pairing approved or expired concurrently");
    this.name = "PairingRaceError";
  }
}

export type DeviceService = ReturnType<typeof createDeviceService>;
