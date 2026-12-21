import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeviceCredentials } from "@netrics/contracts";

import { OtherTabScreen } from "@/app/(screen)/kiosk/kiosk-view";
import { WEB_CATALOGS } from "@/lib/i18n/catalogs";
import { I18nProvider } from "@/lib/i18n/client";

import {
  CREDENTIALS_KEY,
  DASHBOARD_KEY,
  createKioskClient,
  type KioskClient,
  type KioskStorage,
} from "./kiosk-client";
import {
  OWNER_CONFIRM_MS,
  OWNER_HEARTBEAT_MS,
  OWNER_KEY,
  OWNER_STALE_MS,
  createKioskTab,
  runWhenOwner,
  type KioskTab,
  type KioskTabChannel,
} from "./kiosk-tab";

// One kiosk tab per browser (#988, owner decision 2026-12-04).

const T0 = Date.parse("2026-12-04T10:00:00.000Z");

/** One browser: its localStorage, `storage` events and BroadcastChannel. */
function browser() {
  const data = new Map<string, string>();
  const watchers = new Set<{ tab: string; changed: () => void }>();
  const channels = new Set<KioskTabChannel>();
  const storageOf = (tab: string): KioskStorage => {
    // Other tabs hear of a change, as with the `storage` event.
    const told = () => {
      for (const watcher of watchers)
        if (watcher.tab !== tab) queueMicrotask(watcher.changed);
    };
    return {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        data.set(key, value);
        told();
      },
      removeItem: (key) => {
        data.delete(key);
        told();
      },
    };
  };
  const channel = (): KioskTabChannel => {
    const own: KioskTabChannel = {
      onmessage: null,
      postMessage: (message) => {
        for (const other of channels)
          if (other !== own)
            queueMicrotask(() => other.onmessage?.({ data: message }));
      },
      close: () => void channels.delete(own),
    };
    channels.add(own);
    return own;
  };
  const tab = (id: string, withChannel = true): KioskTab =>
    createKioskTab({
      storage: storageOf(id),
      id,
      channel: withChannel ? channel() : null,
      watch: (changed) => {
        const watcher = { tab: id, changed };
        watchers.add(watcher);
        return () => void watchers.delete(watcher);
      },
    });
  return { data, storageOf, tab };
}

/** A tab's ownership as it was last reported. */
function started(tab: KioskTab) {
  const seen: boolean[] = [];
  tab.start((owner) => void seen.push(owner));
  return { seen, owner: () => seen.at(-1) ?? null };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("kiosk tab ownership", () => {
  it("runs in the first tab; a second one waits and can take over", async () => {
    const b = browser();
    const first = started(b.tab("one"));
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS);
    expect(first.owner()).toBe(true);

    const secondTab = b.tab("two");
    const second = started(secondTab);
    expect(second.owner()).toBe(false);
    // The first keeps it as long as it beats.
    await vi.advanceTimersByTimeAsync(5 * OWNER_STALE_MS);
    expect(first.owner()).toBe(true);
    expect(second.owner()).toBe(false);

    // "Use this tab": the second runs at once, and the first stops (#992).
    secondTab.takeOver();
    expect(second.owner()).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(first.owner()).toBe(false);
    await vi.advanceTimersByTimeAsync(5 * OWNER_STALE_MS);
    expect(first.owner()).toBe(false);
    expect(second.owner()).toBe(true);
  });

  it("learns of a takeover on its heartbeat without a channel", async () => {
    const b = browser();
    const first = started(b.tab("one", false));
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS);
    const secondTab = b.tab("two", false);
    started(secondTab);
    secondTab.takeOver();
    await vi.advanceTimersByTimeAsync(OWNER_HEARTBEAT_MS);
    expect(first.owner()).toBe(false);
  });

  it("lets a waiting tab run once the owner closes or stops beating", async () => {
    const b = browser();
    const firstTab = b.tab("one");
    started(firstTab);
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS);
    const second = started(b.tab("two"));
    // Closed: the record goes, and the waiting tab claims the kiosk.
    firstTab.stop();
    expect(b.data.has(OWNER_KEY)).toBe(false);
    await vi.advanceTimersByTimeAsync(OWNER_HEARTBEAT_MS + OWNER_CONFIRM_MS);
    expect(second.owner()).toBe(true);

    // A frozen owner (a crashed tab) is replaced once its record is stale.
    const c = browser();
    c.data.set(OWNER_KEY, JSON.stringify({ tab: "gone", at: Date.now() }));
    const third = started(c.tab("three"));
    expect(third.owner()).toBe(false);
    // Claimed and run once stale.
    await vi.advanceTimersByTimeAsync(OWNER_STALE_MS + 2 * OWNER_HEARTBEAT_MS);
    expect(third.owner()).toBe(true);
  });

  it("does not take over when it cannot write its record (#992)", async () => {
    const b = browser();
    const first = started(b.tab("one"));
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS);
    expect(first.owner()).toBe(true);
    // Storage then takes nothing more, even without the cached payload.
    const storage = b.storageOf("two");
    const secondTab = createKioskTab({
      storage: {
        ...storage,
        setItem: () => {
          throw new Error("QuotaExceeded");
        },
      },
      id: "two",
    });
    const second = started(secondTab);
    secondTab.takeOver();
    await vi.advanceTimersByTimeAsync(OWNER_HEARTBEAT_MS);
    // The first tab's record still names it: two tabs never run, not
    // even until the next heartbeat.
    expect(second.seen).not.toContain(true);
    expect(first.owner()).toBe(true);
  });

  it("runs alone when storage cannot be used at all", async () => {
    const tab = createKioskTab({
      storage: {
        getItem: () => {
          throw new Error("SecurityError");
        },
        setItem: () => {
          throw new Error("SecurityError");
        },
        removeItem: () => {
          throw new Error("SecurityError");
        },
      },
      id: "alone",
    });
    const alone = started(tab);
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS);
    expect(alone.owner()).toBe(true);
  });

  it("still shows the cached payload offline after making room for its record (#992)", async () => {
    const b = browser();
    b.data.set(
      CREDENTIALS_KEY,
      JSON.stringify({
        accessToken: "access-a",
        accessTokenExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        refreshToken: "refresh-a",
        refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      } satisfies DeviceCredentials),
    );
    b.data.set(
      DASHBOARD_KEY,
      JSON.stringify({
        etag: '"v1"',
        payload: {
          version: "v1",
          refreshAfterSec: 60,
          timeZone: "UTC",
          dashboard: null,
          tiles: [],
        },
        updatedAt: Date.now() - 60_000,
      }),
    );
    // Full: nothing more fits while the cached payload is there.
    const shared = b.storageOf("one");
    const storage: KioskStorage = {
      ...shared,
      setItem: (key, value) => {
        if (b.data.has(DASHBOARD_KEY)) throw new Error("QuotaExceeded");
        shared.setItem(key, value);
      },
    };
    // Offline: only the cached payload can be shown.
    const offline = (() =>
      Promise.reject(new TypeError("fetch failed"))) as typeof fetch;
    const clients: KioskClient[] = [];
    const stop = runWhenOwner(createKioskTab({ storage, id: "one" }), () => {
      const client = createKioskClient({
        fetch: offline,
        storage,
        appVersion: "1.2.3",
      });
      clients.push(client);
      client.start();
      return () => client.stop();
    });
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS + 100);
    expect(clients).toHaveLength(1);
    expect(b.data.has(OWNER_KEY)).toBe(true);
    expect(clients[0]!.getState().dashboard?.version).toBe("v1");
    stop();
  });

  it("claims in a full storage by making room, so only one tab runs (#992)", async () => {
    const b = browser();
    // Full: nothing more fits while the cached payload is there.
    b.data.set(DASHBOARD_KEY, "cached payload");
    const full = (id: string): KioskTab => {
      const storage = b.storageOf(id);
      return createKioskTab({
        storage: {
          ...storage,
          setItem: (key, value) => {
            if (b.data.has(DASHBOARD_KEY)) throw new Error("QuotaExceeded");
            storage.setItem(key, value);
          },
        },
        id,
      });
    };
    const one = started(full("one"));
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS);
    const two = started(full("two"));
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS + OWNER_HEARTBEAT_MS);
    expect(one.owner()).toBe(true);
    expect(two.owner()).toBe(false);
  });

  it("tells both of two tabs opened at once, the waiting one too (#990)", async () => {
    const b = browser();
    const one = started(b.tab("one"));
    // The second tab read the record before the first one's write reached
    // it (two processes): both claim, the later write wins.
    const lagging = b.storageOf("two");
    let first = true;
    const twoTab = createKioskTab({
      storage: {
        ...lagging,
        getItem: (key) => {
          if (key === OWNER_KEY && first) {
            first = false;
            return null;
          }
          return lagging.getItem(key);
        },
      },
      id: "two",
    });
    const two = started(twoTab);
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS);
    // Neither stays undecided ("Loading" for ever).
    expect(one.owner()).not.toBeNull();
    expect(two.owner()).not.toBeNull();
    expect([one.owner(), two.owner()].filter(Boolean)).toHaveLength(1);
  });

  it("frees a claim not yet confirmed on stop: Strict Mode's remount runs (#990)", async () => {
    const b = browser();
    // React Strict Mode: the effect runs, is cleaned up at once, and runs
    // again, each time with a new tab instance of the same page.
    const mounted = b.tab("mount-1");
    started(mounted);
    mounted.stop();
    const remounted = started(b.tab("mount-2"));
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS);
    expect(remounted.owner()).toBe(true);
  });

  it("runs only one of two tabs opened at once", async () => {
    const b = browser();
    const one = started(b.tab("one"));
    const two = started(b.tab("two"));
    await vi.advanceTimersByTimeAsync(
      OWNER_CONFIRM_MS + 10 * OWNER_HEARTBEAT_MS,
    );
    expect([one.owner(), two.owner()].filter(Boolean)).toHaveLength(1);
  });
});

describe("only the owner tab runs the kiosk", () => {
  it("never rotates tokens or polls from a waiting tab", async () => {
    const b = browser();
    const calls: string[] = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init: RequestInit = {}) => {
        calls.push(
          `${init.method ?? "GET"} ${new URL(String(input), "http://kiosk.test").pathname}`,
        );
        return new Response(null, { status: 503 });
      },
    ) as unknown as typeof fetch;
    // A pairing due for rotation: whichever tab runs rotates it.
    const due: DeviceCredentials = {
      accessToken: "access-a",
      accessTokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      refreshToken: "refresh-a",
      refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    };
    b.data.set(CREDENTIALS_KEY, JSON.stringify(due));
    const clients: Record<string, KioskClient[]> = { one: [], two: [] };
    const run = (id: string) =>
      runWhenOwner(b.tab(id), () => {
        const client = createKioskClient({
          fetch: fetchMock,
          storage: b.storageOf(id),
          appVersion: "1.2.3",
        });
        clients[id]!.push(client);
        client.start();
        return () => client.stop();
      });
    const stopOne = run("one");
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS);
    const ownerCalls = calls.length;
    expect(clients.one).toHaveLength(1);
    expect(ownerCalls).toBeGreaterThan(0);
    const stopTwo = run("two");
    await vi.advanceTimersByTimeAsync(60_000);
    // The second tab never made a client, so it sent nothing.
    expect(clients.two).toHaveLength(0);
    stopOne();
    stopTwo();
  });
});

describe("takeovers during a token rotation (#992)", () => {
  /**
   * A device API that holds to the rotation rule of ADR 0011 (amended by
   * #992): a repeat of a rotated token within 5 minutes, before any
   * successor was rotated, gets a sibling pair and keeps the earlier ones;
   * rotating one sibling ends the others; any other reuse revokes the
   * device. Answers take a second.
   */
  function siblingServer() {
    interface Token {
      access: string;
      parent: string | null;
      live: boolean;
      rotatedAt: number | null;
      children: string[];
    }
    const tokens = new Map<string, Token>([
      [
        "refresh-a",
        {
          access: "access-a",
          parent: null,
          live: true,
          rotatedAt: null,
          children: [],
        },
      ],
    ]);
    const state = { revoked: false, presented: [] as string[] };
    let issued = 0;
    const exchange = (presented: string): DeviceCredentials | null => {
      const token = tokens.get(presented);
      if (!token || state.revoked) return null;
      if (token.live) {
        const parent = token.parent ? tokens.get(token.parent) : null;
        for (const sibling of parent?.children ?? [])
          if (sibling !== presented) tokens.get(sibling)!.live = false;
        token.live = false;
        token.rotatedAt = Date.now();
      } else {
        // A sibling another rotation ended: refused, as SQL's `invalid`;
        // the device stays usable.
        if (token.rotatedAt === null) return null;
        const children = token.children.map((child) => tokens.get(child)!);
        const retry =
          Date.now() - token.rotatedAt <= 300_000 &&
          !children.some((child) => child.rotatedAt !== null) &&
          children.some((child) => child.live) &&
          children.length < 5;
        if (!retry) {
          state.revoked = true;
          return null;
        }
      }
      issued += 1;
      const next: DeviceCredentials = {
        accessToken: `access-${issued + 1}`,
        accessTokenExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        refreshToken: `refresh-${issued + 1}`,
        refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
      tokens.set(next.refreshToken, {
        access: next.accessToken,
        parent: presented,
        live: true,
        rotatedAt: null,
        children: [],
      });
      token.children.push(next.refreshToken);
      return next;
    };
    const fetchMock = (async (
      input: RequestInfo | URL,
      init: RequestInit = {},
    ) => {
      const path = new URL(String(input), "http://kiosk.test").pathname;
      if (path === "/v1/device/token") {
        const token = (
          JSON.parse(String(init.body)) as { refreshToken: string }
        ).refreshToken;
        state.presented.push(token);
        const next = exchange(token);
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return next
          ? Response.json({ credentials: next })
          : Response.json({ error: "unauthorized" }, { status: 401 });
      }
      if (path === "/v1/device/dashboard") {
        const header = new Headers(init.headers).get("authorization");
        const ok =
          !state.revoked &&
          [...tokens.values()].some(
            (token) => token.live && header === `Bearer ${token.access}`,
          );
        return ok
          ? Response.json({
              version: "v1",
              refreshAfterSec: 60,
              timeZone: "UTC",
              dashboard: null,
              tiles: [],
            })
          : Response.json({ error: "unauthorized" }, { status: 401 });
      }
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    const valid = (refresh: string) =>
      !state.revoked && tokens.get(refresh)?.live === true;
    return { fetch: fetchMock, state, valid };
  }

  /** A browser whose stored pair is due for rotation, and its tabs. */
  function kioskBrowser() {
    const b = browser();
    b.data.set(
      CREDENTIALS_KEY,
      JSON.stringify({
        accessToken: "access-a",
        accessTokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        refreshToken: "refresh-a",
        refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      } satisfies DeviceCredentials),
    );
    const server = siblingServer();
    const clients: Record<string, KioskClient[]> = {};
    const tabs: Record<string, KioskTab> = {};
    const stops: Record<string, () => void> = {};
    const run = (id: string) => {
      tabs[id] = b.tab(id);
      clients[id] = [];
      stops[id] = runWhenOwner(tabs[id]!, () => {
        const client = createKioskClient({
          fetch: server.fetch,
          storage: b.storageOf(id),
          appVersion: "1.2.3",
        });
        clients[id]!.push(client);
        client.start();
        return () => client.stop();
      });
    };
    const stored = () =>
      (JSON.parse(b.data.get(CREDENTIALS_KEY)!) as DeviceCredentials)
        .refreshToken;
    return { b, server, clients, tabs, stops, run, stored };
  }

  it("runs the new tab at once, and both rotations leave the screen paired", async () => {
    const k = kioskBrowser();
    k.run("one");
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS + 100);
    // The first tab is rotating; the second takes over meanwhile.
    expect(k.server.state.presented).toEqual(["refresh-a"]);
    k.run("two");
    k.tabs.two!.takeOver();
    await vi.advanceTimersByTimeAsync(100);
    // It runs without waiting for the first tab's rotation, and presents
    // the same refresh token: the server answers with a sibling pair.
    expect(k.clients.two).toHaveLength(1);
    expect(k.server.state.presented).toEqual(["refresh-a", "refresh-a"]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(k.server.valid(k.stored())).toBe(true);
    expect(k.clients.two![0]!.getState().phase).toBe("paired");
    // An hour on, the stored line rotates on and the screen stays paired.
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(k.server.state.revoked).toBe(false);
    expect(k.server.valid(k.stored())).toBe(true);
    expect(k.clients.two![0]!.getState().phase).toBe("paired");
    k.stops.one!();
    k.stops.two!();
  });

  it("stays paired through chained takeovers and an owner that navigates away", async () => {
    const k = kioskBrowser();
    k.run("one");
    await vi.advanceTimersByTimeAsync(OWNER_CONFIRM_MS + 100);
    // B takes over while A rotates; C takes over from B before A's
    // rotation is answered; then C's page navigates away mid-rotation and
    // a fourth tab opens.
    k.run("two");
    k.tabs.two!.takeOver();
    await vi.advanceTimersByTimeAsync(100);
    k.run("three");
    k.tabs.three!.takeOver();
    await vi.advanceTimersByTimeAsync(100);
    k.stops.three!();
    k.run("four");
    await vi.advanceTimersByTimeAsync(OWNER_HEARTBEAT_MS + OWNER_CONFIRM_MS);
    expect(k.clients.four).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(k.server.valid(k.stored())).toBe(true);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(k.server.state.revoked).toBe(false);
    expect(k.clients.four![0]!.getState().phase).toBe("paired");
    for (const stop of Object.values(k.stops)) stop();
  });
});

describe("the takeover screen", () => {
  it.each([
    ["en", "This screen is already open in another tab", "Use this tab"],
    [
      "de",
      "Dieser Bildschirm ist bereits in einem anderen Tab geöffnet",
      "Diesen Tab verwenden",
    ],
  ] as const)("says so in %s", (locale, title, button) => {
    const html = renderToStaticMarkup(
      <I18nProvider locale={locale} messages={WEB_CATALOGS[locale]}>
        <OtherTabScreen onTakeOver={() => undefined} />
      </I18nProvider>,
    );
    expect(html).toContain(title);
    expect(html).toContain(`>${button}</button>`);
  });
});
