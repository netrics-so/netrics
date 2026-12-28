import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DeviceCredentials,
  DeviceDashboardResponse,
  DeviceDashboardV2Response,
  DeviceDashboardV3Response,
} from "@netrics/contracts";
import { BUILTIN_THEMES, STUDIO_MIN_WIDGET_SIZE } from "@netrics/domain";

import {
  CREDENTIALS_KEY,
  DASHBOARD_KEY,
  backoffMs,
  createKioskClient,
  dashboardSchemaOf,
  isFormatsDashboard,
  isSlidesDashboard,
  kioskAppVersion,
  kioskScreen,
  serverDashboardSchemas,
  type KioskBlobUrls,
  type KioskClient,
  type KioskImageCache,
  type KioskSchema,
  type KioskStorage,
} from "./kiosk-client";

const T0 = Date.parse("2026-09-29T10:00:00.000Z");
const PAIRING_ID = "0b8f6a52-7c1e-4a8e-9a55-3d6f0e3b2a11";
const POLL_SECRET = "s".repeat(43);

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: KioskStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
  return { storage, data };
}

function credentialsFor(
  name: string,
  accessExpiresInMs = 60 * 60 * 1000,
): DeviceCredentials {
  return {
    accessToken: `access-${name}`,
    accessTokenExpiresAt: new Date(
      Date.now() + accessExpiresInMs,
    ).toISOString(),
    refreshToken: `refresh-${name}`,
    refreshTokenExpiresAt: new Date(
      Date.now() + 90 * 24 * 3600 * 1000,
    ).toISOString(),
  };
}

function dashboard(version: string, value = 42): DeviceDashboardResponse {
  return {
    version,
    refreshAfterSec: 60,
    timeZone: "Europe/Berlin",
    dashboard: { id: "4c1e2d3f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Sales" },
    tiles: [
      {
        id: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a",
        label: "Revenue",
        period: "today",
        aggregation: "sum",
        value,
        unit: "count",
        conversion: null,
        change: { previousValue: 40, delta: value - 40, ratio: 0.05 },
        spark: [1, 2, null, 4],
        kind: "delta",
        granularity: "day",
        better: "higher",
        status: "ok",
        updatedAt: "2026-09-29T09:55:00.000Z",
      },
    ],
  };
}

/**
 * A minimal Response: real ones read their body through Node streams, whose
 * scheduling the fake timers would hold up.
 */
function reply(status: number, body: unknown, headers = {}): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers(headers),
    json: () => Promise.resolve(body),
    blob: () =>
      Promise.resolve(
        body instanceof Blob ? body : new Blob([JSON.stringify(body)]),
      ),
  } as Response;
}

function json(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return reply(init.status ?? 200, body, init.headers);
}

interface Call {
  method: string;
  path: string;
  /** "?schema=2" or "". */
  search: string;
  headers: Headers;
  body: unknown;
  signal?: AbortSignal;
  at: number;
}

type Handler = (call: Call) => Response | Promise<Response>;

/** A scripted API: one handler per "METHOD /path", recording each call. */
function fakeApi(routes: Record<string, Handler>) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input), "http://kiosk.test");
      const call: Call = {
        method: init.method ?? "GET",
        path: url.pathname,
        search: url.search,
        headers: new Headers(init.headers),
        body: typeof init.body === "string" ? JSON.parse(init.body) : null,
        ...(init.signal ? { signal: init.signal } : {}),
        at: Date.now(),
      };
      calls.push(call);
      const handler = routes[`${call.method} ${call.path}`];
      if (!handler) {
        throw new TypeError(
          `fetch failed: no route ${call.method} ${call.path}`,
        );
      }
      return handler(call);
    },
  );
  const callsTo = (key: string) =>
    calls.filter((call) => `${call.method} ${call.path}` === key);
  return { fetch: fetchMock as unknown as typeof fetch, calls, callsTo };
}

function pairingResponse(code = "ABCD-EFGH") {
  return json({
    pairingId: PAIRING_ID,
    code,
    pollSecret: POLL_SECRET,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    pollIntervalSeconds: 5,
    pairingUrl: "http://kiosk.test/devices/approve",
    approveUrl: `http://kiosk.test/devices/approve?code=${code}`,
  });
}

let client: KioskClient | null = null;

function start(options: {
  fetch: typeof fetch;
  storage: KioskStorage;
}): KioskClient {
  client = createKioskClient({ ...options, appVersion: "1.2.3" });
  client.start();
  return client;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  client?.stop();
  client = null;
  vi.useRealTimers();
});

describe("backoffMs", () => {
  it("doubles from 5 s up to 60 s", () => {
    expect([1, 2, 3, 4, 5, 9].map(backoffMs)).toEqual([
      5000, 10_000, 20_000, 40_000, 60_000, 60_000,
    ]);
  });
});

describe("kioskAppVersion", () => {
  it("reports the web version as web <version>", () => {
    expect(kioskAppVersion("0.1.0")).toBe("web 0.1.0");
    expect(kioskAppVersion(" 0.2.0-rc.1 ")).toBe("web 0.2.0-rc.1");
  });

  it("falls back to web without a version and stays within 50 characters", () => {
    expect(kioskAppVersion("")).toBe("web");
    expect(kioskAppVersion("   ")).toBe("web");
    const long = kioskAppVersion("9".repeat(80));
    expect(long).toHaveLength(50);
    expect(long.startsWith("web 999")).toBe(true);
  });
});

describe("kiosk pairing", () => {
  it("shows a code, polls until approved and stores the credentials", async () => {
    const { storage, data } = memoryStorage();
    let approved = false;
    const issued = credentialsFor("paired");
    const api = fakeApi({
      "POST /v1/device/pairings": () => pairingResponse(),
      "POST /v1/device/pairings/poll": () =>
        approved
          ? json({
              status: "approved",
              device: { id: PAIRING_ID, name: "Lobby" },
              credentials: issued,
            })
          : json({ status: "pending", expiresAt: new Date().toISOString() }),
      "GET /v1/device/dashboard": () =>
        json(dashboard("v1"), { headers: { etag: '"v1"' } }),
    });
    const kiosk = start({ fetch: api.fetch, storage });

    await vi.advanceTimersByTimeAsync(0);
    expect(kiosk.getState().phase).toBe("pairing");
    expect(kiosk.getState().pairing?.code).toBe("ABCD-EFGH");
    expect(kiosk.getState().pairing?.pairingUrl).toBe(
      "http://kiosk.test/devices/approve",
    );

    // The kiosk reports its platform (#406).
    expect(api.callsTo("POST /v1/device/pairings")[0]?.body).toEqual({
      platform: "web",
    });

    await vi.advanceTimersByTimeAsync(5000);
    expect(api.callsTo("POST /v1/device/pairings/poll")).toHaveLength(1);
    expect(api.calls.at(-1)?.body).toEqual({
      pairingId: PAIRING_ID,
      pollSecret: POLL_SECRET,
    });
    expect(kiosk.getState().phase).toBe("pairing");

    approved = true;
    await vi.advanceTimersByTimeAsync(5000);
    expect(JSON.parse(data.get(CREDENTIALS_KEY)!)).toEqual(issued);
    expect(kiosk.getState().phase).toBe("paired");
    expect(kiosk.getState().dashboard?.version).toBe("v1");
    const [request] = api.callsTo("GET /v1/device/dashboard");
    expect(request!.headers.get("authorization")).toBe("Bearer access-paired");
  });

  it("starts a new pairing when the code expires or is gone", async () => {
    const { storage } = memoryStorage();
    let codes = 0;
    const api = fakeApi({
      "POST /v1/device/pairings": () => {
        codes += 1;
        return pairingResponse(`CODE-000${codes}`);
      },
      "POST /v1/device/pairings/poll": () =>
        json({ error: "pairing_expired" }, { status: 410 }),
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    expect(kiosk.getState().pairing?.code).toBe("CODE-0001");

    await vi.advanceTimersByTimeAsync(5000);
    expect(kiosk.getState().pairing?.code).toBe("CODE-0002");
  });

  it("retries with backoff while the API cannot be reached", async () => {
    const { storage } = memoryStorage();
    let up = false;
    const api = fakeApi({
      "POST /v1/device/pairings": () => {
        if (!up) {
          throw new TypeError("fetch failed");
        }
        return pairingResponse();
      },
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    expect(kiosk.getState().offline).toBe(true);
    expect(kiosk.getState().pairing).toBeNull();

    await vi.advanceTimersByTimeAsync(5000);
    expect(api.callsTo("POST /v1/device/pairings")).toHaveLength(2);
    up = true;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(kiosk.getState().offline).toBe(false);
    expect(kiosk.getState().pairing?.code).toBe("ABCD-EFGH");
  });
});

describe("kiosk live updates (#789)", () => {
  function paired() {
    return memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 24 * 3600 * 1000)),
    });
  }

  it("asks again as soon as a granted wait ends, and says it is live", async () => {
    const { storage } = paired();
    let version = "v1";
    const api = fakeApi({
      // The server holds the request for 25 s unless the dashboard changed.
      "GET /v1/device/dashboard": async (call) => {
        const headers = { etag: `"${version}"`, "netrics-wait": "25" };
        if (call.headers.get("if-none-match") !== `"${version}"`) {
          return json(dashboard(version), { headers });
        }
        await new Promise((resolve) => setTimeout(resolve, 25_000));
        return reply(304, null, headers);
      },
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    expect(kiosk.getState().dashboard?.version).toBe("v1");
    expect(kiosk.getState().live).toBe(true);
    const calls = () => api.callsTo("GET /v1/device/dashboard");
    expect(calls()[0]!.search).toBe("?wait=25");

    // Not a minute later: right away (the minimum cycle), with the ETag.
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls()).toHaveLength(2);
    expect(calls()[1]!.at - T0).toBe(2000);
    expect(calls()[1]!.headers.get("if-none-match")).toBe('"v1"');

    // The held request ends with 304 after 25 s; the next follows at once.
    await vi.advanceTimersByTimeAsync(25_001);
    expect(calls()).toHaveLength(3);
    // (A timer of 0 ms fires 1 ms later under fake timers.)
    expect(calls()[2]!.at - T0).toBeLessThanOrEqual(27_001);
    expect(kiosk.getState().updatedAt).toBe(T0 + 27_000);
    expect(kiosk.getState().offline).toBe(false);

    // A change answers the next request with the new payload.
    version = "v2";
    await vi.advanceTimersByTimeAsync(26_000);
    expect(kiosk.getState().dashboard?.version).toBe("v2");
  });

  it("polls every refreshAfterSec when the server does not confirm the wait", async () => {
    const { storage } = paired();
    const api = fakeApi({
      // An older server: it ignores ?wait= and answers at once.
      "GET /v1/device/dashboard": (call) =>
        call.headers.get("if-none-match") === '"v1"'
          ? reply(304, null, { etag: '"v1"' })
          : json(dashboard("v1"), { headers: { etag: '"v1"' } }),
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(59_000);
    expect(api.callsTo("GET /v1/device/dashboard")).toHaveLength(1);
    expect(kiosk.getState().live).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(api.callsTo("GET /v1/device/dashboard")).toHaveLength(2);
  });

  it("waits at most one refresh, and stops being live when a request fails", async () => {
    const { storage } = paired();
    let up = true;
    const api = fakeApi({
      "GET /v1/device/dashboard": () => {
        if (!up) throw new TypeError("fetch failed");
        return json(
          { ...dashboard("v1"), refreshAfterSec: 10 },
          { headers: { etag: '"v1"', "netrics-wait": "10" } },
        );
      },
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    expect(kiosk.getState().live).toBe(true);
    up = false;
    await vi.advanceTimersByTimeAsync(2001);
    const calls = api.callsTo("GET /v1/device/dashboard");
    expect(calls[1]!.search).toBe("?wait=10");
    // The held request failed: one plain request at once, which fails too.
    expect(calls[2]!.search).toBe("");
    expect(calls).toHaveLength(3);
    expect(kiosk.getState().live).toBe(false);
    expect(kiosk.getState().offline).toBe(true);
  });

  it("falls back to plain polls when the first request after a restart is cut", async () => {
    // A cached current ETag: the server holds the very first request,
    // before any answer said the screen is live.
    const { storage } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 24 * 3600 * 1000)),
      [DASHBOARD_KEY]: JSON.stringify({
        etag: '"v1"',
        payload: dashboard("v1"),
        updatedAt: T0 - 60_000,
      }),
    });
    const api = fakeApi({
      "GET /v1/device/dashboard": async (call) => {
        if (!call.search.includes("wait=")) {
          return reply(304, null, { etag: '"v1"' });
        }
        // A proxy that cuts idle requests after 10 s.
        await new Promise((resolve) => setTimeout(resolve, 10_000));
        throw new TypeError("fetch failed");
      },
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(10_001);
    expect(
      api.callsTo("GET /v1/device/dashboard").map((call) => call.search),
    ).toEqual(["?wait=25", ""]);
    expect(kiosk.getState().offline).toBe(false);
    // Plain polls from then on: never offline on an unchanged dashboard.
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(kiosk.getState().offline).toBe(false);
    expect(kiosk.getState().updatedAt).toBeGreaterThan(T0 + 4 * 60_000);
  });

  for (const end of ["stop", "unpair"] as const)
    it(`ends a held request on ${end}`, async () => {
      const { storage } = paired();
      const held: AbortSignal[] = [];
      const api = fakeApi({
        "GET /v1/device/dashboard": (call) => {
          if (call.headers.get("if-none-match") !== '"v1"') {
            return json(dashboard("v1"), {
              headers: { etag: '"v1"', "netrics-wait": "25" },
            });
          }
          held.push(call.signal!);
          return new Promise<Response>(() => undefined);
        },
        "POST /v1/device/me/revoke": () => reply(204, null),
        "POST /v1/device/pairings": () => pairingResponse(),
      });
      const kiosk = start({ fetch: api.fetch, storage });
      await vi.advanceTimersByTimeAsync(2000);
      expect(held).toHaveLength(1);
      expect(held[0]!.aborted).toBe(false);
      if (end === "stop") kiosk.stop();
      else await kiosk.unpair();
      expect(held[0]!.aborted).toBe(true);
    });

  /**
   * A device API that holds to rotation (ADR 0011, amended by #992),
   * strictly: a rotation retires the pair it was given and ends its
   * sibling pairs; a retired refresh token presented again within 5
   * minutes, before any successor was rotated, gets a sibling pair (at
   * most 5); any other reuse revokes the device. Only the access tokens of
   * live refresh tokens are accepted (the real server also keeps a rotated
   * pair's access token until it expires).
   */
  function strictServer(options: {
    /** Whether `access-a` is accepted before any rotation. */
    accessValid?: boolean;
    /** How long each rotation's answer takes, in the order they come. */
    rotateMs?: number | number[];
    /** Whether `refresh-a` is accepted (false: refused, as revoked). */
    refreshValid?: boolean;
    /** Another device's access token the dashboard accepts too. */
    otherAccess?: string;
    /** An answer `GET /v1/device/me` gives instead (an outage). */
    meStatus?: number;
  }) {
    let generation = 0;
    const names = "abcdefghijklmnopqrstuvwxyz";
    interface Token {
      access: string;
      parent: string | null;
      live: boolean;
      rotatedAt: number | null;
      children: string[];
    }
    const tokens = new Map<string, Token>();
    if (options.refreshValid !== false) {
      tokens.set("refresh-a", {
        access: options.accessValid === false ? "" : "access-a",
        parent: null,
        live: true,
        rotatedAt: null,
        children: [],
      });
    }
    const server = {
      /** The refresh token issued last. */
      refresh: options.refreshValid === false ? "none" : "refresh-a",
      revoked: false,
      /** The token exchanges the server answered. */
      rotations: 0,
      /** Token exchanges whose request the client ended (#990). */
      abandoned: 0,
      /** Whether a refresh token works now. */
      valid: (refresh: string) =>
        !server.revoked && tokens.get(refresh)?.live === true,
    };
    const authorized = (call: Call) => {
      const header = call.headers.get("authorization");
      if (
        options.otherAccess !== undefined &&
        header === `Bearer ${options.otherAccess}`
      )
        return true;
      if (server.revoked) return false;
      for (const token of tokens.values())
        if (token.live && token.access && header === `Bearer ${token.access}`)
          return true;
      return false;
    };
    const issue = (parent: string) => {
      generation += 1;
      const next = credentialsFor(names[generation]!);
      server.refresh = next.refreshToken;
      tokens.set(next.refreshToken, {
        access: next.accessToken,
        parent,
        live: true,
        rotatedAt: null,
        children: [],
      });
      tokens.get(parent)!.children.push(next.refreshToken);
      return next;
    };
    /** The rotation rule (ADR 0011, migration 0102), as the server keeps it. */
    const exchange = (presented: string) => {
      const token = tokens.get(presented);
      if (!token || server.revoked) return null;
      if (token.live) {
        // This line continues; its siblings end.
        const parent = token.parent ? tokens.get(token.parent) : null;
        for (const sibling of parent?.children ?? [])
          if (sibling !== presented) tokens.get(sibling)!.live = false;
        token.live = false;
        token.rotatedAt = Date.now();
        return issue(presented);
      }
      if (token.rotatedAt === null) return null;
      const children = token.children.map((child) => tokens.get(child)!);
      if (
        Date.now() - token.rotatedAt <= 300_000 &&
        !children.some((child) => child.rotatedAt !== null) &&
        children.some((child) => child.live) &&
        children.length < 5
      ) {
        // A retry: a sibling pair; the earlier ones stay valid.
        return issue(presented);
      }
      server.revoked = true;
      return null;
    };
    let exchanges = 0;
    const api = fakeApi({
      // Rotated on arrival, answered after the network's delay; a request
      // the client ends gets no answer.
      "POST /v1/device/token": (call) => {
        const delays = options.rotateMs ?? 0;
        const delay = Array.isArray(delays) ? (delays[exchanges] ?? 0) : delays;
        exchanges += 1;
        const presented = (call.body as { refreshToken: string }).refreshToken;
        const next = exchange(presented);
        server.rotations += 1;
        return new Promise<Response>((resolve, reject) => {
          call.signal?.addEventListener("abort", () => {
            server.abandoned += 1;
            reject(new DOMException("aborted", "AbortError"));
          });
          setTimeout(
            () =>
              resolve(
                next
                  ? json({ credentials: next })
                  : json({ error: "unauthorized" }, { status: 401 }),
              ),
            delay,
          );
        });
      },
      "GET /v1/device/dashboard": (call) =>
        authorized(call)
          ? json(dashboard("v1"), { headers: { etag: '"v1"' } })
          : json({ error: "unauthorized" }, { status: 401 }),
      "POST /v1/device/me/revoke": (call) => {
        if (!authorized(call)) {
          return json({ error: "unauthorized" }, { status: 401 });
        }
        server.revoked = true;
        return reply(204, null);
      },
      "POST /v1/device/heartbeat": (call) =>
        reply(authorized(call) ? 204 : 401, null),
      "GET /v1/device/me": (call) =>
        options.meStatus !== undefined
          ? json({ error: "unavailable" }, { status: options.meStatus })
          : authorized(call)
            ? json({ device: { id: PAIRING_ID, name: "Lobby" } })
            : json({ error: "unauthorized" }, { status: 401 }),
      "POST /v1/device/pairings": () => pairingResponse(),
      // Approved at once: the pair `a`, due for rotation within a minute.
      "POST /v1/device/pairings/poll": () =>
        json({
          status: "approved",
          device: { id: PAIRING_ID, name: "Lobby" },
          credentials: credentialsFor("a", 60_000),
        }),
    });
    return { api, server };
  }

  it("revokes on unpair during a token refresh (#988)", async () => {
    // The access token is due: the dashboard step refreshes it first, and
    // the user unpairs while that refresh is under way.
    const { storage } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
    });
    const { api, server } = strictServer({ rotateMs: 1000 });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(100);
    expect(api.callsTo("POST /v1/device/token")).toHaveLength(1);
    const unpaired = kiosk.unpair();
    await vi.advanceTimersByTimeAsync(1000);
    await unpaired;
    expect(server.revoked).toBe(true);
    expect(server.abandoned).toBe(0);
    expect(kiosk.getState().phase).toBe("pairing");
  });

  it("revokes with the rotated pair when a 401 started the rotation (#990)", async () => {
    // Not due, but refused (rotated elsewhere, expired early): the
    // dashboard step rotates, and the user unpairs meanwhile.
    const { storage } = paired();
    const { api, server } = strictServer({
      accessValid: false,
      rotateMs: 1000,
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(100);
    expect(api.callsTo("POST /v1/device/token")).toHaveLength(1);
    const unpaired = kiosk.unpair();
    await vi.advanceTimersByTimeAsync(1000);
    await unpaired;
    expect(server.revoked).toBe(true);
    const revokes = api.callsTo("POST /v1/device/me/revoke");
    expect(revokes.at(-1)!.headers.get("authorization")).toBe(
      "Bearer access-b",
    );
  });

  it("joins a rotation under way when the kiosk remounts (#990)", async () => {
    const { storage, data } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
    });
    // The first rotation's answer is slow; a second one would be quick.
    const { api, server } = strictServer({ rotateMs: [1000, 100] });
    const first = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(100);
    first.stop();
    // Remounted before the rotation answered: the same refresh token.
    const second = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(1000);
    expect(api.callsTo("POST /v1/device/token")).toHaveLength(1);
    expect(
      (JSON.parse(data.get(CREDENTIALS_KEY)!) as DeviceCredentials)
        .refreshToken,
    ).toBe(server.refresh);
    expect(second.getState().phase).toBe("paired");
    // An hour later the next rotation works: the stored pair is current.
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(server.revoked).toBe(false);
    expect(server.rotations).toBe(2);
    expect(second.getState().phase).toBe("paired");
    expect(server.abandoned).toBe(0);
  });

  it("keeps rotating a pairing the browser would not store (#990)", async () => {
    // Storage refuses the credentials (quota, a locked-down browser): the
    // pairing lives in memory, and so must every rotated pair.
    const { storage, data } = memoryStorage();
    const refusing = {
      ...storage,
      setItem: (key: string, value: string) => {
        if (key === CREDENTIALS_KEY) throw new Error("QuotaExceededError");
        storage.setItem(key, value);
      },
    };
    const { api, server } = strictServer({});
    start({ fetch: api.fetch, storage: refusing });
    // Pairs (the first poll after 5 s), then rotates the due pair once.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(data.has(CREDENTIALS_KEY)).toBe(false);
    expect(server.rotations).toBe(1);
    expect(server.revoked).toBe(false);
    expect(
      api
        .callsTo("GET /v1/device/dashboard")
        .at(-1)
        ?.headers.get("authorization"),
    ).toBe("Bearer access-b");
  });

  it("adopts another pairing found in storage instead of wiping it (#990)", async () => {
    // A 401 starts a rotation; meanwhile another tab paired this browser
    // anew (`z`), and the old pair's refresh token is refused.
    const { storage, data } = paired();
    const { api } = strictServer({
      accessValid: false,
      refreshValid: false,
      rotateMs: 1000,
      otherAccess: "access-z",
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(100);
    const other = JSON.stringify(credentialsFor("z"));
    data.set(CREDENTIALS_KEY, other);
    await vi.advanceTimersByTimeAsync(1000);
    // Never wiped: the screen goes on with that pairing.
    expect(data.get(CREDENTIALS_KEY)).toBe(other);
    expect(kiosk.getState().phase).toBe("paired");
    expect(
      api
        .callsTo("GET /v1/device/dashboard")
        .at(-1)
        ?.headers.get("authorization"),
    ).toBe("Bearer access-z");
  });

  it("keeps the successor in memory when storage refuses it (#990)", async () => {
    // Storage still holds the old pair, but refuses the new one (quota).
    const { storage, data } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
    });
    const refusing = {
      ...storage,
      setItem: (key: string, value: string) => {
        if (key === CREDENTIALS_KEY) throw new Error("QuotaExceededError");
        storage.setItem(key, value);
      },
    };
    const { api, server } = strictServer({});
    start({ fetch: api.fetch, storage: refusing });
    await vi.advanceTimersByTimeAsync(30_000);
    // The only valid pair is used, and never rotated twice.
    expect(server.rotations).toBe(1);
    expect(server.revoked).toBe(false);
    expect(
      api
        .callsTo("GET /v1/device/dashboard")
        .at(-1)
        ?.headers.get("authorization"),
    ).toBe("Bearer access-b");
    expect(data.get(CREDENTIALS_KEY)).toContain("refresh-a");
  });

  it("does not revoke an unrelated pairing found while unpairing (#990)", async () => {
    const { storage, data } = paired();
    const { api, server } = strictServer({
      accessValid: false,
      rotateMs: 1000,
      otherAccess: "access-z",
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(100);
    const unpaired = kiosk.unpair();
    // Meanwhile another pairing of this browser took storage.
    const other = JSON.stringify(credentialsFor("z"));
    data.set(CREDENTIALS_KEY, other);
    await vi.advanceTimersByTimeAsync(1000);
    await unpaired;
    const revokes = api.callsTo("POST /v1/device/me/revoke");
    expect(
      revokes.some(
        (call) => call.headers.get("authorization") === "Bearer access-z",
      ),
    ).toBe(false);
    // Its own pair forgotten; the other pairing kept as it is.
    expect(data.get(CREDENTIALS_KEY)).toBe(other);
    expect(kiosk.getState().phase).toBe("pairing");
    expect(server.revoked).toBe(false);
  });

  it("does not store a late rotation over another pairing (#990)", async () => {
    const { storage, data } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
    });
    // The other pairing is live on the server.
    const { api } = strictServer({ rotateMs: 1000, otherAccess: "access-z" });
    const written: string[] = [];
    const watched = {
      ...storage,
      setItem: (key: string, value: string) => {
        if (key === CREDENTIALS_KEY) written.push(value);
        storage.setItem(key, value);
      },
    };
    start({ fetch: api.fetch, storage: watched });
    await vi.advanceTimersByTimeAsync(100);
    // Meanwhile another tab paired this browser anew.
    data.set(CREDENTIALS_KEY, JSON.stringify(credentialsFor("z")));
    await vi.advanceTimersByTimeAsync(1000);
    // The late pair of the old pairing is never written over it.
    expect(written.some((value) => value.includes("refresh-b"))).toBe(false);
  });

  // Component teardown (`stop()`, as on unmount), not a closed page: the
  // rotation's own promise goes on and stores its pair.
  it("keeps a rotation that completes after the client was stopped (teardown, #990)", async () => {
    const { storage, data } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
    });
    const { api, server } = strictServer({ rotateMs: 1000 });
    const first = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(100);
    expect(api.callsTo("POST /v1/device/token")).toHaveLength(1);
    // The page closes while the server rotates the pair.
    first.stop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(
      (JSON.parse(data.get(CREDENTIALS_KEY)!) as DeviceCredentials)
        .refreshToken,
    ).toBe("refresh-b");
    // Opened again later: the stored pair is the current one, so the
    // screen stays paired and the device is not revoked as a token reuse.
    vi.setSystemTime(Date.now() + 10 * 60_000);
    const second = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(1000);
    expect(server.revoked).toBe(false);
    expect(server.abandoned).toBe(0);
    expect(second.getState().phase).toBe("paired");
    expect(second.getState().dashboard?.version).toBe("v1");
  });

  describe("tabs and storage that rotate the same token (#992)", () => {
    /** Another tab's view of the same localStorage. */
    function tabOf(data: Map<string, string>): KioskStorage {
      return {
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => void data.set(key, value),
        removeItem: (key) => void data.delete(key),
      };
    }

    /**
     * Runs the clock timer by timer until the server has answered `count`
     * rotations; it stops as the last one arrives. Stepping in fixed 100 ms
     * slices to the hour took 36,000 steps, past the test's time limit on a
     * busy machine, and a timed-out loop went on moving the shared fake
     * clock under the next test (#1087).
     */
    async function untilRotations(
      server: { rotations: number },
      count: number,
    ) {
      for (let step = 0; server.rotations < count; step++) {
        if (step === 1000) {
          throw new Error(`${server.rotations} of ${count} rotations`);
        }
        await vi.advanceTimersToNextTimerAsync();
      }
    }

    function lastAuthorization(api: ReturnType<typeof fakeApi>) {
      return api
        .callsTo("GET /v1/device/dashboard")
        .at(-1)
        ?.headers.get("authorization");
    }

    it("stays paired when a closing tab and the next one rotate the same token", async () => {
      // The owner tab navigates away while it rotates; the next tab starts
      // before the first one's pair is stored, and presents the same
      // refresh token. The first answer is quick, the second slow, so
      // storage keeps the first tab's pair and the second adopts it.
      const { data } = memoryStorage({
        [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
      });
      const { api, server } = strictServer({ rotateMs: [100, 1000] });
      const closing = createKioskClient({
        fetch: api.fetch,
        storage: tabOf(data),
        appVersion: "1.2.3",
      });
      closing.start();
      await vi.advanceTimersByTimeAsync(50);
      closing.stop();
      const next = start({ fetch: api.fetch, storage: tabOf(data) });
      await vi.advanceTimersByTimeAsync(2000);
      expect(api.callsTo("POST /v1/device/token")).toHaveLength(2);
      const stored = JSON.parse(
        data.get(CREDENTIALS_KEY)!,
      ) as DeviceCredentials;
      expect(server.valid(stored.refreshToken)).toBe(true);
      expect(next.getState().phase).toBe("paired");
      // An hour later the stored line rotates on, and the screen with it.
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(server.revoked).toBe(false);
      expect(next.getState().phase).toBe("paired");
      const latest = JSON.parse(
        data.get(CREDENTIALS_KEY)!,
      ) as DeviceCredentials;
      expect(server.valid(latest.refreshToken)).toBe(true);
      expect(lastAuthorization(api)).toBe(`Bearer ${latest.accessToken}`);
      // And a reload still finds a working pair.
      next.stop();
      const reloaded = start({ fetch: api.fetch, storage: tabOf(data) });
      await vi.advanceTimersByTimeAsync(1000);
      expect(reloaded.getState().phase).toBe("paired");
      expect(server.revoked).toBe(false);
    });

    it("stays paired when three tabs rotate the same token at once", async () => {
      const { data } = memoryStorage({
        [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
      });
      const { api, server } = strictServer({ rotateMs: [900, 100, 500] });
      const kiosks = [0, 1, 2].map(() =>
        createKioskClient({
          fetch: api.fetch,
          storage: tabOf(data),
          appVersion: "1.2.3",
        }),
      );
      for (const kiosk of kiosks) {
        kiosk.start();
        await vi.advanceTimersByTimeAsync(10);
      }
      await vi.advanceTimersByTimeAsync(2000);
      expect(server.rotations).toBe(3);
      // Only the last one keeps running, as after two takeovers.
      kiosks[0]!.stop();
      kiosks[1]!.stop();
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(server.revoked).toBe(false);
      expect(kiosks[2]!.getState().phase).toBe("paired");
      kiosks[2]!.stop();
    });

    it("stores later rotations once storage takes them again", async () => {
      // Storage refuses one pair (full for a moment, the cache freed or
      // not), then takes them.
      const { storage, data } = memoryStorage({
        [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
      });
      let refusals = 2;
      const flaky: KioskStorage = {
        ...storage,
        setItem: (key, value) => {
          if (key === CREDENTIALS_KEY && refusals > 0) {
            refusals -= 1;
            throw new Error("QuotaExceededError");
          }
          storage.setItem(key, value);
        },
      };
      const { api, server } = strictServer({});
      const kiosk = start({ fetch: api.fetch, storage: flaky });
      await vi.advanceTimersByTimeAsync(1000);
      expect(server.rotations).toBe(1);
      expect(data.get(CREDENTIALS_KEY)).toContain("refresh-a");
      // The next rotation, an hour later, is stored over the old pair.
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(server.rotations).toBe(2);
      expect(data.get(CREDENTIALS_KEY)).toContain(server.refresh);
      // So a reload after that finds a working pair.
      kiosk.stop();
      vi.setSystemTime(Date.now() + 10 * 60_000);
      const reloaded = start({ fetch: api.fetch, storage });
      await vi.advanceTimersByTimeAsync(1000);
      expect(server.revoked).toBe(false);
      expect(reloaded.getState().phase).toBe("paired");
    });

    it("keeps the new pair when storage cannot be read while it rotates", async () => {
      const { storage, data } = memoryStorage({
        [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
      });
      let unreadable = false;
      const locked: KioskStorage = {
        ...storage,
        getItem: (key) => {
          if (unreadable) throw new Error("SecurityError");
          return storage.getItem(key);
        },
      };
      const { api, server } = strictServer({ rotateMs: 1000 });
      start({ fetch: api.fetch, storage: locked });
      await vi.advanceTimersByTimeAsync(100);
      expect(server.rotations).toBe(1);
      unreadable = true;
      await vi.advanceTimersByTimeAsync(1000);
      unreadable = false;
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      // The rotated pair is used, the retired token never presented again.
      expect(server.rotations).toBe(1);
      expect(lastAuthorization(api)).toBe("Bearer access-b");
      // And stored with the next rotation.
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(server.revoked).toBe(false);
      expect(data.get(CREDENTIALS_KEY)).toContain(server.refresh);
    });

    it("makes room for the pair in a full storage", async () => {
      // A full storage: the cached payload goes before the pair is lost.
      const { storage, data } = memoryStorage({
        [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
        [DASHBOARD_KEY]: JSON.stringify({
          etag: '"v0"',
          payload: dashboard("v0"),
          updatedAt: T0 - 60_000,
        }),
      });
      // No room for a new pair while the cached payload is there.
      const full: KioskStorage = {
        ...storage,
        setItem: (key, value) => {
          if (key === CREDENTIALS_KEY && data.has(DASHBOARD_KEY))
            throw new Error("QuotaExceededError");
          storage.setItem(key, value);
        },
      };
      const { api, server } = strictServer({ rotateMs: 100 });
      start({ fetch: api.fetch, storage: full });
      await vi.advanceTimersByTimeAsync(1000);
      expect(server.rotations).toBe(1);
      expect(data.get(CREDENTIALS_KEY)).toContain("refresh-b");
    });

    it("rotates the stored sibling, not its own, when two tabs' writes interleaved", async () => {
      // Two tabs (separate processes) both read the original token before
      // either writes: each compare-and-set passes. The tab that stays
      // holds sibling `c` in memory, storage holds the other tab's `b`.
      const { data } = memoryStorage({
        [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
      });
      const original = data.get(CREDENTIALS_KEY)!;
      let interleaved = true;
      /** Each tab's own view: the original pair while the writes race. */
      const tabOf = (): KioskStorage => ({
        getItem: (key) =>
          interleaved && key === CREDENTIALS_KEY
            ? original
            : (data.get(key) ?? null),
        setItem: (key, value) => void data.set(key, value),
        removeItem: (key) => void data.delete(key),
      });
      // The leaving tab presents first and hears back last.
      const { api, server } = strictServer({ rotateMs: [200, 100] });
      const leaving = createKioskClient({
        fetch: api.fetch,
        storage: tabOf(),
        appVersion: "1.2.3",
      });
      leaving.start();
      await vi.advanceTimersByTimeAsync(10);
      leaving.stop();
      const staying = start({ fetch: api.fetch, storage: tabOf() });
      await vi.advanceTimersByTimeAsync(500);
      interleaved = false;
      expect(server.rotations).toBe(2);
      expect(data.get(CREDENTIALS_KEY)).toContain("refresh-b");
      expect(staying.getState().phase).toBe("paired");
      // Both siblings come due together: the stored one is rotated, so the
      // pair storage keeps is never one this rotation ended.
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(server.revoked).toBe(false);
      expect(staying.getState().phase).toBe("paired");
      const stored = JSON.parse(
        data.get(CREDENTIALS_KEY)!,
      ) as DeviceCredentials;
      expect(server.valid(stored.refreshToken)).toBe(true);
      expect(lastAuthorization(api)).toBe(`Bearer ${stored.accessToken}`);
    });

    /**
     * As above: the staying tab holds sibling `c`, storage the leaving
     * tab's `b`, both due within the hour. `refusing` makes storage refuse
     * the credentials (also after freeing the cached payload).
     */
    async function interleavedSiblings(
      options: Parameters<typeof strictServer>[0],
    ) {
      const { data } = memoryStorage({
        [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
      });
      const original = data.get(CREDENTIALS_KEY)!;
      let interleaved = true;
      const state = { refusing: false };
      const tabOf = (): KioskStorage => ({
        getItem: (key) =>
          interleaved && key === CREDENTIALS_KEY
            ? original
            : (data.get(key) ?? null),
        setItem: (key, value) => {
          if (state.refusing && key === CREDENTIALS_KEY)
            throw new Error("QuotaExceededError");
          data.set(key, value);
        },
        removeItem: (key) => void data.delete(key),
      });
      const { api, server } = strictServer(options);
      const leaving = createKioskClient({
        fetch: api.fetch,
        storage: tabOf(),
        appVersion: "1.2.3",
      });
      leaving.start();
      await vi.advanceTimersByTimeAsync(10);
      leaving.stop();
      const staying = start({ fetch: api.fetch, storage: tabOf() });
      await vi.advanceTimersByTimeAsync(500);
      interleaved = false;
      expect(data.get(CREDENTIALS_KEY)).toContain("refresh-b");
      return { data, api, server, staying, state };
    }

    it("never presents the rotated stored sibling again when storage refuses its successor", async () => {
      const { data, server, staying, state } = await interleavedSiblings({
        rotateMs: [200, 100],
      });
      // Near the hour the stored `b` is rotated into `d`, which storage
      // refuses to take.
      state.refusing = true;
      await untilRotations(server, 3);
      await vi.advanceTimersByTimeAsync(1000);
      state.refusing = false;
      expect(data.get(CREDENTIALS_KEY)).toContain("refresh-b");
      // The next rotation, an hour on, is `d`'s, stored over `b`; `b` is
      // never presented again (that would be reuse after the window).
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(server.revoked).toBe(false);
      expect(staying.getState().phase).toBe("paired");
      expect(data.get(CREDENTIALS_KEY)).toContain(server.refresh);
    });

    it("stores over a dead pair written while it rotates the stored sibling", async () => {
      const { data, api, server, staying } = await interleavedSiblings({
        rotateMs: [200, 100, 1000],
      });
      // While the stored `b` is rotated, the leaving tab's view of `c`
      // (which this rotation ends) lands in storage.
      await untilRotations(server, 3);
      data.set(CREDENTIALS_KEY, JSON.stringify(credentialsFor("c")));
      await vi.advanceTimersByTimeAsync(2000);
      expect(server.valid("refresh-c")).toBe(false);
      expect(data.get(CREDENTIALS_KEY)).toContain("refresh-d");
      expect(staying.getState().phase).toBe("paired");
      expect(lastAuthorization(api)).toBe("Bearer access-d");
    });

    it("keeps its working pair when the server cannot confirm a stored one", async () => {
      // The server is unreachable for /me (a 503): an unknown pair in
      // storage is not adopted on that.
      const { storage, data } = memoryStorage({
        [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
      });
      const { api, server } = strictServer({ meStatus: 503 });
      const kiosk = start({ fetch: api.fetch, storage });
      await vi.advanceTimersByTimeAsync(1000);
      expect(data.get(CREDENTIALS_KEY)).toContain("refresh-b");
      // A pair the server never issued appears in storage.
      data.set(CREDENTIALS_KEY, JSON.stringify(credentialsFor("unknown")));
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(server.revoked).toBe(false);
      expect(kiosk.getState().phase).toBe("paired");
      expect(lastAuthorization(api)).toBe(`Bearer access-c`);
    });

    it("rotates nothing while the server cannot confirm a stored pair", async () => {
      // Another tab rotated this client's pair and stored its successor;
      // this client was offline for longer than the retry window. When it
      // comes back, /me answers 503: presenting its own (rotated) token
      // now would be reuse and revoke the device.
      const { storage, data } = memoryStorage({
        [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 20 * 60_000)),
      });
      const options: Parameters<typeof strictServer>[0] = { meStatus: 503 };
      const { api, server } = strictServer(options);
      let offline = false;
      const fetchMock = ((input: RequestInfo | URL, init?: RequestInit) => {
        if (offline) return Promise.reject(new TypeError("fetch failed"));
        return api.fetch(input, init);
      }) as typeof fetch;
      const kiosk = start({ fetch: fetchMock, storage });
      await vi.advanceTimersByTimeAsync(1000);
      offline = true;
      const rotated = api.fetch("http://kiosk.test/v1/device/token", {
        method: "POST",
        body: JSON.stringify({ refreshToken: "refresh-a" }),
      });
      await vi.advanceTimersByTimeAsync(0);
      const next = (
        (await (await rotated).json()) as { credentials: DeviceCredentials }
      ).credentials;
      data.set(CREDENTIALS_KEY, JSON.stringify(next));
      await vi.advanceTimersByTimeAsync(6 * 60_000);
      offline = false;
      // Back, but /me fails: nothing is rotated, the screen keeps its
      // cached payload and stays paired.
      await vi.advanceTimersByTimeAsync(3 * 60_000);
      expect(server.revoked).toBe(false);
      expect(server.rotations).toBe(1);
      expect(kiosk.getState().phase).toBe("paired");
      expect(kiosk.getState().dashboard).not.toBeNull();
      // Once the server answers, the stored pair is confirmed and used.
      delete options.meStatus;
      await vi.advanceTimersByTimeAsync(3 * 60_000);
      expect(server.revoked).toBe(false);
      expect(kiosk.getState().phase).toBe("paired");
      expect(lastAuthorization(api)).toBe(`Bearer ${next.accessToken}`);
    });

    it("never adopts a stored pair its own rotation just ended", async () => {
      // The pair `b` is stored. Another tab retried `a` and got sibling
      // `c`; its late write lands while this tab rotates `b`, which ends
      // `c`.
      const { storage, data } = memoryStorage({
        [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 60_000)),
      });
      const { api, server } = strictServer({ rotateMs: [0, 0, 1000] });
      const kiosk = start({ fetch: api.fetch, storage });
      await vi.advanceTimersByTimeAsync(100);
      expect(data.get(CREDENTIALS_KEY)).toContain("refresh-b");
      const retried = api.fetch("http://kiosk.test/v1/device/token", {
        method: "POST",
        body: JSON.stringify({ refreshToken: "refresh-a" }),
      });
      await vi.advanceTimersByTimeAsync(0);
      const sibling = (
        (await (await retried).json()) as { credentials: DeviceCredentials }
      ).credentials;
      expect(sibling.refreshToken).toBe("refresh-c");
      // Near the hour, `b` is rotated (slowly); `c` is written meanwhile.
      await untilRotations(server, 3);
      data.set(CREDENTIALS_KEY, JSON.stringify(sibling));
      await vi.advanceTimersByTimeAsync(5_000);
      expect(server.valid("refresh-c")).toBe(false);
      expect(server.revoked).toBe(false);
      expect(kiosk.getState().phase).toBe("paired");
      expect(lastAuthorization(api)).toBe("Bearer access-d");
      expect(data.get(CREDENTIALS_KEY)).toContain("refresh-d");
    });

    it("leaves another pairing stored while it unpairs", async () => {
      // No rotation: the access token is valid. Another tab pairs this
      // browser anew while the revocation is under way.
      const { storage, data } = paired();
      const api = fakeApi({
        "GET /v1/device/dashboard": () => json(dashboard("v1")),
        "POST /v1/device/me/revoke": () =>
          new Promise<Response>((resolve) =>
            setTimeout(() => resolve(reply(204, null)), 1000),
          ),
        "POST /v1/device/pairings": () => pairingResponse(),
      });
      const kiosk = start({ fetch: api.fetch, storage });
      await vi.advanceTimersByTimeAsync(100);
      const unpaired = kiosk.unpair();
      const other = JSON.stringify(credentialsFor("z"));
      data.set(CREDENTIALS_KEY, other);
      await vi.advanceTimersByTimeAsync(1000);
      await unpaired;
      expect(data.get(CREDENTIALS_KEY)).toBe(other);
      expect(kiosk.getState().phase).toBe("pairing");
    });
  });

  for (const cut of ["dropped", "504", "502", "timeout"] as const)
    it(`polls plainly for a while when a proxy cuts held requests (${cut})`, async () => {
      const { storage } = paired();
      const api = fakeApi({
        // A proxy that ends idle requests after 10 s: every held request
        // whose dashboard did not change is cut.
        "GET /v1/device/dashboard": async (call) => {
          const headers = { etag: '"v1"', "netrics-wait": "25" };
          if (call.headers.get("if-none-match") !== '"v1"') {
            return json(dashboard("v1"), { headers });
          }
          if (!call.search.includes("wait=")) {
            return reply(304, null, { etag: '"v1"' });
          }
          if (cut === "timeout") {
            // Never answered: the kiosk's own request timeout ends it.
            return new Promise<Response>((_resolve, reject) =>
              call.signal?.addEventListener("abort", () =>
                reject(new DOMException("aborted", "AbortError")),
              ),
            );
          }
          await new Promise((resolve) => setTimeout(resolve, 10_000));
          if (cut === "dropped") throw new TypeError("fetch failed");
          return json(
            { error: "upstream" },
            { status: cut === "504" ? 504 : 502 },
          );
        },
      });
      const kiosk = start({ fetch: api.fetch, storage });
      await vi.advanceTimersByTimeAsync(0);
      expect(kiosk.getState().live).toBe(true);
      const calls = () => api.callsTo("GET /v1/device/dashboard");
      // The held request is cut; a plain one follows at once and works.
      await vi.advanceTimersByTimeAsync(
        2000 + (cut === "timeout" ? 15_000 + 25_000 : 10_000) + 1,
      );
      expect(calls().map((c) => c.search)).toEqual([
        "?wait=25",
        "?wait=25",
        "",
      ]);
      expect(kiosk.getState().offline).toBe(false);
      expect(kiosk.getState().live).toBe(false);
      // Plain polls every refreshAfterSec during the cooldown…
      await vi.advanceTimersByTimeAsync(9 * 60_000);
      expect(
        calls()
          .slice(3)
          .every((c) => c.search === ""),
      ).toBe(true);
      expect(calls().length).toBeGreaterThanOrEqual(11);
      expect(kiosk.getState().offline).toBe(false);
      // …then it asks for live updates again.
      await vi.advanceTimersByTimeAsync(2 * 60_000);
      expect(calls().some((c, i) => i > 3 && c.search === "?wait=25")).toBe(
        true,
      );
    });
});

describe("kiosk dashboard loop", () => {
  it("sends the ETag and keeps the payload on 304", async () => {
    const { storage } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a")),
    });
    const api = fakeApi({
      "GET /v1/device/dashboard": (call) =>
        call.headers.get("if-none-match") === '"v1"'
          ? reply(304, null, { etag: '"v1"' })
          : json(dashboard("v1"), { headers: { etag: '"v1"' } }),
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    const first = kiosk.getState().dashboard;
    expect(first?.version).toBe("v1");
    expect(kiosk.getState().updatedAt).toBe(T0);

    await vi.advanceTimersByTimeAsync(60_000);
    const requests = api.callsTo("GET /v1/device/dashboard");
    expect(requests).toHaveLength(2);
    expect(requests[1]!.headers.get("if-none-match")).toBe('"v1"');
    expect(kiosk.getState().dashboard).toBe(first);
    expect(kiosk.getState().updatedAt).toBe(T0 + 60_000);
    expect(kiosk.getState().offline).toBe(false);
  });

  it("refreshes before the access token expires and persists the new pair first", async () => {
    const { storage, data } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("old", 60_000)),
    });
    const rotated = credentialsFor("new");
    let storedWhenUsed: string | null = null;
    const api = fakeApi({
      "POST /v1/device/token": () => json({ credentials: rotated }),
      "GET /v1/device/dashboard": () => {
        storedWhenUsed = data.get(CREDENTIALS_KEY) ?? null;
        return json(dashboard("v1"));
      },
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);

    const [refresh] = api.callsTo("POST /v1/device/token");
    expect(refresh!.body).toEqual({ refreshToken: "refresh-old" });
    expect(api.callsTo("POST /v1/device/token")).toHaveLength(1);
    const [request] = api.callsTo("GET /v1/device/dashboard");
    expect(request!.headers.get("authorization")).toBe("Bearer access-new");
    expect(JSON.parse(storedWhenUsed!)).toEqual(rotated);
    expect(kiosk.getState().phase).toBe("paired");
  });

  it("adopts a pair another tab already rotated instead of refreshing", async () => {
    const { storage, data } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("old", 5 * 60_000)),
    });
    const api = fakeApi({
      "POST /v1/device/token": () => json({ credentials: credentialsFor("x") }),
      "GET /v1/device/dashboard": () => json(dashboard("v1")),
      // The server confirms the other tab's pair (#992).
      "GET /v1/device/me": (call) =>
        call.headers.get("authorization") === "Bearer access-other-tab"
          ? json({ device: { id: PAIRING_ID, name: "Lobby" } })
          : json({ error: "unauthorized" }, { status: 401 }),
    });
    start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    data.set(CREDENTIALS_KEY, JSON.stringify(credentialsFor("other-tab")));

    await vi.advanceTimersByTimeAsync(4 * 60_000);
    expect(api.callsTo("POST /v1/device/token")).toHaveLength(0);
    expect(
      api
        .callsTo("GET /v1/device/dashboard")
        .at(-1)!
        .headers.get("authorization"),
    ).toBe("Bearer access-other-tab");
  });

  it("refreshes once on a 401 and retries", async () => {
    const { storage } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("old")),
    });
    const api = fakeApi({
      "POST /v1/device/token": () =>
        json({ credentials: credentialsFor("new") }),
      "GET /v1/device/dashboard": (call) =>
        call.headers.get("authorization") === "Bearer access-new"
          ? json(dashboard("v1"))
          : json({ error: "unauthorized" }, { status: 401 }),
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    expect(api.callsTo("POST /v1/device/token")).toHaveLength(1);
    expect(api.callsTo("GET /v1/device/dashboard")).toHaveLength(2);
    expect(kiosk.getState().dashboard?.version).toBe("v1");
  });

  it("clears the credentials and pairs again when the refresh is refused", async () => {
    const { storage, data } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("revoked", 30_000)),
      [DASHBOARD_KEY]: JSON.stringify({
        etag: '"v1"',
        payload: dashboard("v1"),
        updatedAt: T0 - 60_000,
      }),
    });
    const api = fakeApi({
      "POST /v1/device/token": () =>
        json({ error: "unauthorized" }, { status: 401 }),
      "POST /v1/device/pairings": () => pairingResponse(),
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);

    expect(data.has(CREDENTIALS_KEY)).toBe(false);
    expect(data.has(DASHBOARD_KEY)).toBe(false);
    expect(api.callsTo("GET /v1/device/dashboard")).toHaveLength(0);
    expect(kiosk.getState().phase).toBe("pairing");
    expect(kiosk.getState().dashboard).toBeNull();
    expect(kiosk.getState().pairing?.code).toBe("ABCD-EFGH");
  });

  it("keeps the last dashboard through an outage, backs off, and recovers", async () => {
    const { storage } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 24 * 3600 * 1000)),
    });
    let mode: "up" | "down" | "error" = "up";
    const api = fakeApi({
      "GET /v1/device/dashboard": () => {
        if (mode === "down") {
          throw new TypeError("fetch failed");
        }
        if (mode === "error") {
          return json({ error: "api_unreachable" }, { status: 502 });
        }
        return json(dashboard("v2", 50), { headers: { etag: '"v2"' } });
      },
    });
    let seen = 0;
    const kiosk = createKioskClient({
      fetch: api.fetch,
      storage,
      appVersion: "1.2.3",
      onChange: () => {
        seen += 1;
      },
    });
    client = kiosk;
    kiosk.start();
    await vi.advanceTimersByTimeAsync(0);
    const before = kiosk.getState().dashboard;
    expect(before?.version).toBe("v2");

    mode = "down";
    // The poll asks for a wait (#789): a failure is retried once at once
    // without it, then the screen is offline.
    await vi.advanceTimersByTimeAsync(60_001);
    expect(kiosk.getState().offline).toBe(true);
    expect(kiosk.getState().dashboard).toBe(before);
    expect(kiosk.getState().updatedAt).toBe(T0);
    expect(kiosk.getState().lastError).toMatch(/fetch failed/);

    mode = "error";
    const failuresAt = () =>
      api.callsTo("GET /v1/device/dashboard").map((call) => call.at - T0);
    await vi.advanceTimersByTimeAsync(5000 + 10_000 + 20_000);
    // 60 s (down, and its plain retry), then 5 s, 10 s and 20 s later
    // (502s): plain requests only while the API is away.
    expect(failuresAt()).toEqual([0, 60_000, 60_001, 65_001, 75_001, 95_001]);
    expect(
      api.callsTo("GET /v1/device/dashboard").map((call) => call.search),
    ).toEqual(["?wait=25", "?wait=25", "", "", "", ""]);
    expect(kiosk.getState().offline).toBe(true);
    expect(kiosk.getState().dashboard).toBe(before);

    mode = "up";
    await vi.advanceTimersByTimeAsync(40_000);
    expect(kiosk.getState().offline).toBe(false);
    expect(kiosk.getState().lastError).toBeNull();
    expect(kiosk.getState().updatedAt).toBe(T0 + 135_001);
    expect(seen).toBeGreaterThan(0);
  });

  it("shows the cached dashboard after a reload while the API is down", async () => {
    const cachedAt = T0 - 5 * 60_000;
    const { storage } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a")),
      [DASHBOARD_KEY]: JSON.stringify({
        etag: '"v1"',
        payload: dashboard("v1"),
        updatedAt: cachedAt,
      }),
    });
    const api = fakeApi({});
    const kiosk = start({ fetch: api.fetch, storage });
    expect(kiosk.getState().dashboard?.version).toBe("v1");

    await vi.advanceTimersByTimeAsync(0);
    expect(kiosk.getState().phase).toBe("paired");
    expect(kiosk.getState().offline).toBe(true);
    expect(kiosk.getState().dashboard?.version).toBe("v1");
    expect(kiosk.getState().updatedAt).toBe(cachedAt);
    const [request] = api.callsTo("GET /v1/device/dashboard");
    expect(request!.headers.get("if-none-match")).toBe('"v1"');
  });

  it("sends heartbeats with version, uptime and the last error", async () => {
    const { storage } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 24 * 3600 * 1000)),
    });
    const api = fakeApi({
      "GET /v1/device/dashboard": () =>
        json({ error: "internal" }, { status: 500 }),
      "POST /v1/device/heartbeat": () => reply(204, null),
    });
    start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(10_000);
    const [first] = api.callsTo("POST /v1/device/heartbeat");
    expect(first!.headers.get("authorization")).toBe("Bearer access-a");
    expect(first!.body).toEqual({
      appVersion: "web 1.2.3",
      uptimeSeconds: 10,
      lastError: "HttpError: HTTP 500",
      platform: "web",
    });

    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(api.callsTo("POST /v1/device/heartbeat")).toHaveLength(2);
  });

  it("reports the screen with each heartbeat, measured when sent (#276)", async () => {
    const { storage } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 24 * 3600 * 1000)),
    });
    const api = fakeApi({
      "GET /v1/device/dashboard": () =>
        json({ error: "internal" }, { status: 500 }),
      "POST /v1/device/heartbeat": () => reply(204, null),
    });
    let viewport: [number, number] = [1920, 1080];
    client = createKioskClient({
      fetch: api.fetch,
      storage,
      appVersion: "1.2.3",
      screen: () => kioskScreen(viewport[0], viewport[1], 2),
    });
    client.start();
    await vi.advanceTimersByTimeAsync(10_000);
    // The window turned to portrait between two heartbeats.
    viewport = [1080, 1920];
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    const beats = api.callsTo("POST /v1/device/heartbeat");
    expect(
      beats.map((beat) => (beat.body as { screen: unknown }).screen),
    ).toEqual([
      { width: 1920, height: 1080, scale: 2, format: "16x9", mode: "screen" },
      { width: 1080, height: 1920, scale: 2, format: "9x16", mode: "screen" },
    ]);
  });

  it("sends no screen when it cannot be measured", async () => {
    const { storage } = memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 24 * 3600 * 1000)),
    });
    const api = fakeApi({
      "GET /v1/device/dashboard": () =>
        json({ error: "internal" }, { status: 500 }),
      "POST /v1/device/heartbeat": () => reply(204, null),
    });
    client = createKioskClient({
      fetch: api.fetch,
      storage,
      appVersion: "1.2.3",
      screen: () => {
        throw new Error("no window");
      },
    });
    client.start();
    await vi.advanceTimersByTimeAsync(10_000);
    const [beat] = api.callsTo("POST /v1/device/heartbeat");
    expect(beat!.body).not.toHaveProperty("screen");
  });
});

describe("kiosk unpair (#407)", () => {
  function pairedStorage() {
    return memoryStorage({
      [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a")),
      [DASHBOARD_KEY]: JSON.stringify({
        etag: '"v1"',
        payload: dashboard("v1"),
        updatedAt: T0 - 60_000,
      }),
    });
  }

  function expectUnpaired(kiosk: KioskClient, data: Map<string, string>) {
    expect(data.has(CREDENTIALS_KEY)).toBe(false);
    expect(data.has(DASHBOARD_KEY)).toBe(false);
    expect(kiosk.getState().phase).toBe("pairing");
    expect(kiosk.getState().dashboard).toBeNull();
    expect(kiosk.getState().pairing?.code).toBe("ABCD-EFGH");
  }

  it("revokes the device on the server, then clears it and shows a new code", async () => {
    const { storage, data } = pairedStorage();
    let storedAtRevoke: string | null = null;
    const api = fakeApi({
      "GET /v1/device/dashboard": () => json(dashboard("v1")),
      "POST /v1/device/me/revoke": () => {
        storedAtRevoke = data.get(CREDENTIALS_KEY) ?? null;
        return reply(204, null);
      },
      "POST /v1/device/pairings": () => pairingResponse(),
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    await kiosk.unpair();
    await vi.advanceTimersByTimeAsync(0);

    const revokes = api.callsTo("POST /v1/device/me/revoke");
    expect(revokes).toHaveLength(1);
    expect(revokes[0]!.headers.get("authorization")).toBe("Bearer access-a");
    expect(storedAtRevoke).not.toBeNull();
    expectUnpaired(kiosk, data);
  });

  it("unpairs locally on an older server (404)", async () => {
    const { storage, data } = pairedStorage();
    const api = fakeApi({
      "GET /v1/device/dashboard": () => json(dashboard("v1")),
      "POST /v1/device/me/revoke": () =>
        json({ error: "not_found" }, { status: 404 }),
      "POST /v1/device/pairings": () => pairingResponse(),
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    await kiosk.unpair();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.callsTo("POST /v1/device/me/revoke")).toHaveLength(1);
    expect(api.callsTo("POST /v1/device/token")).toHaveLength(0);
    expectUnpaired(kiosk, data);
  });

  it("unpairs locally when the server cannot be reached", async () => {
    const { storage, data } = pairedStorage();
    const api = fakeApi({
      "GET /v1/device/dashboard": () => json(dashboard("v1")),
      "POST /v1/device/me/revoke": () => {
        throw new TypeError("fetch failed");
      },
      "POST /v1/device/pairings": () => pairingResponse(),
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    await kiosk.unpair();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.callsTo("POST /v1/device/me/revoke")).toHaveLength(1);
    expectUnpaired(kiosk, data);
  });

  it("refreshes once after a 401 and revokes with the new token", async () => {
    const { storage, data } = pairedStorage();
    const api = fakeApi({
      "GET /v1/device/dashboard": () => json(dashboard("v1")),
      "POST /v1/device/token": () => json({ credentials: credentialsFor("b") }),
      "POST /v1/device/me/revoke": (call) =>
        call.headers.get("authorization") === "Bearer access-b"
          ? reply(204, null)
          : json({ error: "unauthorized" }, { status: 401 }),
      "POST /v1/device/pairings": () => pairingResponse(),
    });
    const kiosk = start({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    await kiosk.unpair();
    await vi.advanceTimersByTimeAsync(0);
    expect(
      api
        .callsTo("POST /v1/device/me/revoke")
        .map((call) => call.headers.get("authorization")),
    ).toEqual(["Bearer access-a", "Bearer access-b"]);
    expect(api.callsTo("POST /v1/device/token")).toHaveLength(1);
    expectUnpaired(kiosk, data);
  });
});

describe("kioskScreen", () => {
  it("rounds the viewport and keeps it inside the API's bounds", () => {
    expect(kioskScreen(1366.4, 767.6, 1.25)).toEqual({
      width: 1366,
      height: 768,
      scale: 1.25,
      format: "16x9",
      mode: "screen",
    });
    expect(kioskScreen(40_000, 0.2, 12)).toEqual({
      width: 16_384,
      height: 1,
      scale: 8,
      format: "21x9",
      mode: "screen",
    });
    expect(kioskScreen(800, 600, 0.25)).toMatchObject({ scale: 0.5 });
    expect(kioskScreen(800, 600, Number.NaN)).toMatchObject({ scale: 1 });
  });

  it("reports the rotated sides, their format and the mode", () => {
    expect(
      kioskScreen(1920, 1080, 1, { rotation: 90, mode: "screen" }),
    ).toEqual({
      width: 1080,
      height: 1920,
      scale: 1,
      format: "9x16",
      mode: "screen",
    });
    expect(
      kioskScreen(1920, 1080, 1, { rotation: 180, mode: "scroll" }),
    ).toEqual({
      width: 1920,
      height: 1080,
      scale: 1,
      format: "16x9",
      mode: "scroll",
    });
  });

  it("is null for a viewport without size", () => {
    expect(kioskScreen(0, 1080, 1)).toBeNull();
    expect(kioskScreen(1920, Number.NaN, 1)).toBeNull();
  });
});

// ── Slides: payload schema 2 (#221) ───────────────────────────────────────

const DASHBOARD_ID = "4c1e2d3f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const LOGO_ID = "11111111-1111-4111-8111-111111111111";
const BACKGROUND_ID = "22222222-2222-4222-8222-222222222222";
const SHA_LOGO = "a".repeat(64);
const SHA_BACKGROUND = "b".repeat(64);
const SHA_NEW_LOGO = "c".repeat(64);

function image(id: string, sha256: string) {
  return {
    id,
    sha256,
    contentType: "image/png" as const,
    width: 512,
    height: 512,
    bytes: 1024,
    url: `/v1/device/images/${id}?v=${sha256}`,
  };
}

function slidesPayload(
  version: string,
  images = [image(LOGO_ID, SHA_LOGO), image(BACKGROUND_ID, SHA_BACKGROUND)],
): DeviceDashboardV2Response {
  return {
    version,
    schema: 2,
    refreshAfterSec: 60,
    timeZone: "Europe/Berlin",
    dashboard: {
      id: DASHBOARD_ID,
      name: "Wurfel",
      showHeader: true,
      logo: images[0] ? { imageId: images[0].id } : null,
    },
    theme: { name: "netrics Dark", tokens: BUILTIN_THEMES.netrics_dark.tokens },
    rotation: { autoAdvance: true, transition: "fade" },
    grid: { columns: 12, rows: 8 },
    slides: [
      {
        id: "33333333-3333-4333-8333-333333333333",
        name: "Sales",
        durationSec: 20,
        background: images[1] ? { imageId: images[1].id, dim: 40 } : null,
        widgets: [],
      },
    ],
    images,
  };
}

/** Schema 2's content with formats, layouts and the device's settings. */
function formatsPayload(
  version: string,
  images?: Parameters<typeof slidesPayload>[1],
): DeviceDashboardV3Response {
  const {
    schema: _s,
    grid: _g,
    slides,
    ...rest
  } = slidesPayload(version, images);
  const format = (columns: number, rows: number, w: number, h: number) => ({
    columns,
    rows,
    reference: [w, h] as [number, number],
  });
  return {
    ...rest,
    schema: 3,
    locale: "en",
    primaryFormat: "16x9",
    formats: {
      "16x9": format(12, 8, 1920, 1080),
      "21x9": format(16, 8, 2520, 1080),
      "4x3": format(9, 8, 1440, 1080),
      "3x4": format(6, 10, 1080, 1440),
      "9x16": format(6, 14, 1080, 1920),
    },
    device: { rotation: 90, displayMode: "screen" },
    slides: slides.map((slide) => ({
      ...slide,
      widgets: slide.widgets.map((widget) => ({
        ...widget,
        min: STUDIO_MIN_WIDGET_SIZE[widget.type],
      })),
      layouts: [],
    })),
  };
}

function serverInfo(dashboardSchemas?: number[]) {
  return json({
    product: "netrics",
    deviceApiVersion: 1,
    version: "1.0.0",
    pairingUrl: "http://kiosk.test/devices/approve",
    ...(dashboardSchemas ? { dashboardSchemas } : {}),
  });
}

function memoryImageCache(initial: Record<string, Blob> = {}) {
  const entries = new Map(Object.entries(initial));
  const cache: KioskImageCache = {
    get: (sha) => Promise.resolve(entries.get(sha) ?? null),
    put: (sha, blob) => {
      entries.set(sha, blob);
      return Promise.resolve();
    },
    prune: (keep) => {
      for (const sha of [...entries.keys()]) {
        if (!keep.has(sha)) entries.delete(sha);
      }
      return Promise.resolve();
    },
  };
  return { cache, entries };
}

function fakeBlobUrls() {
  let next = 0;
  const live = new Set<string>();
  const revoked: string[] = [];
  const urls: KioskBlobUrls = {
    create: () => {
      next += 1;
      const url = `blob:kiosk/${next}`;
      live.add(url);
      return url;
    },
    revoke: (url) => {
      live.delete(url);
      revoked.push(url);
    },
  };
  return { urls, live, revoked };
}

function startWith(options: {
  fetch: typeof fetch;
  storage: KioskStorage;
  imageCache?: KioskImageCache;
  blobUrls?: KioskBlobUrls;
  schemas?: readonly KioskSchema[];
}): KioskClient {
  client = createKioskClient({
    ...options,
    blobUrls: options.blobUrls ?? fakeBlobUrls().urls,
    appVersion: "1.2.3",
  });
  client.start();
  return client;
}

function pairedStorage(extra: Record<string, string> = {}) {
  return memoryStorage({
    [CREDENTIALS_KEY]: JSON.stringify(credentialsFor("a", 24 * 3600 * 1000)),
    ...extra,
  });
}

function imageRoute(bytes: Record<string, string>) {
  return (call: Call) => {
    const id = call.path.split("/").at(-1)!;
    const body = bytes[id];
    return body === undefined
      ? json({ error: "not_found" }, { status: 404 })
      : reply(200, new Blob([body], { type: "image/png" }));
  };
}

describe("serverDashboardSchemas", () => {
  it("reads the listed schemas and treats a missing list as none", () => {
    expect(serverDashboardSchemas({ dashboardSchemas: [1, 2] })).toEqual([
      1, 2,
    ]);
    expect(serverDashboardSchemas({ product: "netrics" })).toEqual([]);
    expect(serverDashboardSchemas(null)).toEqual([]);
  });
});

describe("kiosk payload schema", () => {
  it("asks for schema 2 when the server lists it", async () => {
    const { storage } = pairedStorage();
    const api = fakeApi({
      "GET /v1/server": () => serverInfo([1, 2]),
      "GET /v1/device/dashboard": () =>
        json(slidesPayload("s2"), { headers: { etag: '"s2"' } }),
      "GET /v1/device/images/11111111-1111-4111-8111-111111111111": () =>
        reply(200, new Blob(["logo"], { type: "image/png" })),
      "GET /v1/device/images/22222222-2222-4222-8222-222222222222": () =>
        reply(200, new Blob(["bg"], { type: "image/png" })),
    });
    const kiosk = startWith({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);

    const [request] = api.callsTo("GET /v1/device/dashboard");
    const url = (api.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls
      .map(([input]) => String(input))
      .find((input) => input.startsWith("/v1/device/dashboard"));
    expect(url).toBe(
      "/v1/device/dashboard?schema=2&features=measure_split,items,state,rows&wait=25",
    );
    expect(request!.headers.get("authorization")).toBe("Bearer access-a");
    const state = kiosk.getState().dashboard!;
    expect(isSlidesDashboard(state)).toBe(true);

    // The answer is kept: the next poll does not ask the server again.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.callsTo("GET /v1/server")).toHaveLength(1);
    expect(api.callsTo("GET /v1/device/dashboard")).toHaveLength(2);
  });

  it("keeps schema 1 against a server without dashboardSchemas", async () => {
    const { storage } = pairedStorage();
    const urls: string[] = [];
    const api = fakeApi({
      "GET /v1/server": () => serverInfo(),
      "GET /v1/device/dashboard": () => json(dashboard("v1")),
    });
    const fetchSpy = (async (input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(String(input));
      return api.fetch(input, init);
    }) as typeof fetch;
    const kiosk = startWith({ fetch: fetchSpy, storage });
    await vi.advanceTimersByTimeAsync(0);

    expect(urls).toContain("/v1/device/dashboard?wait=25");
    expect(urls.some((url) => url.includes("schema="))).toBe(false);
    const state = kiosk.getState().dashboard!;
    expect(isSlidesDashboard(state)).toBe(false);
    expect(kiosk.getState().images.size).toBe(0);
  });

  it("keeps the cached slides schema while the server info cannot be read", async () => {
    const { storage } = pairedStorage({
      [DASHBOARD_KEY]: JSON.stringify({
        etag: '"s2"',
        payload: slidesPayload("s2", []),
        updatedAt: T0 - 60_000,
      }),
    });
    let infoUp = false;
    const urls: string[] = [];
    const api = fakeApi({
      "GET /v1/server": () => {
        if (!infoUp) throw new TypeError("fetch failed");
        return serverInfo([1, 2]);
      },
      "GET /v1/device/dashboard": (call) =>
        call.headers.get("if-none-match") === '"s2"'
          ? reply(304, null, { etag: '"s2"' })
          : json(slidesPayload("s2", [])),
    });
    const fetchSpy = (async (input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(String(input));
      return api.fetch(input, init);
    }) as typeof fetch;
    const kiosk = startWith({ fetch: fetchSpy, storage });
    await vi.advanceTimersByTimeAsync(0);

    expect(
      urls.filter((url) => url.startsWith("/v1/device/dashboard")),
    ).toEqual([
      "/v1/device/dashboard?schema=2&features=measure_split,items,state,rows&wait=25",
    ]);
    // Same schema: the ETag is offered and the screen keeps its slides.
    expect(
      api.callsTo("GET /v1/device/dashboard")[0]!.headers.get("if-none-match"),
    ).toBe('"s2"');
    expect(isSlidesDashboard(kiosk.getState().dashboard!)).toBe(true);

    // The server info is asked again until it answers.
    infoUp = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.callsTo("GET /v1/server")).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.callsTo("GET /v1/server")).toHaveLength(2);
  });

  it("does not offer a schema 1 ETag when asking for schema 2", async () => {
    const { storage } = pairedStorage({
      [DASHBOARD_KEY]: JSON.stringify({
        etag: '"v1"',
        payload: dashboard("v1"),
        updatedAt: T0 - 60_000,
      }),
    });
    const api = fakeApi({
      "GET /v1/server": () => serverInfo([1, 2]),
      "GET /v1/device/dashboard": () =>
        json(slidesPayload("s2", []), { headers: { etag: '"s2"' } }),
    });
    const kiosk = startWith({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);

    const [request] = api.callsTo("GET /v1/device/dashboard");
    expect(request!.headers.get("if-none-match")).toBeNull();
    expect(isSlidesDashboard(kiosk.getState().dashboard!)).toBe(true);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(
      api.callsTo("GET /v1/device/dashboard")[1]!.headers.get("if-none-match"),
    ).toBe('"s2"');
  });
});

describe("kiosk payload schema 3 (#277)", () => {
  function dashboardUrls(api: ReturnType<typeof fakeApi>): string[] {
    return (api.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls
      .map(([input]) => String(input))
      .filter((input) => input.startsWith("/v1/device/dashboard"));
  }

  function formatsApi(listed: number[]) {
    return fakeApi({
      "GET /v1/server": () => serverInfo(listed),
      "GET /v1/device/dashboard": (call) => {
        const v3 = call.search.startsWith("?schema=3");
        const etag = v3 ? '"s3"' : '"s2"';
        if (call.headers.get("if-none-match") === etag) {
          return reply(304, null, { etag });
        }
        return json(v3 ? formatsPayload("s3") : slidesPayload("s2"), {
          headers: { etag },
        });
      },
      "GET /v1/device/images/11111111-1111-4111-8111-111111111111": () =>
        reply(200, new Blob(["logo"], { type: "image/png" })),
      "GET /v1/device/images/22222222-2222-4222-8222-222222222222": () =>
        reply(200, new Blob(["bg"], { type: "image/png" })),
    });
  }

  it("stays on schema 2 until the page renders schema 3", async () => {
    const { storage } = pairedStorage();
    const api = formatsApi([1, 2, 3]);
    const kiosk = startWith({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    expect(dashboardUrls(api)).toEqual([
      "/v1/device/dashboard?schema=2&features=measure_split,items,state,rows&wait=25",
    ]);
    expect(isSlidesDashboard(kiosk.getState().dashboard!)).toBe(true);
  });

  it("asks for schema 3 when the page renders it and the server lists it", async () => {
    const { storage, data } = pairedStorage();
    const api = formatsApi([1, 2, 3]);
    const kiosk = startWith({
      fetch: api.fetch,
      storage,
      schemas: [1, 2, 3],
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(dashboardUrls(api)).toEqual([
      "/v1/device/dashboard?schema=3&features=measure_split,items,state,rows&wait=25",
    ]);
    const payload = kiosk.getState().dashboard!;
    expect(isFormatsDashboard(payload)).toBe(true);
    expect(dashboardSchemaOf(payload)).toBe(3);
    expect(isFormatsDashboard(payload) && payload.device.rotation).toBe(90);
    // Its images are loaded like schema 2's.
    expect([...kiosk.getState().images.keys()].sort()).toEqual([
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
    ]);
    // Kept for a reload, and polled with its own ETag.
    expect(JSON.parse(data.get(DASHBOARD_KEY)!).payload.schema).toBe(3);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(
      api.callsTo("GET /v1/device/dashboard")[1]!.headers.get("if-none-match"),
    ).toBe('"s3"');
  });

  it("asks for schema 2 from a server that does not list 3", async () => {
    const { storage } = pairedStorage();
    const api = formatsApi([1, 2]);
    const kiosk = startWith({
      fetch: api.fetch,
      storage,
      schemas: [1, 2, 3],
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(dashboardUrls(api)).toEqual([
      "/v1/device/dashboard?schema=2&features=measure_split,items,state,rows&wait=25",
    ]);
    expect(isSlidesDashboard(kiosk.getState().dashboard!)).toBe(true);
  });

  it("does not show a cached schema 3 payload on a page without it", async () => {
    const cached = JSON.stringify({
      etag: '"s3"',
      payload: formatsPayload("s3", []),
      updatedAt: T0 - 60_000,
    });
    const { storage } = pairedStorage({ [DASHBOARD_KEY]: cached });
    const api = fakeApi({
      "GET /v1/server": () => {
        throw new TypeError("fetch failed");
      },
      "GET /v1/device/dashboard": () => {
        throw new TypeError("fetch failed");
      },
    });
    const kiosk = startWith({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    expect(kiosk.getState().dashboard).toBeNull();
    // Nor is its ETag offered for another schema. (The failed request
    // asked for a wait: it is retried at once without one, #789.)
    expect(dashboardUrls(api)).toEqual([
      "/v1/device/dashboard?wait=25",
      "/v1/device/dashboard",
    ]);
    expect(
      api
        .callsTo("GET /v1/device/dashboard")[0]
        ?.headers.get("if-none-match") ?? null,
    ).toBeNull();

    kiosk.stop();
    const { storage: modern } = pairedStorage({ [DASHBOARD_KEY]: cached });
    const restored = startWith({
      fetch: api.fetch,
      storage: modern,
      schemas: [1, 2, 3],
    });
    expect(isFormatsDashboard(restored.getState().dashboard!)).toBe(true);
  });
});

describe("kiosk images", () => {
  it("downloads missing images with the device token, caches them by sha256 and shows blob URLs", async () => {
    const { storage } = pairedStorage();
    const { cache, entries } = memoryImageCache();
    const blobs = fakeBlobUrls();
    const api = fakeApi({
      "GET /v1/server": () => serverInfo([1, 2]),
      "GET /v1/device/dashboard": () =>
        json(slidesPayload("s2"), { headers: { etag: '"s2"' } }),
      [`GET /v1/device/images/${LOGO_ID}`]: imageRoute({ [LOGO_ID]: "logo" }),
      [`GET /v1/device/images/${BACKGROUND_ID}`]: imageRoute({
        [BACKGROUND_ID]: "bg",
      }),
    });
    const kiosk = startWith({
      fetch: api.fetch,
      storage,
      imageCache: cache,
      blobUrls: blobs.urls,
    });
    await vi.advanceTimersByTimeAsync(0);

    const [logoRequest] = api.callsTo(`GET /v1/device/images/${LOGO_ID}`);
    expect(logoRequest!.headers.get("authorization")).toBe("Bearer access-a");
    expect([...entries.keys()].sort()).toEqual([SHA_LOGO, SHA_BACKGROUND]);
    const images = kiosk.getState().images;
    expect(images.get(LOGO_ID)).toEqual({
      id: LOGO_ID,
      url: expect.stringMatching(/^blob:/),
      width: 512,
      height: 512,
    });
    expect(images.get(BACKGROUND_ID)?.url).toMatch(/^blob:/);
    expect(blobs.live.size).toBe(2);
  });

  it("uses cached images without downloading them", async () => {
    const { storage } = pairedStorage();
    const { cache } = memoryImageCache({
      [SHA_LOGO]: new Blob(["logo"], { type: "image/png" }),
      [SHA_BACKGROUND]: new Blob(["bg"], { type: "image/png" }),
    });
    const api = fakeApi({
      "GET /v1/server": () => serverInfo([1, 2]),
      "GET /v1/device/dashboard": () => json(slidesPayload("s2")),
    });
    const kiosk = startWith({ fetch: api.fetch, storage, imageCache: cache });
    await vi.advanceTimersByTimeAsync(0);

    expect(
      api.calls.some((call) => call.path.startsWith("/v1/device/images")),
    ).toBe(false);
    expect(kiosk.getState().images.size).toBe(2);
  });

  it("downloads only the new hash, revokes the old URL and prunes its cache entry", async () => {
    const { storage } = pairedStorage();
    const { cache, entries } = memoryImageCache();
    const blobs = fakeBlobUrls();
    let payload = slidesPayload("s2");
    const api = fakeApi({
      "GET /v1/server": () => serverInfo([1, 2]),
      "GET /v1/device/dashboard": () => json(payload),
      [`GET /v1/device/images/${LOGO_ID}`]: imageRoute({ [LOGO_ID]: "logo" }),
      [`GET /v1/device/images/${BACKGROUND_ID}`]: imageRoute({
        [BACKGROUND_ID]: "bg",
      }),
    });
    const kiosk = startWith({
      fetch: api.fetch,
      storage,
      imageCache: cache,
      blobUrls: blobs.urls,
    });
    await vi.advanceTimersByTimeAsync(0);
    const oldLogo = kiosk.getState().images.get(LOGO_ID)!.url;
    const background = kiosk.getState().images.get(BACKGROUND_ID)!.url;

    // The logo is replaced (same id, new bytes): a new hash.
    payload = slidesPayload("s3", [
      image(LOGO_ID, SHA_NEW_LOGO),
      image(BACKGROUND_ID, SHA_BACKGROUND),
    ]);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(api.callsTo(`GET /v1/device/images/${LOGO_ID}`)).toHaveLength(2);
    expect(api.callsTo(`GET /v1/device/images/${BACKGROUND_ID}`)).toHaveLength(
      1,
    );
    expect(blobs.revoked).toEqual([oldLogo]);
    expect(kiosk.getState().images.get(BACKGROUND_ID)!.url).toBe(background);
    expect(kiosk.getState().images.get(LOGO_ID)!.url).not.toBe(oldLogo);
    expect([...entries.keys()].sort()).toEqual([SHA_BACKGROUND, SHA_NEW_LOGO]);
  });

  it("retries an image that failed on the next poll", async () => {
    const { storage } = pairedStorage();
    let imagesUp = false;
    const api = fakeApi({
      "GET /v1/server": () => serverInfo([1, 2]),
      "GET /v1/device/dashboard": (call) =>
        call.headers.get("if-none-match")
          ? reply(304, null)
          : json(slidesPayload("s2"), { headers: { etag: '"s2"' } }),
      [`GET /v1/device/images/${LOGO_ID}`]: () => {
        if (!imagesUp) throw new TypeError("fetch failed");
        return reply(200, new Blob(["logo"], { type: "image/png" }));
      },
      [`GET /v1/device/images/${BACKGROUND_ID}`]: imageRoute({
        [BACKGROUND_ID]: "bg",
      }),
    });
    const kiosk = startWith({ fetch: api.fetch, storage });
    await vi.advanceTimersByTimeAsync(0);
    expect(kiosk.getState().images.has(LOGO_ID)).toBe(false);
    expect(kiosk.getState().images.has(BACKGROUND_ID)).toBe(true);
    expect(kiosk.getState().offline).toBe(false);

    imagesUp = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(kiosk.getState().images.has(LOGO_ID)).toBe(true);
    expect(api.callsTo(`GET /v1/device/images/${BACKGROUND_ID}`)).toHaveLength(
      1,
    );
  });

  it("never sends the token to an image URL outside the device API", async () => {
    const { storage } = pairedStorage();
    const evil = {
      ...image(LOGO_ID, SHA_LOGO),
      url: "https://elsewhere.example/steal",
    };
    const urls: string[] = [];
    const api = fakeApi({
      "GET /v1/server": () => serverInfo([1, 2]),
      "GET /v1/device/dashboard": () => json(slidesPayload("s2", [evil])),
    });
    const fetchSpy = (async (input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(String(input));
      return api.fetch(input, init);
    }) as typeof fetch;
    const kiosk = startWith({ fetch: fetchSpy, storage });
    await vi.advanceTimersByTimeAsync(0);

    expect(urls.some((url) => url.includes("elsewhere"))).toBe(false);
    expect(kiosk.getState().images.size).toBe(0);
  });

  it("starts offline with the cached payload and its cached images", async () => {
    const { storage } = pairedStorage({
      [DASHBOARD_KEY]: JSON.stringify({
        etag: '"s2"',
        payload: slidesPayload("s2"),
        updatedAt: T0 - 3600_000,
      }),
    });
    const { cache } = memoryImageCache({
      [SHA_LOGO]: new Blob(["logo"], { type: "image/png" }),
      [SHA_BACKGROUND]: new Blob(["bg"], { type: "image/png" }),
    });
    const api = fakeApi({});
    const kiosk = startWith({ fetch: api.fetch, storage, imageCache: cache });
    await vi.advanceTimersByTimeAsync(0);

    const state = kiosk.getState();
    expect(state.phase).toBe("paired");
    expect(state.offline).toBe(true);
    expect(state.dashboard?.version).toBe("s2");
    expect(isSlidesDashboard(state.dashboard!)).toBe(true);
    expect(state.images.size).toBe(2);
    expect(state.updatedAt).toBe(T0 - 3600_000);
  });

  it("revokes every image URL and empties the cache when the device is revoked", async () => {
    const { storage } = pairedStorage();
    const { cache, entries } = memoryImageCache();
    const blobs = fakeBlobUrls();
    let revoked = false;
    const api = fakeApi({
      "GET /v1/server": () => serverInfo([1, 2]),
      "GET /v1/device/dashboard": () =>
        revoked
          ? json({ error: "unauthorized" }, { status: 401 })
          : json(slidesPayload("s2")),
      "POST /v1/device/token": () =>
        json({ error: "unauthorized" }, { status: 401 }),
      "POST /v1/device/pairings": () => pairingResponse(),
      [`GET /v1/device/images/${LOGO_ID}`]: imageRoute({ [LOGO_ID]: "logo" }),
      [`GET /v1/device/images/${BACKGROUND_ID}`]: imageRoute({
        [BACKGROUND_ID]: "bg",
      }),
    });
    const kiosk = startWith({
      fetch: api.fetch,
      storage,
      imageCache: cache,
      blobUrls: blobs.urls,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(blobs.live.size).toBe(2);

    revoked = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(kiosk.getState().phase).toBe("pairing");
    expect(kiosk.getState().images.size).toBe(0);
    expect(blobs.live.size).toBe(0);
    expect(entries.size).toBe(0);
  });
});
