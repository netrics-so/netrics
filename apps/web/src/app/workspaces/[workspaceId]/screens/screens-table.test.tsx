// @vitest-environment jsdom
import { act, useState, useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Device } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { pairHref } from "@/lib/build-links";
import { mountI18n } from "@/lib/i18n/test-render";
import { subscribePageState } from "@/lib/leave-guard";
import type { ScreenState } from "@/lib/screens";
import { screensDe } from "@/messages/screens/de";
import { screensEn } from "@/messages/screens/en";
import { commonEn } from "@/messages/common/en";
import { workspaceEn } from "@/messages/workspace/en";

import type { ScreenRow } from "./screen-rows";
import { ScreensTable } from "./screens-table";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  // As Next has them: they follow the history's writes and traversals.
  usePathname: () =>
    useSyncExternalStore(
      subscribePageState,
      () => window.location.pathname,
      () => "/",
    ),
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        subscribePageState,
        () => window.location.search,
        () => "",
      ),
    ),
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
}));

const revokeDevice = vi.fn();
const updateDevice = vi.fn();
const approveDevice = vi.fn();
const lookupPairing = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  revokeDevice: (...args: unknown[]) => revokeDevice(...args) as unknown,
  updateDevice: (...args: unknown[]) => updateDevice(...args) as unknown,
  approveDevice: (...args: unknown[]) => approveDevice(...args) as unknown,
  lookupPairing: (...args: unknown[]) => lookupPairing(...args) as unknown,
}));

const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

const t = screensEn.screens;
const de = screensDe.screens;
const pairing = workspaceEn.devices.pairing;
const REASON = "Only owners and admins pair and change screens.";
const NOW = Date.now();
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

function device(id: string, name: string): Device {
  return {
    id,
    name,
    dashboardId: null,
    rotation: 0,
    displayMode: "screen",
    screen: null,
    platform: "tvos",
    createdAt: ago(10_000),
    lastSeenAt: ago(1),
    revokedAt: null,
    heartbeat: null,
    scope: null,
  };
}

function row(
  id: string,
  name: string,
  state: ScreenState,
  extra: Partial<ScreenRow> = {},
): ScreenRow {
  const lastSeenAt = state === "online" ? ago(1) : ago(600);
  const revokedAt = state === "revoked" ? ago(2_000) : null;
  return {
    id,
    name,
    platform: state === "away" ? "iPad" : "Apple TV",
    state,
    lastSeenAt,
    revokedAt,
    dashboard: { id: "dash-lobby", name: "Lobby" },
    app: "tvOS 1.4.0",
    display: "1920 × 1080 · 16:9",
    device: { ...device(id, name), lastSeenAt, revokedAt },
    drawing: null,
    filters: [],
    ...extra,
  };
}

const ROWS: ScreenRow[] = [
  row("d1", "Lobby TV", "online"),
  row("d2", "Lobby entrance", "offline"),
  row("d3", "Sales iPad", "away", {
    dashboard: { id: "dash-sales", name: "Sales" },
  }),
  row("d4", "Kitchen", "online", { dashboard: null }),
  row("d5", "Old TV", "revoked"),
];

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  revokeDevice.mockReset();
  updateDevice.mockReset();
  approveDevice.mockReset();
  lookupPairing.mockReset();
  lookupPairing.mockResolvedValue({ pairing: { platform: "web" } });
  notify.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  window.history.replaceState(null, "", "/");
});

/** The server page's part: the rows it renders, which a refresh renews. */
let serve: (rows: ScreenRow[]) => void = () => {};
function Page({
  initial,
  manageReason,
}: {
  initial: ScreenRow[];
  manageReason: string | null;
}) {
  const [rows, setRows] = useState(initial);
  serve = setRows;
  return (
    <ScreensTable
      workspaceId="w1"
      workspaceName="Acme"
      rows={rows}
      manageReason={manageReason}
      dashboards={[
        { id: "dash-lobby", name: "Lobby", projectId: null },
        { id: "dash-sales", name: "Sales", projectId: null },
      ]}
      projects={[]}
      activeProjectId={null}
    />
  );
}

async function mount(
  options: {
    rows?: ScreenRow[];
    manageReason?: string | null;
    query?: string;
    locale?: "en" | "de";
  } = {},
) {
  window.history.replaceState(
    null,
    "",
    `/workspaces/w1/screens${options.query ?? ""}`,
  );
  ({ unmount } = await mountI18n(
    <Page
      initial={options.rows ?? ROWS}
      manageReason={options.manageReason ?? null}
    />,
    options.locale ?? "en",
  ));
}

const settle = (ms = 30) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

const header = () =>
  document.querySelector<HTMLElement>('[data-slot="page-header"]')!;
const table = () =>
  document.querySelector<HTMLTableElement>(
    `table[aria-label="${t.tableLabel}"]`,
  ) ??
  [...document.querySelectorAll("table")].find(
    (element) => element.querySelector("caption")?.textContent === t.tableLabel,
  )!;
const bodyRows = () => [
  ...(table()?.querySelectorAll<HTMLTableRowElement>("tbody tr") ?? []),
];
const linkOf = (tr: HTMLElement) =>
  tr.querySelector<HTMLAnchorElement>('a:not([aria-hidden="true"])')!;
/** A row's name: the first line of its link (the platform is the second). */
const nameOf = (tr: HTMLElement) =>
  linkOf(tr)?.querySelector('[data-slot="truncate"]')?.textContent ?? "";
const names = () => bodyRows().map(nameOf).filter(Boolean);
const tile = (label: string, group: string = t.tilesLabel) =>
  [
    ...document.querySelectorAll<HTMLButtonElement>(
      `[role="group"][aria-label="${group}"] button`,
    ),
  ].find((button) => button.textContent?.startsWith(label));
/** A tile's figure: the digits right after its label. */
const figure = (label: string, group: string = t.tilesLabel) =>
  /^\d+/.exec(tile(label, group)?.textContent?.slice(label.length) ?? "")?.[0];
const buttonNamed = (root: ParentNode, name: string) =>
  [...root.querySelectorAll<HTMLElement>("button, a")].find(
    (element) =>
      element.textContent === name ||
      element.getAttribute("aria-label") === name,
  );
const description = (element: HTMLElement) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

/** Opens a row's menu (it mounts on first use) and answers its items. */
async function openMenu(name: string): Promise<HTMLElement[]> {
  const tr = bodyRows().find((r) => nameOf(r) === name)!;
  await act(async () => {
    tr.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    tr.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
  });
  const trigger = tr.querySelector<HTMLElement>(
    `button[aria-label="Actions for ${name}"]`,
  )!;
  await act(async () => trigger.click());
  await settle();
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}

describe("ScreensTable", () => {
  it("shows the header, the tiles and a row per screen from the fixtures", async () => {
    await mount();
    expect(header().querySelector("h1")?.textContent).toBe(t.title);
    expect(header().textContent).toContain("2 of 4 online");
    expect(figure(t.tiles.all)).toBe("4");
    expect(tile(t.tiles.all)?.getAttribute("aria-pressed")).toBe("true");
    expect(figure(t.tiles.online)).toBe("2");
    expect(figure(t.tiles.offline)).toBe("2");
    expect(figure(t.tiles.revoked)).toBe("1");

    // By name; the revoked one only under its tile.
    expect(names()).toEqual([
      "Kitchen",
      "Lobby entrance",
      "Lobby TV",
      "Sales iPad",
    ]);
    const lobby = bodyRows().find((r) => nameOf(r) === "Lobby TV")!;
    expect(linkOf(lobby).getAttribute("href")).toBe(
      "/workspaces/w1/screens?screen=d1",
    );
    expect(lobby.textContent).toContain("Apple TV");
    expect(lobby.textContent).toContain(t.status.online);
    expect(lobby.textContent).toContain("Lobby");
    expect(lobby.textContent).toContain("tvOS 1.4.0");
    expect(lobby.textContent).toContain("1920 × 1080 · 16:9");
    const ipad = bodyRows().find((r) => nameOf(r) === "Sales iPad")!;
    expect(ipad.textContent).toContain("Last opened");
    // Its time once: in the chip, not again under Last seen or on the
    // stacked row's second line (a TV has both).
    expect(ipad.querySelectorAll("time")).toHaveLength(1);
    expect(lobby.querySelectorAll("time")).toHaveLength(2);
    const kitchen = bodyRows().find((r) => nameOf(r) === "Kitchen")!;
    expect(kitchen.textContent).toContain(t.noDashboard);
  });

  it("a screen online when the page was read shows offline once its last sign of life is 15 minutes old, without a reload", async () => {
    vi.useFakeTimers({
      now: NOW,
      toFake: ["Date", "setInterval", "clearInterval"],
    });
    try {
      await mount();
      const lobby = () => bodyRows().find((r) => nameOf(r) === "Lobby TV")!;
      expect(lobby().textContent).toContain(t.status.online);
      expect(figure(t.tiles.online)).toBe("2");
      // Seen a minute before the page was read: online for 14 minutes more.
      await act(async () => {
        vi.advanceTimersByTime(13 * 60_000);
      });
      expect(lobby().textContent).toContain(t.status.online);
      await act(async () => {
        vi.advanceTimersByTime(2 * 60_000);
      });
      expect(lobby().textContent).toContain(t.status.offline);
      expect(lobby().textContent).not.toContain(t.status.online);
      expect(figure(t.tiles.online)).toBe("0");
      expect(figure(t.tiles.offline)).toBe("4");
      expect(header().textContent).toContain("0 of 4 online");
    } finally {
      vi.useRealTimers();
    }
  });

  it("Pair screen opens the pairing flyout in place (?pair=1), its filters kept", async () => {
    await mount({ query: "?show=offline" });
    const pair = buttonNamed(header(), t.pairScreen)!;
    expect(pair.tagName).toBe("A");
    expect(pair.getAttribute("href")).toBe(
      "/workspaces/w1/screens?show=offline&pair=1",
    );
    const entries = window.history.length;
    await act(async () => pair.click());
    // Pushed (Back closes it), no navigation.
    expect(window.history.length).toBe(entries + 1);
    expect(push).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?show=offline&pair=1");
    // The router renders the page again for the new URL.
    await act(async () => serve([...ROWS]));
    await settle();
    const flyout = document.querySelector<HTMLElement>('[data-slot="flyout"]');
    expect(flyout?.textContent).toContain(pairing.flyoutTitle);
    // On the Code field.
    expect(document.activeElement?.getAttribute("data-variant")).toBe("code");
    await unmount?.();
    unmount = null;
    await mount();
    expect(buttonNamed(header(), t.pairScreen)!.getAttribute("href")).toBe(
      pairHref("w1"),
    );
  });

  it("a row's link and Edit open its flyout with the list's tile, search and sort kept", async () => {
    await mount({ query: "?show=offline&q=lobby&sort=-name" });
    const lobby = bodyRows().find((r) => nameOf(r) === "Lobby entrance")!;
    const expected =
      "/workspaces/w1/screens?show=offline&q=lobby&sort=-name&screen=d2";
    expect(linkOf(lobby).getAttribute("href")).toBe(expected);
    const items = await openMenu("Lobby entrance");
    expect(items[0]!.getAttribute("href")).toBe(expected);
  });

  it("?pair=1&dashboard=&code= opens the flyout filled; closing drops all three", async () => {
    await mount({ query: "?pair=1&dashboard=dash-sales&code=acde%20fghj" });
    await settle();
    const flyout = document.querySelector<HTMLElement>('[data-slot="flyout"]')!;
    expect(flyout.textContent).toContain(pairing.flyoutTitle);
    const code = flyout.querySelector<HTMLInputElement>(
      'input[data-variant="code"]',
    )!;
    expect(code.value).toBe("ACDE-FGHJ");
    expect(flyout.textContent).toContain("Sales");
    // The code is read, then taken out of the address bar (Back and a
    // reload never offer it again); the flyout keeps it (M1).
    expect(window.location.search).toBe("?pair=1&dashboard=dash-sales");
    // Where the screen goes, and the caution, above the buttons (I1).
    expect(flyout.textContent).toContain(
      pairing.target.replace("{workspace}", "Acme"),
    );
    expect(flyout.textContent).toContain(pairing.caution);
    // Loaded with it (no entry of the page's own below): closing writes
    // it away in place.
    await act(async () => buttonNamed(flyout, commonEn.common.cancel)!.click());
    await settle(400);
    expect(window.location.search).toBe("");
  });

  it("a role without devices:manage who opens ?pair=1 gets no flyout and a notice (Review Focus 3)", async () => {
    await mount({ query: "?pair=1&code=ACDE-FGHJ", manageReason: REASON });
    await settle();
    expect(document.querySelector('[data-slot="flyout"]')).toBeNull();
    expect(window.location.search).toBe("");
    expect(notify).toHaveBeenCalledWith({
      kind: "error",
      title: t.cannotManage,
    });
  });

  it("a screen paired in the flyout: the new row shows after the refresh and its link takes the focus", async () => {
    approveDevice.mockResolvedValue({ device: { id: "d6", name: "Atrium" } });
    await mount({ query: "?pair=1&code=ACDE-FGHJ" });
    await settle();
    const flyout = document.querySelector<HTMLElement>('[data-slot="flyout"]')!;
    const name = [...flyout.querySelectorAll("label")].find(
      (label) => label.textContent?.trim() === pairing.name,
    )!;
    const input = document.getElementById(name.getAttribute("for")!)!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, "Atrium");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => flyout.querySelector("form")!.requestSubmit());
    await settle(400);
    expect(refresh).toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: "Atrium is paired. It shows Lobby within a minute.",
    });
    expect(window.location.search).toBe("");
    await act(async () => serve([...ROWS, row("d6", "Atrium", "online")]));
    await settle();
    expect(names()).toContain("Atrium");
    expect(document.activeElement?.getAttribute("data-screen-id")).toBe("d6");
  });

  it("shows only the revoked screens under Revoked, and no Revoked tile without one", async () => {
    await mount({ query: "?show=revoked" });
    expect(tile(t.tiles.revoked)?.getAttribute("aria-pressed")).toBe("true");
    expect(names()).toEqual(["Old TV"]);
    await unmount?.();
    unmount = null;
    await mount({ rows: ROWS.filter((r) => r.state !== "revoked") });
    expect(tile(t.tiles.revoked)).toBeUndefined();
  });

  it("a tile filters and writes ?show= in place", async () => {
    await mount();
    const entries = window.history.length;
    await act(async () => tile(t.tiles.offline)!.click());
    // Replaced, not pushed: Back leaves the list in one press.
    expect(window.history.length).toBe(entries);
    expect(window.location.search).toBe("?show=offline");
    expect(tile(t.tiles.offline)?.getAttribute("aria-pressed")).toBe("true");
    expect(names()).toEqual(["Lobby entrance", "Sales iPad"]);
  });

  it("without screens shows the empty state with Pair screen, and no tiles", async () => {
    await mount({ rows: [] });
    const empty = document.querySelector<HTMLElement>(
      '[data-slot="empty-state"]',
    )!;
    expect(empty.textContent).toContain(t.emptyTitle);
    expect(empty.textContent).toContain(t.emptyDescription);
    expect(buttonNamed(empty, t.pairScreen)?.getAttribute("href")).toBe(
      pairHref("w1"),
    );
    expect(tile(t.tiles.all)).toBeUndefined();
    expect(header().textContent).toContain(t.descriptionNone);
  });

  it("a search that matches nothing offers Clear filters", async () => {
    await mount({ query: "?show=online&q=zzz" });
    expect(names()).toEqual([]);
    const empty = document.querySelector<HTMLElement>(
      '[data-slot="empty-state"]',
    )!;
    expect(empty.textContent).toContain(t.filteredTitle);
    await act(async () => buttonNamed(empty, t.clearFilters)!.click());
    expect(window.location.search).toBe("");
    expect(names()).toHaveLength(4);
  });

  it("a role without devices:manage sees Pair screen disabled with the reason, and no Revoke", async () => {
    await mount({ manageReason: REASON });
    const pair = buttonNamed(header(), t.pairScreen)!;
    expect(pair.tagName).toBe("BUTTON");
    expect(pair.getAttribute("aria-disabled")).toBe("true");
    expect(description(pair)).toContain(REASON);
    const items = await openMenu("Lobby TV");
    expect(items.map((item) => item.textContent)).toEqual([
      t.menu.view,
      t.menu.openDashboard,
    ]);
    expect(revokeDevice).not.toHaveBeenCalled();

    // Without screens, the empty state for them has no action.
    await unmount?.();
    unmount = null;
    await mount({ rows: [], manageReason: REASON });
    const empty = document.querySelector<HTMLElement>(
      '[data-slot="empty-state"]',
    )!;
    expect(empty.textContent).toContain(t.emptyViewer);
    expect(empty.querySelector("a, button")).toBeNull();
  });

  it("a row's menu: Edit opens its flyout, Open dashboard its dashboard", async () => {
    await mount();
    const items = await openMenu("Lobby TV");
    expect(items.map((item) => item.textContent)).toEqual([
      t.menu.edit,
      t.menu.openDashboard,
      t.menu.revoke,
    ]);
    expect(items[0]!.getAttribute("href")).toBe(
      "/workspaces/w1/screens?screen=d1",
    );
    expect(items[1]!.getAttribute("href")).toBe(
      "/workspaces/w1/dashboards/dash-lobby",
    );
  });

  it("a row without a dashboard has nothing to open", async () => {
    await mount();
    const items = await openMenu("Kitchen");
    expect(items.map((item) => item.textContent)).toEqual([
      t.menu.edit,
      t.menu.revoke,
    ]);
  });

  it("Revoke asks first, sends once, shows the screen revoked at once and moves the focus on", async () => {
    let answer: (value: unknown) => void = () => {};
    revokeDevice.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await mount();
    const items = await openMenu("Lobby entrance");
    await act(async () => items.at(-1)!.click());
    await settle();
    const modal = document.querySelector<HTMLElement>('[data-slot="modal"]')!;
    expect(modal.textContent).toContain("Revoke “Lobby entrance”?");
    expect(modal.textContent).toContain(t.revokeText);
    await act(async () => buttonNamed(modal, t.revokeConfirm)!.click());
    await settle();
    // While the first is on its way, a second Revoke starts nothing.
    const again = await openMenu("Lobby TV");
    await act(async () => again.at(-1)!.click());
    await settle();
    expect(document.querySelector('[data-slot="modal"]')).toBeNull();
    await act(async () =>
      answer({ device: { ...ROWS[1]!.device, revokedAt: ago(0) } }),
    );
    await settle();
    expect(revokeDevice).toHaveBeenCalledTimes(1);
    expect(revokeDevice).toHaveBeenCalledWith("w1", "d2");
    // Gone from All before the data reloads; counted under Revoked.
    expect(names()).not.toContain("Lobby entrance");
    expect(figure(t.tiles.revoked)).toBe("2");
    expect(figure(t.tiles.all)).toBe("3");
    expect(header().textContent).toContain("2 of 3 online");
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "success" }),
    );
    expect(refresh).toHaveBeenCalled();
    // The focus: the next row's link.
    expect(document.activeElement).toBe(
      linkOf(bodyRows().find((r) => nameOf(r) === "Lobby TV")!),
    );
  });

  it("Cancel in the question keeps the screen", async () => {
    await mount();
    const items = await openMenu("Lobby TV");
    await act(async () => items.at(-1)!.click());
    await settle();
    const modal = document.querySelector<HTMLElement>('[data-slot="modal"]')!;
    await act(async () => buttonNamed(modal, "Cancel")!.click());
    await settle();
    expect(revokeDevice).not.toHaveBeenCalled();
    expect(names()).toContain("Lobby TV");
  });

  it("a failed Revoke says why and keeps the screen", async () => {
    revokeDevice.mockRejectedValue(new Error("boom"));
    await mount();
    const items = await openMenu("Lobby TV");
    await act(async () => items.at(-1)!.click());
    await settle();
    const modal = document.querySelector<HTMLElement>('[data-slot="modal"]')!;
    await act(async () => buttonNamed(modal, t.revokeConfirm)!.click());
    await settle();
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "error" }),
    );
    expect(names()).toContain("Lobby TV");
  });

  it("opens the screen's flyout at ?screen=: its health for every role, its settings for owners and admins", async () => {
    for (const manageReason of [null, REASON]) {
      await mount({ query: "?screen=d1", manageReason });
      const flyout = document.querySelector<HTMLElement>(
        '[role="dialog"][aria-labelledby]',
      )!;
      expect(flyout.querySelector("h2")?.textContent).toBe("Lobby TV");
      expect(flyout.querySelector("dl")?.textContent).toContain(
        t.flyout.lastSeen,
      );
      expect(Boolean(buttonNamed(flyout, t.flyout.revoke))).toBe(
        manageReason === null,
      );
      expect(flyout.textContent?.includes(t.flyout.readOnly)).toBe(
        manageReason !== null,
      );
      await unmount?.();
      unmount = null;
    }
  });

  it("a revoked screen's flyout shows its health and that it is revoked", async () => {
    await mount({ query: "?show=revoked&screen=d5" });
    const flyout = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(flyout.querySelector("dl")).not.toBeNull();
    expect(flyout.textContent).toContain(t.flyout.revokedTitle);
    expect(buttonNamed(flyout, t.flyout.revoke)).toBeUndefined();
    expect(buttonNamed(flyout, "Save")).toBeUndefined();
  });

  it("Revoke screen in the flyout asks, shows the screen revoked at once (#835) and closes with a notice", async () => {
    revokeDevice.mockResolvedValue({
      device: { ...ROWS[0]!.device, revokedAt: ago(0) },
    });
    await mount({ query: "?screen=d1" });
    const flyout = () =>
      document.querySelector<HTMLElement>(
        '[role="dialog"]:not([role="alertdialog"])',
      );
    await act(async () => buttonNamed(flyout()!, t.flyout.revoke)!.click());
    await settle();
    const question = [
      ...document.querySelectorAll<HTMLElement>('[role="alertdialog"]'),
    ].find((modal) =>
      modal.textContent?.includes(t.revokeTitle.replace("{name}", "Lobby TV")),
    )!;
    await act(async () => buttonNamed(question, t.revokeConfirm)!.click());
    await settle(400);
    expect(revokeDevice).toHaveBeenCalledTimes(1);
    expect(revokeDevice).toHaveBeenCalledWith("w1", "d1");
    expect(figure(t.tiles.revoked)).toBe("2");
    expect(names()).not.toContain("Lobby TV");
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: t.revoked.replace("{name}", "Lobby TV"),
    });
    expect(window.location.search).toBe("");
  });

  it("a save that finds the screen revoked elsewhere: once the list has read it again and the flyout closes, the focus moves on as after a revoke here (#1271)", async () => {
    updateDevice.mockRejectedValue(new ApiError(409, "device_revoked"));
    await mount({ query: "?screen=d1" });
    const flyout = () =>
      document.querySelector<HTMLElement>('[data-slot="flyout"]');
    const label = [...flyout()!.querySelectorAll("label")].find(
      (element) => element.textContent === t.flyout.name,
    )!;
    const input = document.getElementById(
      label.getAttribute("for")!,
    ) as HTMLInputElement;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      set.call(input, "Lobby TV left");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
      buttonNamed(flyout()!, commonEn.common.save)!.click(),
    );
    await settle();
    expect(updateDevice).toHaveBeenCalledTimes(1);
    // The list is read again once the flyout has closed (#1378), not
    // while `?screen=` stays open.
    expect(refresh).not.toHaveBeenCalled();
    // The flyout's line says Revoked at once.
    expect(flyout()!.textContent).toContain(t.status.revoked);
    // Not revoked here: no notice, nothing sent to revoke.
    expect(notify).not.toHaveBeenCalled();
    expect(revokeDevice).not.toHaveBeenCalled();
    await act(async () =>
      buttonNamed(flyout()!, commonEn.common.close)!.click(),
    );
    await settle(400);
    expect(window.location.search).toBe("");
    expect(refresh).toHaveBeenCalledTimes(1);
    // The page reads the screens again: Lobby TV is revoked and leaves All.
    const reread = ROWS.map((r) =>
      r.id === "d1" ? row("d1", "Lobby TV", "revoked") : r,
    );
    await act(async () => serve(reread));
    await settle();
    expect(names()).not.toContain("Lobby TV");
    // Not lost on the page's body: the next row's link.
    expect(document.activeElement).toBe(
      linkOf(bodyRows().find((r) => nameOf(r) === "Sales iPad")!),
    );
  });

  it("closing the flyout with a changed name asks first; Keep editing keeps it, Discard closes", async () => {
    await mount({ query: "?screen=d1" });
    const flyout = () =>
      document.querySelector<HTMLElement>('[data-slot="flyout"]');
    const label = [...flyout()!.querySelectorAll("label")].find(
      (element) => element.textContent === t.flyout.name,
    )!;
    const input = document.getElementById(
      label.getAttribute("for")!,
    ) as HTMLInputElement;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      set.call(input, "Lobby TV left");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const cancel = () => buttonNamed(flyout()!, "Cancel")!;
    await act(async () => cancel().click());
    await settle();
    const question = () =>
      [...document.querySelectorAll<HTMLElement>('[data-slot="modal"]')].find(
        (modal) => modal.textContent?.includes(t.flyout.discardTitle),
      );
    expect(question()).toBeDefined();
    await act(async () =>
      buttonNamed(question()!, commonEn.common.keepEditing)!.click(),
    );
    await settle();
    expect(flyout()).not.toBeNull();
    expect(input.value).toBe("Lobby TV left");
    expect(window.location.search).toBe("?screen=d1");

    await act(async () => cancel().click());
    await settle();
    await act(async () =>
      buttonNamed(question()!, commonEn.common.discard)!.click(),
    );
    await settle();
    expect(window.location.search).toBe("");
  });

  it("an unknown ?screen= shows the list with an error notice and drops the parameter (Review Focus 4)", async () => {
    await mount({ query: "?show=offline&screen=gone" });
    await settle();
    expect(document.querySelector('[data-slot="flyout"]')).toBeNull();
    expect(window.location.search).toBe("?show=offline");
    expect(notify).toHaveBeenCalledWith({
      kind: "error",
      title: t.notFound,
    });
    expect(names()).toEqual(["Lobby entrance", "Sales iPad"]);
  });

  it("speaks German", async () => {
    await mount({ locale: "de" });
    expect(header().querySelector("h1")?.textContent).toBe(de.title);
    expect(header().textContent).toContain("2 von 4 online");
    expect(document.body.textContent).toContain(
      de.status.lastOpened.split(" {")[0]!,
    );
    expect(tile(de.tiles.offline, de.tilesLabel)).toBeDefined();
  });

  it("serves the reloaded rows when the page refreshes", async () => {
    await mount();
    await act(async () => serve([...ROWS, row("d6", "Atrium", "online")]));
    expect(names()).toContain("Atrium");
  });
});
