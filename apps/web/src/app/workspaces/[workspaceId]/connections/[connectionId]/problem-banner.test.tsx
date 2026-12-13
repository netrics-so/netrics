// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { CommandRegistryProvider } from "@/lib/commands/registry";
import { webTranslator } from "@/lib/i18n/catalogs";
import { renderI18n } from "@/lib/i18n/test-render";
import { NotifyProvider } from "@/lib/notify/notify-provider";

import type { ConnectionPageData } from "./load-connection";
import { ProblemBanner } from "./problem-banner";
import { SyncNowProvider } from "./sync-now";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => "/workspaces/w/connections/c",
  useSearchParams: () => new URLSearchParams("oauth=denied"),
}));
vi.mock("@/lib/i18n/server", () => ({
  getT: async (namespace: string) => webTranslator("en", namespace as never),
}));

const BASE = "/workspaces/w/connections/c";

/** A healthy token connection an editor may change; `extra` overrides. */
function data(
  extra: {
    connection?: Record<string, unknown>;
    state?: Record<string, unknown>;
    page?: Partial<ConnectionPageData>;
  } = {},
): ConnectionPageData {
  const connection = {
    id: "c",
    name: "Railway apps",
    connectorId: "railway",
    connectorName: "Railway",
    oauth: null,
    customApi: null,
    setupPending: false,
    state: { authState: "ok", authReason: null, ...extra.state },
    ...extra.connection,
  };
  return {
    workspaceId: "w",
    basePath: BASE,
    role: "editor",
    activeProjectId: null,
    locale: "en",
    detail: {
      history: { incompleteDatasets: [] },
    } as unknown as ConnectionPageData["detail"],
    connection: connection as unknown as ConnectionPageData["connection"],
    connector: undefined,
    pinnedVersion: null,
    canUpdate: true,
    canDelete: true,
    canReadData: true,
    authFailed: connection.state.authState === "auth_failed",
    needsReconnect: connection.state.authState === "needs_reauthorization",
    authMessage: undefined,
    keyStrategy: null,
    keyName: "Railway",
    appStore: false,
    appleAds: false,
    searchConsole: false,
    storeConnection: false,
    canReloadHistory: true,
    historyNote: null,
    ...extra.page,
  };
}

async function render(
  page: ConnectionPageData,
  tab: "overview" | "sync" = "overview",
  reconnectFailure: Parameters<
    typeof ProblemBanner
  >[0]["reconnectFailure"] = null,
) {
  const element = await ProblemBanner({ data: page, tab, reconnectFailure });
  const box = document.createElement("div");
  box.innerHTML = element ? renderI18n(element) : "";
  return box;
}

const banners = (box: HTMLElement) =>
  box.querySelectorAll('[data-slot="banner"]');
const links = (box: HTMLElement) =>
  [...box.querySelectorAll("a")].map((a) => [
    a.textContent,
    a.getAttribute("href"),
  ]);

describe("ProblemBanner: an outage", () => {
  const outage = (
    locale: "en" | "de" = "en",
    failures = 4,
    nextDueAt = "2099-12-10T12:25:00Z",
    /** Failed syncs in a row; null leaves it out, as an older API. */
    syncs: number | null = failures,
  ) =>
    data({
      state: {
        authState: "outage",
        health: "outage",
        // Failed attempts: retries included.
        consecutiveFailures: failures + 2,
        ...(syncs === null ? {} : { failedSyncs: syncs }),
        lastSuccessAt: "2026-12-09T08:00:00Z",
        nextDueAt,
      },
      page: {
        locale,
        detail: {
          history: { incompleteDatasets: [] },
          syncRuns: [
            {
              startedAt: "2026-12-10T11:00:00Z",
              status: "failed",
              errorClass: "transient",
              errorMessage: "App Store Connect answered 503.",
              errorCode: null,
            },
          ],
        } as unknown as ConnectionPageData["detail"],
      },
    });

  it("says how many syncs failed, since when, the last error, that netrics keeps trying, and what to do", async () => {
    const box = await render(outage());
    expect(banners(box)).toHaveLength(1);
    const text = box.textContent ?? "";
    expect(text).toContain("The last 4 syncs failed");
    expect(text).toContain("Failing since");
    expect(text).toContain(
      "Last error: Temporary error: App Store Connect answered 503.",
    );
    expect(text).toContain("netrics keeps trying. Next try:");
    expect(text).toContain("If the provider has a disruption");
    // Points at the banner's own button (#1190).
    expect(text).toContain("Otherwise try again now");
    expect(links(box)).toEqual([
      ["See the runs", `${BASE}?tab=sync#sync-runs`],
    ]);
  });

  it("words it by failed syncs, not attempts: one is a warning, two and more the outage (#1193)", async () => {
    const tone = (box: HTMLElement) =>
      box.querySelector('[data-slot="banner"]')?.getAttribute("data-tone");
    // One failed sync and its two failed retries.
    const one = await render(outage("en", 1));
    expect(one.textContent).toContain("The last sync failed");
    expect(tone(one)).toBe("warning");
    expect(links(one)).toEqual([
      ["See the runs", `${BASE}?tab=sync#sync-runs`],
    ]);
    const two = await render(outage("en", 2));
    expect(two.textContent).toContain("The last 2 syncs failed");
    expect(tone(two)).toBe("error");
    const five = await render(outage("en", 5));
    expect(five.textContent).toContain("The last 5 syncs failed");
    expect(tone(five)).toBe("error");
  });

  it("words it by failed attempts, as before, without the count (an older API)", async () => {
    const tone = (box: HTMLElement) =>
      box.querySelector('[data-slot="banner"]')?.getAttribute("data-tone");
    const once = await render(
      data({
        state: {
          authState: "outage",
          health: "outage",
          consecutiveFailures: 1,
          lastSuccessAt: null,
          nextDueAt: null,
        },
        page: { detail: outage().detail },
      }),
    );
    expect(once.textContent).toContain("The last sync failed");
    expect(tone(once)).toBe("warning");
    const four = await render(outage("en", 2, undefined, null));
    expect(four.textContent).toContain("The last 4 syncs failed");
    expect(tone(four)).toBe("error");
  });

  it("offers a quiet Try again, not a second primary Sync now (#1190)", async () => {
    for (const [locale, label] of [
      ["en", "Try again"],
      ["de", "Erneut versuchen"],
    ] as const)
      for (const failures of [1, 4]) {
        const element = await ProblemBanner({
          data: outage(locale, failures),
          tab: "overview",
        });
        const box = document.createElement("div");
        box.innerHTML = renderI18n(
          <NotifyProvider>
            <CommandRegistryProvider>
              <SyncNowProvider
                workspaceId="w"
                connectionId="c"
                connectionName="Railway apps"
                disabledReason={null}
              >
                {element}
              </SyncNowProvider>
            </CommandRegistryProvider>
          </NotifyProvider>,
          locale,
        );
        const buttons = [...box.querySelectorAll("button")];
        expect(buttons.map((button) => button.textContent)).toEqual([label]);
        expect(buttons[0]!.getAttribute("data-variant")).toBe("secondary");
      }
  });

  it("an overdue next try is due now, not in the past", async () => {
    const box = await render(outage("en", 4, "2020-01-01T00:00:00Z"));
    expect(box.textContent).toContain(
      "netrics keeps trying. The next try is due now.",
    );
    expect(box.textContent).not.toContain("Next try:");
  });

  it("marks the provider's English words in German", async () => {
    const element = await ProblemBanner({ data: outage("de"), tab: "sync" });
    const html = renderI18n(element!, "de");
    expect(html).toContain(
      '<span lang="en">App Store Connect answered 503.</span>',
    );
  });
});

describe("ProblemBanner", () => {
  it("is nothing for a healthy source", async () => {
    expect(banners(await render(data())).length).toBe(0);
  });

  it("refused credentials: one banner, the provider's words, and the fix in Settings", async () => {
    const box = await render(
      data({
        state: { authState: "auth_failed" },
        page: { authMessage: "The provider rejected the token (401)." },
      }),
    );
    expect(banners(box)).toHaveLength(1);
    expect(box.textContent).toContain(
      "Syncing is paused: this connection needs new credentials.",
    );
    expect(box.textContent).toContain("The provider rejected the token (401).");
    expect(links(box)).toEqual([
      ["Enter a new token", `${BASE}?tab=settings#sign-in`],
    ]);
  });

  it("refused credentials, for a role that cannot fix them: who can, no button", async () => {
    const box = await render(
      data({ state: { authState: "auth_failed" }, page: { canUpdate: false } }),
    );
    expect(links(box)).toEqual([]);
    expect(box.textContent).toContain(
      "Ask a workspace owner or admin to update the credentials.",
    );
  });

  it("an uploaded key: the key panel", async () => {
    const box = await render(
      data({
        state: { authState: "auth_failed" },
        page: {
          keyStrategy: {} as ConnectionPageData["keyStrategy"],
          keyName: "App Store Connect",
        },
      }),
    );
    expect(links(box)).toEqual([
      [
        "Upload a new App Store Connect key",
        `${BASE}?tab=settings#replace-key`,
      ],
    ]);
  });

  it("an unfinished setup wins over everything else, and leads to its form", async () => {
    const box = await render(
      data({
        connection: { setupPending: true },
        state: { authState: "auth_failed" },
        page: { historyNote: "loading" },
      }),
    );
    expect(banners(box)).toHaveLength(1);
    expect(links(box)).toEqual([
      ["Finish setup", `${BASE}?tab=settings#finish-setup`],
    ]);
  });

  it("a newer custom API version, with Review update", async () => {
    const box = await render(
      data({
        connection: {
          customApi: { version: 1, currentVersion: 2, updateAvailable: true },
        },
        page: { pinnedVersion: { document: { name: "Shop API" } } as never },
      }),
    );
    expect(box.textContent).toContain(
      "A newer version of Shop API is available (version 2).",
    );
    expect(links(box)).toEqual([
      ["Review update", `${BASE}/custom-api-update`],
    ]);
  });

  it("a failed history load points to Reload history on the Sync tab", async () => {
    const box = await render(data({ page: { historyNote: "failed" } }));
    expect(banners(box)[0]?.getAttribute("data-tone")).toBe("info");
    expect(links(box)).toEqual([
      ["Reload history", `${BASE}?tab=sync#history-reload`],
    ]);
    // Still loading: nothing to do but wait.
    const loading = await render(data({ page: { historyNote: "loading" } }));
    expect(links(loading)).toEqual([]);
    // The Sync tab says it above the history itself: no second note.
    expect(
      banners(await render(data({ page: { historyNote: "failed" } }), "sync")),
    ).toHaveLength(0);
    // Any other problem shows there too.
    expect(
      banners(
        await render(data({ state: { authState: "auth_failed" } }), "sync"),
      ),
    ).toHaveLength(1);
  });

  it("a grant to reconnect: the provider's words and the reconnect button", async () => {
    const box = await render(
      data({
        connection: {
          connectorId: "google-search-console",
          oauth: { provider: "google", accountEmail: null },
        },
        state: { authState: "needs_reauthorization" },
      }),
    );
    expect(banners(box)).toHaveLength(1);
    expect(
      [...box.querySelectorAll("button")].map((b) => b.textContent),
    ).toContain("Reconnect Google");
  });

  it("a custom API waiting for its login says to sign in, not that it is signed in", async () => {
    const box = await render(
      data({
        connection: {
          setupPending: true,
          customApi: { version: 1, loginMissing: true },
        },
      }),
    );
    expect(box.textContent).toContain(
      "Sign in to finish the setup: nothing syncs until then.",
    );
    expect(box.textContent).not.toContain("signed in");
    expect(links(box)).toEqual([
      ["Finish setup", `${BASE}?tab=settings#custom-api-login`],
    ]);
  });

  it("a setup whose OAuth grant needs reconnecting does not say it is signed in", async () => {
    const box = await render(
      data({
        connection: {
          setupPending: true,
          oauth: { provider: "google", accountEmail: null },
        },
        state: { authState: "needs_reauthorization" },
      }),
    );
    expect(box.textContent).not.toContain("signed in");
    expect(box.textContent).toContain("Reconnect it");
  });

  it("a custom API to sign in again links to its login panel", async () => {
    const box = await render(
      data({
        connection: {
          customApi: { version: 1 },
          oauth: { provider: "custom", accountEmail: null },
        },
        state: { authState: "needs_reauthorization" },
      }),
    );
    expect(links(box)).toEqual([
      ["Sign in again", `${BASE}?tab=settings#custom-api-login`],
    ]);
  });

  it("a connection without an OAuth grant gets no link to a panel it does not have", async () => {
    const box = await render(
      data({ state: { authState: "needs_reauthorization" } }),
    );
    expect(banners(box)).toHaveLength(1);
    expect(links(box)).toEqual([]);
    expect(box.querySelector('a[href*="custom-api-login"]')).toBeNull();
  });

  it("a failed reconnect attempt: its reason inside the one reconnect banner", async () => {
    const box = await render(
      data({
        connection: {
          connectorId: "google-search-console",
          oauth: { provider: "google", accountEmail: null },
        },
        state: { authState: "needs_reauthorization" },
      }),
      "overview",
      {
        param: "oauth",
        title: "Not connected to Google",
        detail: "You cancelled at Google, so nothing was changed.",
        dismissLabel: "Dismiss",
      },
    );
    expect(banners(box)).toHaveLength(1);
    const banner = banners(box)[0]!;
    expect(banner.textContent).toContain("Not connected to Google");
    expect(banner.textContent).toContain(
      "You cancelled at Google, so nothing was changed.",
    );
    expect(banner.querySelector('button[aria-label="Dismiss"]')).not.toBeNull();
  });
});
