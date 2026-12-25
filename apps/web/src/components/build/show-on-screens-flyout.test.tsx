// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Device } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { pairHref } from "@/lib/build-links";
import { mountI18n } from "@/lib/i18n/test-render";
import { commonEn } from "@/messages/common/en";
import { dashboardsDe } from "@/messages/dashboards/de";
import { dashboardsEn } from "@/messages/dashboards/en";

import { ShowOnScreensFlyout } from "./show-on-screens-flyout";

/*
 * "Show on screens" (spec "Show on screens"; plan Task 15, Review Focus
 * 2): rows say what a tick takes away, Save names the count once a tick
 * changed, a failure part-way says how many changed and keeps the rest
 * ticked, a double click sends once, unsaved ticks are asked about on
 * Cancel and Escape, and each opening starts from the screens as they are.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const fetchDevices = vi.fn();
const fetchDashboards = vi.fn();
const updateDevice = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  fetchDevices: (...args: unknown[]) => fetchDevices(...args) as unknown,
  fetchDashboards: (...args: unknown[]) => fetchDashboards(...args) as unknown,
  updateDevice: (...args: unknown[]) => updateDevice(...args) as unknown,
}));

const notice = { update: vi.fn(), dismiss: vi.fn() };
const notify = vi.fn(() => notice);
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

const t = dashboardsEn.showOnScreens;
const common = commonEn.common;
const NOW = Date.now();
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const LOBBY = "00000000-0000-4000-8000-0000000000d1";
const SALES = "00000000-0000-4000-8000-0000000000d2";
const LOBBY_DASHBOARD = { id: LOBBY, name: "Lobby" };
const SALES_DASHBOARD = { id: SALES, name: "Sales" };

function device(
  id: string,
  name: string,
  dashboardId: string | null,
  extra: Partial<Device> = {},
): Device {
  return {
    id,
    name,
    dashboardId,
    rotation: 0,
    displayMode: "screen",
    screen: null,
    platform: "web",
    scope: null,
    createdAt: "2026-09-01T10:00:00.000Z",
    lastSeenAt: ago(1),
    revokedAt: null,
    heartbeat: null,
    ...extra,
  };
}

const FLEET = (): Device[] => [
  device("s1", "Lobby TV", LOBBY),
  device("s2", "Hall", SALES),
  device("s3", "Kitchen", null, { lastSeenAt: ago(3 * 24 * 60) }),
  device("s4", "Wall", SALES, {
    scope: {
      dashboardId: SALES,
      values: { country: { kind: "values", values: ["DE"] } },
    },
  }),
  device("s5", "Old TV", LOBBY, { revokedAt: ago(60) }),
];

/** The page's part: which dashboard is open, as the URL would say. */
let show: (next: { id: string; name: string } | null) => void = () => {};
const changes: boolean[] = [];
let saved = 0;
function Page({ initial }: { initial: { id: string; name: string } | null }) {
  const [open, setOpen] = useState(initial);
  show = setOpen;
  return (
    <ShowOnScreensFlyout
      workspaceId="w1"
      dashboard={open}
      onOpenChange={(next) => {
        changes.push(next);
        if (!next) setOpen(null);
      }}
      onSaved={() => {
        saved += 1;
      }}
    />
  );
}

/**
 * The server as these tests see it: the screens and the dashboards' list
 * (archived ones left out, as the endpoint does), each read a copy. A
 * PATCH changes a screen as the server does, and refuses to move a scoped
 * screen without `scope` (409 device_scope_dashboard_changed); `refuse`
 * answers an error instead.
 */
let server: Device[] = [];
let listed: { id: string; name: string }[] = [];
let refuse: (id: string, call: number) => ApiError | null = () => null;
function serve() {
  let call = 0;
  fetchDevices.mockImplementation(async () => ({
    devices: server.map((d) => ({ ...d })),
  }));
  fetchDashboards.mockImplementation(async () => ({ dashboards: listed }));
  updateDevice.mockImplementation(
    async (_w: string, id: string, body: Partial<Device>) => {
      call += 1;
      const error = refuse(id, call);
      if (error) throw error;
      const at = server.findIndex((d) => d.id === id);
      const before = server[at]!;
      if (
        before.scope !== null &&
        body.dashboardId !== undefined &&
        !("scope" in body)
      )
        throw new ApiError(409, "device_scope_dashboard_changed");
      server[at] = { ...before, ...body } as Device;
      return answered({ ...server[at]! });
    },
  );
}
const change = (id: string, patch: Partial<Device>) => {
  const at = server.findIndex((d) => d.id === id);
  server[at] = { ...server[at]!, ...patch };
};

let unmount: (() => Promise<void>) | null = null;
async function mount(
  devices: Device[] = FLEET(),
  options: { locale?: "en" | "de"; dashboard?: typeof LOBBY_DASHBOARD } = {},
) {
  server = devices.map((d) => ({ ...d }));
  listed = [LOBBY_DASHBOARD, SALES_DASHBOARD];
  serve();
  ({ unmount } = await mountI18n(
    <Page initial={options.dashboard ?? LOBBY_DASHBOARD} />,
    options.locale ?? "en",
  ));
  await settle();
}
beforeEach(() => {
  fetchDevices.mockReset();
  fetchDashboards.mockReset();
  updateDevice.mockReset();
  notify.mockClear();
  notice.update.mockReset();
  notice.dismiss.mockReset();
  refuse = () => null;
  changes.length = 0;
  saved = 0;
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const settle = (ms = 30) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const flyout = () =>
  document.querySelector<HTMLElement>('[data-slot="flyout"]');
const button = (root: ParentNode | null, text: string) =>
  [...(root ?? document).querySelectorAll<HTMLButtonElement>("button")].find(
    (element) => element.textContent?.trim() === text,
  );
const saveButton = () =>
  flyout()!.querySelector<HTMLButtonElement>(
    '[data-testid="show-on-screens-save"]',
  )!;
const box = (name: string) =>
  [...flyout()!.querySelectorAll<HTMLElement>('[role="checkbox"]')].find(
    (element) =>
      element.closest("label")?.querySelector("span")?.textContent === name ||
      element.closest("label")?.textContent?.startsWith(name),
  )!;
const rows = () =>
  [...flyout()!.querySelectorAll<HTMLElement>('[role="checkbox"]')].map(
    (element) => element.closest("label")!,
  );
const rowText = (name: string) => box(name).closest("label")!.textContent!;
const ticked = (name: string) =>
  box(name).getAttribute("aria-checked") === "true";
async function tick(name: string) {
  await act(async () => box(name).click());
  await settle();
}
const question = () =>
  [...document.querySelectorAll<HTMLElement>('[data-slot="modal"]')].find(
    (modal) => modal.textContent?.includes(t.discardTitle),
  ) ?? null;
const answered = (changed: Device) => ({ device: changed });

describe("ShowOnScreensFlyout", () => {
  it("rows show what each screen shows now", async () => {
    await mount();
    expect(fetchDevices).toHaveBeenCalledWith("w1");
    // Active screens only, by name.
    expect(rows().map((row) => row.textContent)).toHaveLength(4);
    expect(rows()[0]!.textContent).toContain("Hall");
    expect(rows()[3]!.textContent).toContain("Wall");
    expect(rowText("Hall")).toContain("Shows Sales now");
    expect(rowText("Kitchen")).toContain(t.row.showsNone);
    // This dashboard's screen: ticked, nothing taken away.
    expect(ticked("Lobby TV")).toBe(true);
    expect(rowText("Lobby TV")).not.toContain("Shows");
    // The status chips.
    expect(rowText("Lobby TV")).toContain("Online");
    expect(rowText("Kitchen")).toContain("Offline");
    // A scoped screen's limit is said once its tick changes.
    expect(rowText("Wall")).not.toContain("limit");
    await tick("Wall");
    expect(rowText("Wall")).toContain(
      "Shows Sales now. Its limit to DE is removed",
    );
    // Unticking this dashboard's screen says it will show nothing.
    await tick("Lobby TV");
    expect(rowText("Lobby TV")).toContain("Shows no dashboard once saved");
    expect(flyout()!.textContent).toContain(t.intro);
  });

  it("only what the person touched is sent: a screen changed by someone else meanwhile is left alone", async () => {
    await mount();
    // Someone else, after this flyout read the screens: Kitchen comes here
    // and Lobby TV leaves.
    change("s3", { dashboardId: LOBBY });
    change("s1", { dashboardId: null });
    await tick("Hall");
    await act(async () => saveButton().click());
    await settle();
    expect(updateDevice.mock.calls).toEqual([
      ["w1", "s2", { dashboardId: LOBBY }],
    ]);
  });

  it("after a failure the screens nobody here touched take their tick from the screens as they are now", async () => {
    await mount();
    await tick("Hall");
    // Ticked, then unticked: not touched.
    await tick("Kitchen");
    await tick("Kitchen");
    refuse = (id, call) =>
      id === "s2" && call === 1 ? new ApiError(500, "internal_error") : null;
    // Meanwhile someone puts Kitchen (left unticked here) on Lobby and
    // takes Lobby TV (left ticked here) off it.
    change("s3", { dashboardId: LOBBY });
    change("s1", { dashboardId: null });
    await act(async () => saveButton().click());
    await settle();
    expect(ticked("Kitchen")).toBe(true);
    expect(rowText("Kitchen")).not.toContain("Shows");
    expect(ticked("Lobby TV")).toBe(false);
    expect(rowText("Lobby TV")).toContain(t.row.showsNone);
    expect(ticked("Hall")).toBe(true);
    // Only Hall waits; nothing else is sent.
    expect(flyout()!.querySelector('[role="alert"]')!.textContent).toContain(
      "Not saved yet: Hall will show Lobby.",
    );
    await act(async () => saveButton().click());
    await settle();
    expect(updateDevice.mock.calls.map((call) => call[1])).toEqual([
      "s2",
      "s2",
    ]);
    expect(changes).toEqual([false]);
  });

  it("opened again, a screen someone else moved here shows ticked and nothing is sent for it", async () => {
    await mount();
    await act(async () => button(flyout(), common.cancel)!.click());
    await settle();
    change("s3", { dashboardId: LOBBY });
    change("s1", { dashboardId: null });
    await act(async () => show(LOBBY_DASHBOARD));
    await settle();
    expect(ticked("Kitchen")).toBe(true);
    expect(ticked("Lobby TV")).toBe(false);
    expect(saveButton().disabled).toBe(true);
  });

  it("a re-read that fails after a failure is said in the same Banner, the ticks kept, and Save reads first", async () => {
    await mount();
    await tick("Hall");
    refuse = (_id, call) =>
      call === 1 ? new ApiError(500, "internal_error") : null;
    fetchDevices.mockRejectedValueOnce(new ApiError(503, "unavailable"));
    await act(async () => saveButton().click());
    await settle();
    const alerts = flyout()!.querySelectorAll('[role="alert"]');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.textContent).toContain(t.unread);
    expect(ticked("Hall")).toBe(true);
    const reads = fetchDevices.mock.calls.length;
    // Meanwhile Hall was put here by someone else: the read before the
    // retry finds nothing left to send.
    change("s2", { dashboardId: LOBBY });
    await act(async () => saveButton().click());
    await settle();
    expect(fetchDevices.mock.calls.length).toBe(reads + 1);
    expect(updateDevice).toHaveBeenCalledTimes(1);
    expect(saveButton().disabled).toBe(true);
  });

  it("a scope left on a screen without a dashboard is said too", async () => {
    await mount([
      device("s9", "Spare", null, {
        scope: {
          dashboardId: SALES,
          values: { country: { kind: "values", values: ["FR"] } },
        },
      }),
    ]);
    await tick("Spare");
    expect(rowText("Spare")).toContain(
      "Shows no dashboard now. Its limit to FR is removed",
    );
  });

  it("Save is disabled until a tick changes and then names the count", async () => {
    await mount();
    expect(saveButton().textContent).toBe(t.save);
    expect(saveButton().disabled).toBe(true);
    await tick("Hall");
    expect(saveButton().textContent).toBe("Show on 2 screens");
    expect(saveButton().disabled).toBe(false);
    await tick("Kitchen");
    expect(saveButton().textContent).toBe("Show on 3 screens");
    // Ticked and unticked again: clean.
    await tick("Kitchen");
    await tick("Hall");
    expect(saveButton().disabled).toBe(true);
    expect(saveButton().textContent).toBe(t.save);
  });

  it("sends one request per change in order, scope null for a scoped screen, then closes clean", async () => {
    await mount();
    await tick("Hall");
    await tick("Wall");
    await tick("Lobby TV");
    await act(async () => saveButton().click());
    await settle();
    expect(updateDevice.mock.calls).toEqual([
      // In the rows' order, by name.
      ["w1", "s2", { dashboardId: LOBBY }],
      ["w1", "s1", { dashboardId: null }],
      ["w1", "s4", { dashboardId: LOBBY, scope: null }],
    ]);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "progress" }),
    );
    expect(notice.update).toHaveBeenCalledWith({
      kind: "success",
      title: "Lobby is on 2 screens now",
    });
    expect(saved).toBe(1);
    expect(changes).toEqual([false]);
    expect(question()).toBeNull();
  });

  it("the third of five requests failing leaves two applied, three ticked and says so", async () => {
    await mount([
      device("a", "A", null),
      device("b", "B", null),
      device("c", "C", null),
      device("d", "D", null),
      device("e", "E", null),
    ]);
    refuse = (_id, call) =>
      call === 3 ? new ApiError(500, "internal_error") : null;
    for (const name of ["A", "B", "C", "D", "E"]) await tick(name);
    expect(saveButton().textContent).toBe("Show on 5 screens");
    await act(async () => saveButton().click());
    await settle();
    // Stopped at the failure: D and E were not sent.
    expect(updateDevice).toHaveBeenCalledTimes(3);
    const banner = flyout()!.querySelector('[role="alert"]')!;
    expect(banner.textContent).toContain("2 of 5 screens changed");
    // What each screen still waiting will show.
    expect(banner.textContent).toContain(
      "Not saved yet: C will show Lobby, D will show Lobby, and E will show Lobby.",
    );
    // Said once: the Banner, not a second error notice.
    expect(notice.dismiss).toHaveBeenCalled();
    expect(notice.update).not.toHaveBeenCalled();
    // The screens were read again; every box still ticked, A and B now
    // this dashboard's, the other three still to send.
    expect(fetchDevices).toHaveBeenCalledTimes(2);
    for (const name of ["A", "B", "C", "D", "E"])
      expect(ticked(name)).toBe(true);
    expect(saveButton().textContent).toBe("Show on 5 screens");
    expect(saveButton().disabled).toBe(false);
    // Open, and the page reads its chips again for the two that moved.
    expect(changes).toEqual([]);
    expect(saved).toBe(1);
    // Saving again sends only the rest.
    updateDevice.mockClear();
    await act(async () => saveButton().click());
    await settle();
    expect(updateDevice.mock.calls.map((call) => call[1])).toEqual([
      "c",
      "d",
      "e",
    ]);
    expect(changes).toEqual([false]);
  });

  it("a failure on the first request changes nothing and says what an untick still waits for", async () => {
    await mount();
    refuse = () => new ApiError(500, "internal_error");
    await tick("Lobby TV");
    await act(async () => saveButton().click());
    await settle();
    const banner = flyout()!.querySelector('[role="alert"]')!;
    expect(banner.textContent).toContain("0 of 1 screen changed");
    expect(banner.textContent).toContain(
      "Not saved yet: Lobby TV will show no dashboard.",
    );
    expect(ticked("Lobby TV")).toBe(false);
    expect(saved).toBe(0);
  });

  it("a screen that gained a fixed scope meanwhile: read again, its row warns, the retry sends scope null", async () => {
    await mount();
    await tick("Lobby TV");
    // Someone gives it a fixed scope on the Screens page meanwhile.
    change("s1", {
      scope: {
        dashboardId: LOBBY,
        values: { store: { kind: "values", values: ["Store 001"] } },
      },
    });
    await act(async () => saveButton().click());
    await settle();
    expect(updateDevice.mock.calls[0]).toEqual([
      "w1",
      "s1",
      { dashboardId: null },
    ]);
    expect(flyout()!.querySelector('[role="alert"]')!.textContent).toContain(
      "0 of 1 screen changed",
    );
    expect(rowText("Lobby TV")).toContain(
      "Shows no dashboard once saved. Its limit to Store 001 is removed",
    );
    await act(async () => saveButton().click());
    await settle();
    expect(updateDevice.mock.calls[1]).toEqual([
      "w1",
      "s1",
      { dashboardId: null, scope: null },
    ]);
    expect(changes).toEqual([false]);
  });

  it("a screen revoked meanwhile leaves the list and the count, with a line that says so", async () => {
    await mount();
    await tick("Hall");
    await tick("Kitchen");
    // Hall's request fails; Kitchen is revoked meanwhile.
    refuse = (id) => (id === "s2" ? new ApiError(500, "internal_error") : null);
    change("s3", { revokedAt: ago(1) });
    await act(async () => saveButton().click());
    await settle();
    expect(rows()).toHaveLength(3);
    expect(flyout()!.textContent).toContain(
      "Revoked meanwhile, so left out: Kitchen",
    );
    expect(saveButton().textContent).toBe("Show on 2 screens");
    refuse = () => null;
    await act(async () => saveButton().click());
    await settle();
    expect(updateDevice.mock.calls.map((call) => call[1])).toEqual([
      "s2",
      "s2",
    ]);
    expect(changes).toEqual([false]);
  });

  it("a screen the server refuses as revoked (409) is left out, and the screens after it are still sent (#1271)", async () => {
    await mount([...FLEET(), device("s6", "Porch", null)]);
    await tick("Hall");
    await tick("Kitchen");
    await tick("Porch");
    // Kitchen is revoked in another window meanwhile: the server refuses
    // any change to it.
    change("s3", { revokedAt: ago(1) });
    refuse = (id) => (id === "s3" ? new ApiError(409, "device_revoked") : null);
    await act(async () => saveButton().click());
    await settle();
    expect(updateDevice.mock.calls.map((call) => call[1])).toEqual([
      "s2",
      "s3",
      "s6",
    ]);
    expect(notice.update).toHaveBeenCalledWith({
      kind: "success",
      title: "Lobby is on 3 screens now",
    });
    expect(notice.dismiss).not.toHaveBeenCalled();
    expect(
      flyout()!.querySelector('[data-testid="show-on-screens-failure"]'),
    ).toBeNull();
    expect(flyout()!.textContent).toContain(
      "Revoked meanwhile, so left out: Kitchen",
    );
    expect(changes).toEqual([]);
    expect(saveButton().disabled).toBe(true);
  });

  it("a screen an older server answers as revoked (200) is not counted, and the flyout says so", async () => {
    // An older server took a change to a revoked screen; this one
    // refuses it (409 device_revoked, #1271).
    await mount();
    await tick("Hall");
    await tick("Kitchen");
    change("s3", { revokedAt: ago(1) });
    await act(async () => saveButton().click());
    await settle();
    expect(notice.update).toHaveBeenCalledWith({
      kind: "success",
      title: "Lobby is on 2 screens now",
    });
    expect(flyout()!.textContent).toContain(
      "Revoked meanwhile, so left out: Kitchen",
    );
    expect(changes).toEqual([]);
    expect(saveButton().disabled).toBe(true);
  });

  it("a dashboard archived meanwhile ends in a notice with Close, not Save again", async () => {
    await mount();
    await tick("Hall");
    refuse = () => new ApiError(409, "dashboard_archived");
    listed = [SALES_DASHBOARD];
    await act(async () => saveButton().click());
    await settle();
    expect(flyout()!.textContent).toContain(
      "Lobby was archived or deleted meanwhile",
    );
    expect(rows()).toHaveLength(0);
    expect(
      flyout()!.querySelector('[data-testid="show-on-screens-save"]'),
    ).toBeNull();
    await act(async () => button(flyout(), common.close)!.click());
    await settle();
    expect(question()).toBeNull();
    expect(changes).toEqual([false]);
  });

  it("the same failure twice is said plainly, and Save waits for a changed choice", async () => {
    await mount();
    refuse = () => new ApiError(500, "internal_error");
    await tick("Hall");
    await act(async () => saveButton().click());
    await settle();
    expect(saveButton().disabled).toBe(false);
    await act(async () => saveButton().click());
    await settle();
    const banner = flyout()!.querySelector('[role="alert"]')!;
    expect(banner.textContent).toContain(
      "Changing Hall failed again for the same reason",
    );
    expect(banner.textContent).toContain(t.repeatedText);
    expect(saveButton().disabled).toBe(true);
    expect(updateDevice).toHaveBeenCalledTimes(2);
    // Another choice: Save again.
    await tick("Kitchen");
    expect(saveButton().disabled).toBe(false);
  });

  it("sends once on a double click", async () => {
    await mount();
    let answer: (value: unknown) => void = () => {};
    updateDevice.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await tick("Hall");
    await act(async () => {
      saveButton().click();
      saveButton().click();
    });
    await settle();
    expect(updateDevice).toHaveBeenCalledTimes(1);
    await act(async () => answer(answered(device("s2", "Hall", LOBBY))));
    await settle();
    expect(updateDevice).toHaveBeenCalledTimes(1);
    expect(changes).toEqual([false]);
  });

  it("asks before Cancel or Escape drop ticks; untouched closes at once", async () => {
    await mount();
    await act(async () => button(flyout(), common.cancel)!.click());
    await settle();
    expect(question()).toBeNull();
    expect(changes).toEqual([false]);

    await act(async () => show(LOBBY_DASHBOARD));
    await settle();
    await tick("Hall");
    await act(async () => button(flyout(), common.cancel)!.click());
    await settle();
    expect(question()).not.toBeNull();
    await act(async () => button(question(), common.keepEditing)!.click());
    await settle();
    expect(ticked("Hall")).toBe(true);

    await act(async () => {
      box("Hall").dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await settle();
    expect(question()).not.toBeNull();
    await act(async () => button(question(), common.discard)!.click());
    await settle();
    expect(changes).toEqual([false, false]);
  });

  it("starts from the screens as they are when it opens again, and for another dashboard in place", async () => {
    await mount();
    await tick("Hall");
    // Another dashboard opened in place: its own screens, nothing changed.
    await act(async () => show(SALES_DASHBOARD));
    await settle();
    expect(fetchDevices).toHaveBeenCalledTimes(2);
    expect(ticked("Hall")).toBe(true);
    expect(ticked("Wall")).toBe(true);
    expect(ticked("Lobby TV")).toBe(false);
    expect(saveButton().disabled).toBe(true);
    await act(async () => button(flyout(), common.cancel)!.click());
    await settle();
    expect(question()).toBeNull();
    // Opened again: read again.
    await act(async () => show(LOBBY_DASHBOARD));
    await settle();
    expect(fetchDevices).toHaveBeenCalledTimes(3);
    expect(ticked("Hall")).toBe(false);
  });

  it("a failed read says so and tries again", async () => {
    fetchDevices.mockRejectedValueOnce(new ApiError(500, "internal_error"));
    // Sales is not listed (archived, say): its name is not known.
    fetchDashboards.mockResolvedValue({ dashboards: [LOBBY_DASHBOARD] });
    ({ unmount } = await mountI18n(<Page initial={LOBBY_DASHBOARD} />, "en"));
    await settle();
    expect(flyout()!.textContent).toContain(t.loadFailed);
    fetchDevices.mockResolvedValue({ devices: FLEET() });
    await act(async () => button(flyout(), common.retry)!.click());
    await settle();
    expect(rows()).toHaveLength(4);
    // Without the names a screen on another dashboard still says so.
    expect(rowText("Hall")).toContain("Shows another dashboard now");
  });

  it("shows skeleton rows while the screens load", async () => {
    fetchDevices.mockReturnValue(new Promise(() => {}));
    fetchDashboards.mockReturnValue(new Promise(() => {}));
    ({ unmount } = await mountI18n(<Page initial={LOBBY_DASHBOARD} />, "en"));
    await settle();
    const status = flyout()!.querySelector('[role="status"]')!;
    expect(status.getAttribute("aria-label")).toBe(t.loading);
    expect(saveButton().disabled).toBe(true);
  });

  it("no screens shows the empty state linking to pairHref with this dashboard", async () => {
    await mount([device("x", "Gone", LOBBY, { revokedAt: ago(5) })]);
    expect(flyout()!.textContent).toContain(t.empty.title);
    const link = [...flyout()!.querySelectorAll("a")].find(
      (a) => a.textContent === t.empty.pair,
    )!;
    expect(link.getAttribute("href")).toBe(
      pairHref("w1", { dashboardId: LOBBY }),
    );
  });

  it("notice shows under the description", async () => {
    // The Studio's line while its draft is unsaved (stage 5, Task 19).
    const line = "Screens show the saved version.";
    server = FLEET();
    listed = [LOBBY_DASHBOARD, SALES_DASHBOARD];
    serve();
    ({ unmount } = await mountI18n(
      <ShowOnScreensFlyout
        workspaceId="w1"
        dashboard={LOBBY_DASHBOARD}
        notice={line}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    ));
    await settle();
    const description = flyout()!.querySelector(
      '[data-slot="flyout-header"] p',
    )!;
    expect(description.textContent).toContain("Lobby");
    const notice = [...flyout()!.querySelectorAll("p")].find(
      (element) => element.textContent === line,
    )!;
    expect(notice).toBeDefined();
    // After the description, before the first screen's row.
    expect(
      description.compareDocumentPosition(notice) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      notice.compareDocumentPosition(rows()[0]!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Not in the header: the title and description stay as they are.
    expect(description.contains(notice)).toBe(false);
  });

  it("speaks German", async () => {
    await mount(FLEET(), { locale: "de" });
    const de = dashboardsDe.showOnScreens;
    expect(flyout()!.textContent).toContain(de.title);
    expect(rowText("Hall")).toContain("Zeigt jetzt Sales");
    await tick("Hall");
    expect(saveButton().textContent).toBe("Auf 2 Bildschirmen zeigen");
  });
});
