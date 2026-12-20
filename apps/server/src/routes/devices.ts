import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";

import { deviceFeatures } from "../devices/measure-compat.js";

import {
  DEVICE_API_VERSION,
  DEVICE_DASHBOARD_MAX_WAIT_SECONDS,
  DEVICE_DASHBOARD_SCHEMAS,
  DEVICE_DASHBOARD_WAIT_HEADER,
  approveDeviceRequestSchema,
  createPairingRequestSchema,
  createPairingResponseSchema,
  deviceDashboardQuerySchema,
  deviceDashboardResponseSchema,
  deviceDashboardV2ResponseSchema,
  deviceDashboardV3ResponseSchema,
  deviceHeartbeatRequestSchema,
  deviceListResponseSchema,
  deviceResponseSchema,
  deviceSelfResponseSchema,
  lookupPairingRequestSchema,
  lookupPairingResponseSchema,
  pollPairingRequestSchema,
  pollPairingResponseSchema,
  refreshDeviceTokenRequestSchema,
  refreshDeviceTokenResponseSchema,
  serverInfoResponseSchema,
  updateDeviceErrorResponseSchema,
  updateDeviceRequestSchema,
} from "@netrics/contracts";
import type { Database } from "@netrics/database";
import { can, type Locale, type WorkspaceAction } from "@netrics/domain";

import type { AuthService } from "../auth/index.js";
import type { CredentialKeyring } from "../credentials.js";
import type { ScreenChanges } from "../devices/screen-changes.js";
import {
  createDeviceService,
  type DeviceDashboardPayload,
  type Result,
} from "../devices/service.js";
import {
  parseBody,
  resolveAccess,
  sendError,
  type WorkspaceAccess,
} from "./access.js";
import { routeSchema } from "./openapi.js";
import type { FreshnessManifests } from "../dashboards/freshness.js";
import type { DeviceRateLimiter } from "./device-rate-limit.js";
import { createRequireDevice } from "./principal.js";
import { createRequireSession } from "./session.js";

// HTTP layer for devices and pairing (ADR 0010, ADR 0011).

export interface DeviceRouteDeps {
  dataPolicy?: import("@netrics/domain").DataPolicy;
  authService: AuthService;
  db: Database;
  pairingUrl: string;
  version: string;
  /** NETRICS_EXCHANGE_RATES: display-currency conversion (#191). */
  exchangeRates?: boolean;
  /** Reuse of computed dashboard payloads; default 30 s, 0 for none. */
  payloadCacheMs?: number;
  /** NETRICS_DEFAULT_LOCALE: screens of workspaces without a language. */
  defaultLocale?: Locale | null;
  /** Opens stored envelopes: whether a connection holds a reviews key. */
  credentialKeyring?: CredentialKeyring;
  /** The connector registry: widgets' freshness (ADR 0025). */
  registry?: FreshnessManifests;
  /** The device API's request limit, shared with the image routes (#829). */
  deviceLimiter?: DeviceRateLimiter;
  /**
   * Changes of workspaces as the database notifies them (#789): without
   * it, payload requests never wait.
   */
  screenChanges?: ScreenChanges;
}

const deviceParamsSchema = z.object({ deviceId: z.uuid() });

/**
 * A held request rebuilds after a change only with at least this much of
 * its wait left (#789), so the answer stays within the wait.
 */
export const LIVE_REBUILD_MIN_MS = 1000;

/**
 * `work`'s value, or undefined once `deadline` (epoch ms) passed first or
 * `signal` aborted (#988): a held request never answers after its wait,
 * and one that was superseded or whose client left ends at once. A late
 * result or failure is dropped; the work itself runs to its end (a
 * transaction is not cut).
 */
export async function beforeDeadline<T>(
  work: Promise<T>,
  deadline: number,
  signal?: AbortSignal,
): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(
      () => resolve(undefined),
      Math.max(0, deadline - Date.now()),
    );
    onAbort = () => resolve(undefined);
    if (signal?.aborted) resolve(undefined);
    else signal?.addEventListener("abort", onAbort, { once: true });
  });
  work.catch(() => undefined);
  try {
    const value = await Promise.race([work, late]);
    // Settled together with the deadline: past it, the result is late too.
    return Date.now() > deadline ? undefined : value;
  } catch (error) {
    // So is a failure (#990): answered as a late result, never a 500.
    if (Date.now() > deadline || signal?.aborted) return undefined;
    throw error;
  } finally {
    clearTimeout(timer);
    if (onAbort) signal?.removeEventListener("abort", onAbort);
  }
}

/**
 * A device's held request: its place in the order requests arrived in
 * (`requestSequence`), how to end it, and whether a later one ended it.
 */
export interface DeviceHold {
  sequence: number;
  end: AbortController;
  superseded?: boolean;
}

/**
 * Takes a device's hold for a request about to wait (#988): one held
 * request per device and process, the latest arrival wins. A request
 * that arrived before the current holder does not wait (false); otherwise
 * the holder is ended, marked superseded, and this request holds.
 */
export function claimHold(
  holds: Map<string, DeviceHold>,
  deviceId: string,
  hold: DeviceHold,
): boolean {
  const current = holds.get(deviceId);
  if (current && current !== hold) {
    if (current.sequence > hold.sequence) return false;
    current.superseded = true;
    current.end.abort();
  }
  holds.set(deviceId, hold);
  return true;
}

/**
 * The order device requests arrived in (#990): a number per request, taken
 * when it arrives (an onRequest hook), before anything asynchronous.
 */
const requestSequence = new WeakMap<object, number>();
let lastSequence = 0;

/** Whether an If-None-Match header names this entity tag. */
export function matchesEtag(header: string | undefined, etag: string): boolean {
  if (!header) {
    return false;
  }
  return header
    .split(",")
    .map((tag) => tag.trim().replace(/^W\//, ""))
    .some((tag) => tag === "*" || tag === etag);
}

function unwrap<T>(result: Result<T>, reply: FastifyReply): T | null {
  if (!result.ok) {
    sendError(reply, result.status, result.error);
    return null;
  }
  return result.value;
}

/** The payload, or 304 when the request's ETag names its version. */
function sendDashboard(
  request: FastifyRequest,
  reply: FastifyReply,
  dashboard: DeviceDashboardPayload,
) {
  const etag = `"${dashboard.version}"`;
  // Private data: caches must ask again every time.
  void reply.header("etag", etag).header("cache-control", "no-cache");
  if (matchesEtag(request.headers["if-none-match"], etag)) {
    return reply.code(304).send();
  }
  if (!("schema" in dashboard)) {
    return deviceDashboardResponseSchema.parse(dashboard);
  }
  return dashboard.schema === 3
    ? deviceDashboardV3ResponseSchema.parse(dashboard)
    : deviceDashboardV2ResponseSchema.parse(dashboard);
}

export function registerDeviceRoutes(
  app: FastifyInstance,
  deps: DeviceRouteDeps,
): void {
  const requireSession = createRequireSession(deps.authService);
  const requireDevice = createRequireDevice({
    db: deps.db,
    ...(deps.deviceLimiter ? { limiter: deps.deviceLimiter } : {}),
  });
  const changes = deps.screenChanges;
  /**
   * The held request of each device in this process (#988): a new one ends
   * the one before, so one device never holds several waits that each
   * rebuild on every change of its workspace.
   */
  const heldByDevice = new Map<string, DeviceHold>();
  const devices = createDeviceService(deps);

  async function authorize(
    request: FastifyRequest,
    reply: FastifyReply,
    action: WorkspaceAction,
  ): Promise<WorkspaceAccess | null> {
    const access = await resolveAccess(deps.db, request, reply);
    if (!access) {
      return null;
    }
    if (!can(access.role, action)) {
      sendError(reply, 403, "forbidden");
      return null;
    }
    return access;
  }

  // Public: the TV app checks a server before pairing (ADR 0010).
  app.get(
    "/v1/server",
    {
      schema: routeSchema({
        summary: "Identify this server for device apps",
        tags: ["devices"],
        response: serverInfoResponseSchema,
        public: true,
      }),
    },
    async () =>
      serverInfoResponseSchema.parse({
        product: "netrics",
        deviceApiVersion: DEVICE_API_VERSION,
        version: deps.version,
        pairingUrl: deps.pairingUrl,
        dashboardSchemas: [...DEVICE_DASHBOARD_SCHEMAS],
      }),
  );

  // Public: a device starts pairing without any credentials. The body is
  // optional (#406): apps before it send none.
  app.post(
    "/v1/device/pairings",
    {
      schema: routeSchema({
        summary:
          "Start pairing a device (shows a code on screen); the optional " +
          "body reports the device's platform",
        tags: ["devices"],
        // Nullish: without a body Fastify hands the validator null.
        body: createPairingRequestSchema.nullish(),
        response: createPairingResponseSchema,
        errors: [429],
        public: true,
      }),
    },
    async (request, reply) => {
      const body = createPairingRequestSchema.nullish().safeParse(request.body);
      if (!body.success) {
        return sendError(reply, 400, "invalid_request");
      }
      const pairing = unwrap(
        await devices.createPairing(
          request.clientIp,
          body.data?.platform ?? null,
        ),
        reply,
      );
      if (!pairing) {
        return;
      }
      return createPairingResponseSchema.parse(pairing);
    },
  );

  // Public: the device proves itself with the poll secret.
  app.post(
    "/v1/device/pairings/poll",
    {
      schema: routeSchema({
        summary: "Poll a pairing; returns the credentials once approved",
        tags: ["devices"],
        body: pollPairingRequestSchema,
        response: pollPairingResponseSchema,
        errors: [404, 410],
        public: true,
      }),
    },
    async (request, reply) => {
      const body = parseBody(pollPairingRequestSchema, request, reply);
      if (!body) {
        return;
      }
      const result = unwrap(await devices.poll(body), reply);
      if (!result) {
        return;
      }
      // Credentials must never be cached on the way.
      void reply.header("cache-control", "no-store");
      return pollPairingResponseSchema.parse(result);
    },
  );

  // Public: the refresh token in the body is the credential.
  app.post(
    "/v1/device/token",
    {
      schema: routeSchema({
        summary: "Exchange a device refresh token for new credentials",
        tags: ["devices"],
        body: refreshDeviceTokenRequestSchema,
        response: refreshDeviceTokenResponseSchema,
        public: true,
      }),
    },
    async (request, reply) => {
      const body = parseBody(refreshDeviceTokenRequestSchema, request, reply);
      if (!body) {
        return;
      }
      const credentials = unwrap(
        await devices.refresh(body.refreshToken),
        reply,
      );
      if (!credentials) {
        return;
      }
      void reply.header("cache-control", "no-store");
      return refreshDeviceTokenResponseSchema.parse({ credentials });
    },
  );

  // Device API: device access tokens only (ADR 0011).
  void app.register(
    (scope, _opts, done) => {
      // First, before the device check: the order of arrival (#990).
      scope.addHook("onRequest", async (request) => {
        lastSequence += 1;
        requestSequence.set(request, lastSequence);
      });
      scope.addHook("onRequest", requireDevice);

      scope.get(
        "/me",
        {
          schema: routeSchema({
            summary: "The calling device",
            tags: ["devices"],
            response: deviceSelfResponseSchema,
            device: true,
          }),
        },
        async (request, reply) => {
          const device = unwrap(await devices.self(request.device!), reply);
          if (!device) {
            return;
          }
          return deviceSelfResponseSchema.parse({ device });
        },
      );

      scope.get(
        "/dashboard",
        {
          schema: routeSchema({
            summary:
              "The device's dashboard: schema 1 (tiles) by default, schema 2 " +
              "(slides, widgets, theme, images in the 16:9 layout) with " +
              "?schema=2, schema 3 (primary and custom layouts per screen " +
              "format, device rotation and display mode) with ?schema=3, " +
              "each when server info lists it; ?features=items adds " +
              "latest-items widgets and ?features=state state widgets " +
              "(others get a text in their place); " +
              "ETags are per schema and features: send If-None-Match with " +
              "the last ETag to get 304 when nothing changed; with " +
              "?wait=<seconds> (at most 25) as well, the request waits for " +
              "a change and answers 200 as soon as there is one, else 304 " +
              "when the wait ends (live screens): a granted wait is " +
              "confirmed by the netrics-wait response header",
            tags: ["devices"],
            querystring: deviceDashboardQuerySchema,
            response: z.union([
              deviceDashboardResponseSchema,
              deviceDashboardV2ResponseSchema,
              deviceDashboardV3ResponseSchema,
            ]),
            device: true,
            notModified: true,
          }),
        },
        async (request, reply) => {
          const query = deviceDashboardQuerySchema.parse(request.query);
          const schema =
            query.schema === "3" ? 3 : query.schema === "2" ? 2 : 1;
          const features = deviceFeatures(query.features);
          const principal = request.device!;
          // The wait's budget counts from the request's arrival, so a slow
          // build never stretches the answer past the proxies' timeouts.
          const arrivedAt = Date.now() - reply.elapsedTime;
          // A client that goes away ends its wait; watched from the start,
          // so one that leaves during the first build never waits at all.
          const gone = new AbortController();
          const onClose = () => gone.abort();
          reply.raw.once("close", onClose);
          const clientGone = () =>
            gone.signal.aborted ||
            reply.raw.destroyed ||
            reply.raw.socket?.destroyed === true;
          try {
            // Live screens (#789): granted only while changes reach this
            // process; otherwise the device polls as before.
            const waitSeconds = Math.min(
              Number(query.wait ?? 0),
              DEVICE_DASHBOARD_MAX_WAIT_SECONDS,
            );
            const waiting = waitSeconds > 0 && changes?.isLive() === true;
            // Taken before each build's transaction (its snapshot): the
            // build is memoized under it, and a change committed during the
            // build makes the wait below answer at once.
            let since = changes?.generation(principal.workspaceId) ?? "";
            const build = () =>
              devices.dashboard(
                principal,
                request.log,
                schema,
                features,
                since,
              );
            let dashboard = unwrap(await build(), reply);
            if (!dashboard) {
              return;
            }
            if (waiting && changes) {
              void reply.header(
                DEVICE_DASHBOARD_WAIT_HEADER,
                String(waitSeconds),
              );
              const deadline = arrivedAt + waitSeconds * 1000;
              const hold: DeviceHold = {
                sequence: requestSequence.get(request) ?? 0,
                end: gone,
              };
              while (
                !clientGone() &&
                matchesEtag(
                  request.headers["if-none-match"],
                  `"${dashboard.version}"`,
                )
              ) {
                const left = deadline - Date.now();
                if (left <= 0) break;
                // Only a request that waits takes the device's hold, and
                // only from one that arrived before it.
                if (!claimHold(heldByDevice, principal.deviceId, hold)) {
                  hold.superseded = true;
                  break;
                }
                const outcome = await changes.wait(
                  principal.workspaceId,
                  since,
                  left,
                  gone.signal,
                );
                if (outcome !== "changed") break;
                // Too little of the budget left for a rebuild: end the hold
                // with 304; the next request (at once) builds the change.
                if (deadline - Date.now() < LIVE_REBUILD_MIN_MS) break;
                // No pool connection was held while waiting; the rebuild
                // takes one as any poll does (the device's workspace, RLS).
                since = changes.generation(principal.workspaceId);
                // Within the wait (#988): a rebuild that ends after it is
                // left to the next request, and this one answers 304.
                const rebuilt = await beforeDeadline(
                  build(),
                  deadline,
                  gone.signal,
                );
                if (rebuilt === undefined) break;
                const next = unwrap(rebuilt, reply);
                if (!next) {
                  return;
                }
                dashboard = next;
              }
              // Ended for a later request of the device, or refused one: no
              // `netrics-wait`, so this client polls at its usual interval
              // instead of evicting the other on every live cycle (#990).
              if (hold.superseded) {
                reply.removeHeader(DEVICE_DASHBOARD_WAIT_HEADER);
              }
            }
            return sendDashboard(request, reply, dashboard);
          } finally {
            reply.raw.removeListener("close", onClose);
            if (heldByDevice.get(principal.deviceId)?.end === gone) {
              heldByDevice.delete(principal.deviceId);
            }
          }
        },
      );

      scope.post(
        "/heartbeat",
        {
          schema: routeSchema({
            summary:
              "Report the device's app version, uptime, last error and screen",
            tags: ["devices"],
            body: deviceHeartbeatRequestSchema,
            device: true,
          }),
        },
        async (request, reply) => {
          const body = parseBody(deviceHeartbeatRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const result = await devices.heartbeat(request.device!, body);
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return reply.code(204).send();
        },
      );

      // Settings → Unpair on the device (ADR 0021). Older servers answer
      // 404 here; the apps then unpair locally only.
      scope.post(
        "/me/revoke",
        {
          schema: routeSchema({
            summary:
              "Revoke the calling device and all its credentials (unpair)",
            tags: ["devices"],
            device: true,
          }),
        },
        async (request, reply) => {
          const result = await devices.selfRevoke(request.device!);
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return reply.code(204).send();
        },
      );

      done();
    },
    { prefix: "/v1/device" },
  );

  void app.register(
    (scope, _opts, done) => {
      scope.addHook("onRequest", requireSession);

      scope.get(
        "/workspaces/:workspaceId/devices",
        {
          schema: routeSchema({
            summary: "List paired devices",
            tags: ["devices"],
            response: deviceListResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "devices:view");
          if (!access) {
            return;
          }
          return deviceListResponseSchema.parse({
            devices: await devices.list(access.workspaceId),
          });
        },
      );

      // Installation-level like the pairing itself: any signed-in user may
      // look up a code they hold; misses count as failed approvals.
      scope.post(
        "/device-pairings/lookup",
        {
          schema: routeSchema({
            summary:
              "Look up a pending pairing code before approving it (the " +
              "platform its device reported)",
            tags: ["devices"],
            body: lookupPairingRequestSchema,
            response: lookupPairingResponseSchema,
            errors: [404, 429],
          }),
        },
        async (request, reply) => {
          const body = parseBody(lookupPairingRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const pairing = unwrap(
            await devices.lookup(
              request.sessionIdentity!.domainUserId,
              body.code,
            ),
            reply,
          );
          if (!pairing) {
            return;
          }
          void reply.header("cache-control", "no-store");
          return lookupPairingResponseSchema.parse({ pairing });
        },
      );

      scope.post(
        "/workspaces/:workspaceId/devices/approve",
        {
          schema: routeSchema({
            summary:
              "Approve a pairing code and add the device (409 " +
              "dashboard_archived or project_archived when the dashboard " +
              "or its project is archived)",
            tags: ["devices"],
            body: approveDeviceRequestSchema,
            response: deviceResponseSchema,
            errors: [403, 404, 409, 429],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "devices:manage");
          if (!access) {
            return;
          }
          const body = parseBody(approveDeviceRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const device = unwrap(
            await devices.approve(
              { workspaceId: access.workspaceId, userId: access.callerId },
              body,
            ),
            reply,
          );
          if (!device) {
            return;
          }
          return deviceResponseSchema.parse({ device });
        },
      );

      scope.patch(
        "/workspaces/:workspaceId/devices/:deviceId",
        {
          schema: routeSchema({
            summary:
              "Rename a device, change its dashboard, rotation, display mode " +
              "or fixed scope (the filter values its screen may show; 409 " +
              "device_revoked when the device is revoked, whatever the " +
              "request changes; 409 device_scope_dashboard_changed when a " +
              "scoped screen changes dashboard without a new scope, and " +
              "dashboard_archived or project_archived when the new " +
              "dashboard or its project is archived)",
            tags: ["devices"],
            body: updateDeviceRequestSchema,
            response: deviceResponseSchema,
            errors: [403, 404, 409],
            errorSchemas: { 409: updateDeviceErrorResponseSchema },
            errorDescriptions: {
              409:
                "Conflict: device_revoked (the device is revoked and takes " +
                "no changes), device_scope_dashboard_changed, " +
                "dashboard_archived or project_archived",
            },
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "devices:manage");
          if (!access) {
            return;
          }
          const params = deviceParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "device_not_found");
          }
          const body = parseBody(updateDeviceRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const device = unwrap(
            await devices.update(
              { workspaceId: access.workspaceId, userId: access.callerId },
              params.data.deviceId,
              body,
            ),
            reply,
          );
          if (!device) {
            return;
          }
          return deviceResponseSchema.parse({ device });
        },
      );

      scope.post(
        "/workspaces/:workspaceId/devices/:deviceId/revoke",
        {
          schema: routeSchema({
            summary: "Revoke a device and all its credentials",
            tags: ["devices"],
            response: deviceResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "devices:manage");
          if (!access) {
            return;
          }
          const params = deviceParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "device_not_found");
          }
          const device = unwrap(
            await devices.revoke(
              { workspaceId: access.workspaceId, userId: access.callerId },
              params.data.deviceId,
            ),
            reply,
          );
          if (!device) {
            return;
          }
          return deviceResponseSchema.parse({ device });
        },
      );

      done();
    },
    { prefix: "/v1" },
  );
}
