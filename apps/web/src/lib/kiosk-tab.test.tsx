import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeviceCredentials } from "@netrics/contracts";

import { OtherTabScreen } from "@/app/(site)/kiosk/kiosk-view";
import { WEB_CATALOGS } from "@/lib/i18n/catalogs";
import { I18nProvider } from "@/lib/i18n/client";

import {
  CREDENTIALS_KEY,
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
  tab.start((owner) => seen.push(owner));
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

    // "Use this tab": the second runs, the first stops at once.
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
    await vi.advanceTimersByTimeAsync(OWNER_STALE_MS + 2 * OWNER_HEARTBEAT_MS);
    expect(third.owner()).toBe(true);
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
