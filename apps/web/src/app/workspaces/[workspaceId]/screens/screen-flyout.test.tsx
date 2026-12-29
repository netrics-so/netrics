// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Device } from "@netrics/contracts";
import type { DashboardDataFilter } from "@netrics/domain";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { projectScope } from "@/lib/project-scope";
import type { ScreenState } from "@/lib/screens";
import { apiErrorsEn } from "@/messages/api-errors/en";
import { commonEn } from "@/messages/common/en";
import { screensDe } from "@/messages/screens/de";
import { screensEn } from "@/messages/screens/en";

import { ScreenFlyout } from "./screen-flyout";
import type { ScreenRow } from "./screen-rows";

/*
 * The screen flyout (spec "Screens", screen flyout; plan Task 11): Health
 * for every role, Settings and the scope behind one Save for owners and
 * admins, Revoke at the footer's start. The pattern of every rebuilt
 * flyout: a server problem at its field, any other failure keeping the
 * input, a double click sending once, the discard question on Cancel or
 * Escape while dirty, and a new form on reopening.
 */

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}));

const updateDevice = vi.fn();
const revokeDevice = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  updateDevice: (...args: unknown[]) => updateDevice(...args) as unknown,
  revokeDevice: (...args: unknown[]) => revokeDevice(...args) as unknown,
}));
vi.mock("@/lib/dashboard-data-api", () => ({
  loadDimensionValues: async () => ({ values: [], total: 0, offset: 0 }),
}));

const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

const t = screensEn.screens.flyout;
const common = commonEn.common;
const NOW = Date.now();
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const LOBBY = "00000000-0000-4000-8000-0000000000d1";
const SALES = "00000000-0000-4000-8000-0000000000d2";

const COUNTRY: DashboardDataFilter = {
  id: "country",
  name: "Country",
  type: "string",
  mode: "values",
  mappings: [{ table: "orders", fieldId: "country" }],
  defaultValue: null,
};

function row(
  state: ScreenState = "online",
  device: Partial<Device> = {},
  extra: Partial<ScreenRow> = {},
): ScreenRow {
  const lastSeenAt = state === "online" ? ago(1) : ago(3 * 24 * 60);
  const revokedAt = state === "revoked" ? ago(2 * 24 * 60) : null;
  return {
    id: "s1",
    name: "Lobby TV",
    platform: "Browser",
    state,
    lastSeenAt,
    revokedAt,
    dashboard: { id: LOBBY, name: "Lobby" },
    app: null,
    display: "1920 × 1080 · 16:9",
    device: {
      id: "s1",
      name: "Lobby TV",
      dashboardId: LOBBY,
      rotation: 0,
      displayMode: "screen",
      screen: null,
      platform: "web",
      scope: null,
      createdAt: "2026-09-01T10:00:00.000Z",
      lastSeenAt,
      revokedAt,
      heartbeat: null,
      ...device,
    },
    drawing: null,
    filters: [COUNTRY],
    ...extra,
  };
}

const SCOPED = (): ScreenRow =>
  row("online", {
    scope: {
      dashboardId: LOBBY,
      values: { country: { kind: "values", values: ["DE"] } },
    },
  });

/** The page's part: which row is open, as the URL would say. */
let show: (next: ScreenRow | null) => void = () => {};
const changes: boolean[] = [];
const revoked: string[] = [];
const elsewhere: string[] = [];
/** The page's Revoke: its question and request (screens-table's). */
let revokeAnswer: () => Promise<boolean> = async () => true;
function Page({
  initial,
  canManage,
}: {
  initial: ScreenRow | null;
  canManage: boolean;
}) {
  const [open, setOpen] = useState(initial);
  show = setOpen;
  return (
    <ScreenFlyout
      workspaceId="w1"
      row={open}
      dashboards={[
        { id: LOBBY, name: "Lobby", projectId: null },
        { id: SALES, name: "Sales", projectId: null },
      ]}
      scope={projectScope(null, [])}
      canManage={canManage}
      onOpenChange={(next) => {
        changes.push(next);
        if (!next) setOpen(null);
      }}
      onRevoke={async (screen, onSending) => {
        const done = await revokeAnswer();
        if (done) {
          onSending();
          revoked.push(screen.id);
        }
        return done;
      }}
      onRevokedElsewhere={(id) => elsewhere.push(id)}
    />
  );
}

let unmount: (() => Promise<void>) | null = null;
async function mount(
  initial: ScreenRow | null = row(),
  options: { canManage?: boolean; locale?: "en" | "de" } = {},
) {
  ({ unmount } = await mountI18n(
    <Page initial={initial} canManage={options.canManage ?? true} />,
    options.locale ?? "en",
  ));
}
beforeEach(() => {
  refresh.mockReset();
  updateDevice.mockReset();
  revokeDevice.mockReset();
  notify.mockReset();
  changes.length = 0;
  revoked.length = 0;
  elsewhere.length = 0;
  revokeAnswer = async () => true;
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
const field = (label: string) => {
  const element = [...flyout()!.querySelectorAll("label")].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  const id = element?.getAttribute("for");
  return id ? document.getElementById(id) : null;
};
const nameInput = () => field(t.name) as HTMLInputElement;
const describedBy = (element: Element) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
const question = () =>
  [...document.querySelectorAll<HTMLElement>('[data-slot="modal"]')].find(
    (modal) => modal.textContent?.includes(t.discardTitle),
  ) ?? null;
const form = () => flyout()!.querySelector("form")!;

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function submit(times = 1) {
  await act(async () => {
    for (let n = 0; n < times; n += 1) form().requestSubmit();
  });
  await settle();
}
async function chooseDashboard(name: string) {
  await act(async () => (field(t.dashboard) as HTMLElement).click());
  await settle();
  const option = [
    ...document.querySelectorAll<HTMLElement>('[role="option"]'),
  ].find((element) => element.textContent?.trim() === name)!;
  await act(async () => option.click());
  await settle();
}
const checkbox = (name: string) =>
  [...flyout()!.querySelectorAll<HTMLElement>('[role="checkbox"]')].find(
    (box) => box.closest("label")?.textContent?.startsWith(name),
  );

describe("ScreenFlyout", () => {
  it("shows the screen's health for every role; settings only for owners and admins", async () => {
    const reported = row("online", {
      platform: "tvos",
      createdAt: "2026-09-01T10:00:00Z",
      heartbeat: {
        at: ago(2),
        appVersion: "tvos 1.4.0",
        uptimeSeconds: 100,
        lastError: "Fetch failed: 503 Service Unavailable",
      },
      scope: {
        dashboardId: LOBBY,
        values: { country: { kind: "values", values: ["DE"] } },
      },
    });
    for (const canManage of [true, false]) {
      await mount({ ...reported, platform: "Apple TV" }, { canManage });
      const facts = flyout()!.querySelector("dl")!.textContent!;
      expect(flyout()!.textContent).toContain("Lobby TV");
      for (const fact of [
        t.lastSeen,
        "Apple TV",
        "tvOS 1.4.0, reported",
        "1920 × 1080 · 16:9",
        "Sep 1, 2026",
        "Fetch failed: 503 Service Unavailable",
      ])
        expect(facts).toContain(fact);
      // What the screen shows: in the settings for those who change it,
      // in the facts for everyone else.
      expect(facts.includes("Country: DE")).toBe(!canManage);
      expect(Boolean(field(t.name))).toBe(canManage);
      expect(Boolean(button(flyout(), common.save))).toBe(canManage);
      expect(Boolean(button(flyout(), t.revoke))).toBe(canManage);
      expect(flyout()!.textContent?.includes(t.readOnly)).toBe(!canManage);
      await unmount?.();
      unmount = null;
    }
  });

  it("says an offline screen is offline first: in the title's line and a notice with what to do", async () => {
    await mount(row("offline"));
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(describedBy(dialog) + flyout()!.textContent).toContain(
      screensEn.screens.status.offline,
    );
    const banner = flyout()!.querySelector('[data-slot="banner"]')!;
    expect(banner.textContent).toContain(t.offlineTitle);
    expect(banner.textContent).toContain(t.offlineFix);
    // Before the facts.
    expect(
      banner.compareDocumentPosition(flyout()!.querySelector("dl")!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("a revoked screen's flyout is read-only and says when it was revoked", async () => {
    await mount(row("revoked"));
    expect(flyout()!.querySelector("dl")).not.toBeNull();
    expect(flyout()!.textContent).toContain("no longer shows data");
    expect(field(t.name)).toBeNull();
    expect(button(flyout(), t.revoke)).toBeUndefined();
    expect(button(flyout(), common.close)).toBeDefined();
  });

  it("Mode is a read-only Screen view on an Apple TV, Orientation absent on an iPad", async () => {
    await mount(row("online", { platform: "tvos" }));
    const mode = field(t.mode)!;
    expect(mode.textContent).toContain("Screen view");
    expect(mode.getAttribute("aria-readonly")).toBe("true");
    expect(describedBy(mode)).toContain(t.appleTvMode);
    expect(field(t.orientation)).not.toBeNull();
    await unmount?.();

    await mount(row("online", { platform: "ipados" }));
    expect(field(t.orientation)).toBeNull();
    // An iPad is opened, not seen, also while it is open now.
    expect(flyout()!.querySelector("dl")!.textContent).toContain(t.lastOpened);
    expect(field(t.mode)!.getAttribute("aria-readonly")).not.toBe("true");
  });

  it("offers Scroll view to a browser kiosk, and the four orientations (#276)", async () => {
    await mount(row("online", { platform: "web", rotation: 90 }));
    expect(field(t.orientation)!.textContent).toContain("Portrait 90°");
    const options = async (label: string) => {
      const trigger = field(label) as HTMLElement;
      await act(async () => trigger.click());
      await settle();
      const list = document.getElementById(
        trigger.getAttribute("aria-controls") ?? "",
      );
      const shown = [
        ...(list ?? document).querySelectorAll<HTMLElement>('[role="option"]'),
      ].map((option) => option.textContent?.trim());
      await act(async () => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
      });
      await settle(400);
      return shown;
    };
    expect(await options(t.mode)).toEqual(["Screen view", "Scroll view"]);
    expect(await options(t.orientation)).toEqual([
      "Landscape",
      "Portrait 90°",
      "Upside down",
      "Portrait 270°",
    ]);
  });

  it("saves only what changed in one request, then closes clean with a notice", async () => {
    updateDevice.mockResolvedValue({
      device: { ...row().device, name: "Lobby TV left" },
    });
    await mount();
    await type(nameInput(), "Lobby TV left");
    await submit();
    expect(updateDevice).toHaveBeenCalledTimes(1);
    expect(updateDevice).toHaveBeenCalledWith("w1", "s1", {
      name: "Lobby TV left",
    });
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "success" }),
    );
    expect(refresh).toHaveBeenCalled();
    // Clean, then closed: no question on the way.
    expect(question()).toBeNull();
    expect(changes).toEqual([false]);
  });

  it("an unchanged form: Save is disabled with the reason, nothing is sent", async () => {
    await mount();
    const save = button(flyout(), common.save)!;
    expect(save.getAttribute("aria-disabled") ?? String(save.disabled)).toBe(
      "true",
    );
    expect(describedBy(save)).toContain(common.nothingToSave);
    await submit();
    expect(updateDevice).not.toHaveBeenCalled();
    expect(changes).toEqual([]);
    // A change undone is no change again.
    await type(nameInput(), "Atrium");
    expect(describedBy(button(flyout(), common.save)!)).not.toContain(
      common.nothingToSave,
    );
  });

  it("an empty name is said at the field and nothing is sent", async () => {
    await mount();
    await type(nameInput(), "   ");
    await submit();
    expect(updateDevice).not.toHaveBeenCalled();
    expect(nameInput().getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(nameInput())).toContain(t.nameRequired);
  });

  it("puts a problem with the dashboard at the Dashboard field and keeps the input", async () => {
    updateDevice.mockRejectedValue(
      new ApiError(409, "device_scope_dashboard_changed"),
    );
    await mount();
    await type(nameInput(), "Atrium");
    await submit();
    const dashboard = field(t.dashboard)!;
    expect(dashboard.getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(dashboard)).toContain(
      apiErrorsEn.apiErrors.device_scope_dashboard_changed,
    );
    expect(nameInput().value).toBe("Atrium");
    expect(changes).toEqual([]);
  });

  it("says another failure as the form's error, keeps the input, and sends again", async () => {
    updateDevice.mockRejectedValueOnce(new ApiError(404, "device_not_found"));
    await mount();
    await type(nameInput(), "Atrium");
    await submit();
    const alert = flyout()!.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain(t.gone);
    // At the top of the flyout's body, with the focus (FormFailure).
    expect(document.activeElement).toBe(alert);
    expect(alert.compareDocumentPosition(nameInput())).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(nameInput().value).toBe("Atrium");
    expect(changes).toEqual([]);

    updateDevice.mockResolvedValueOnce({
      device: { ...row().device, name: "Atrium" },
    });
    await submit();
    expect(updateDevice).toHaveBeenCalledTimes(2);
    expect(changes).toEqual([false]);
  });

  it("a screen revoked elsewhere: says so, keeps nothing unsaved, and refreshes the list (#1271)", async () => {
    updateDevice.mockRejectedValueOnce(new ApiError(409, "device_revoked"));
    await mount();
    await type(nameInput(), "Atrium");
    await submit();
    const alert = flyout()!.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain(t.revokedElsewhere);
    expect(alert.textContent).not.toContain(t.gone);
    // The list reads the screens again, so its row shows it revoked.
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
    expect(revoked).toEqual([]);
    expect(elsewhere).toEqual(["s1"]);
    // Nothing left to save or to lose: no settings, no Save, and Close
    // closes without a question.
    expect(field(t.name)).toBeNull();
    expect(button(flyout(), common.save)).toBeUndefined();
    expect(button(flyout(), t.revoke)).toBeUndefined();
    expect(changes).toEqual([]);

    // The refreshed list: the row is revoked now; the alert stays, in
    // place of the revoked notice (one notice).
    await act(async () => show(row("revoked")));
    await settle();
    expect(flyout()!.textContent).not.toContain("no longer shows data");
    expect(flyout()!.querySelectorAll('[data-slot="banner"]')).toHaveLength(1);
    expect(flyout()!.querySelector('[role="alert"]')!.textContent).toContain(
      t.revokedElsewhere,
    );
    await act(async () => button(flyout(), common.close)!.click());
    await settle();
    expect(question()).toBeNull();
    expect(changes).toEqual([false]);
    expect(updateDevice).toHaveBeenCalledTimes(1);
  });

  it("sends once on a double submit", async () => {
    let answer: (value: unknown) => void = () => {};
    updateDevice.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await mount();
    await type(nameInput(), "Atrium");
    await submit(2);
    expect(updateDevice).toHaveBeenCalledTimes(1);
    await act(async () =>
      answer({ device: { ...row().device, name: "Atrium" } }),
    );
    await settle();
    expect(changes).toEqual([false]);
  });

  it("asks before Cancel or Escape drop a change; a change undone is no change", async () => {
    await mount();
    // Clean: Cancel closes at once.
    await act(async () => button(flyout(), common.cancel)!.click());
    await settle();
    expect(question()).toBeNull();
    expect(changes).toEqual([false]);

    await act(async () => show(row()));
    await settle();
    // Typed and typed back: clean.
    await type(nameInput(), "Atrium");
    await type(nameInput(), "Lobby TV");
    await act(async () => button(flyout(), common.cancel)!.click());
    await settle();
    expect(question()).toBeNull();
    expect(changes).toEqual([false, false]);

    await act(async () => show(row()));
    await settle();
    await type(nameInput(), "Atrium");
    await act(async () => button(flyout(), common.cancel)!.click());
    await settle();
    expect(question()).not.toBeNull();
    await act(async () => button(question(), common.keepEditing)!.click());
    await settle();
    expect(nameInput().value).toBe("Atrium");

    await act(async () => {
      nameInput().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await settle();
    expect(question()).not.toBeNull();
    await act(async () => button(question(), common.discard)!.click());
    await settle();
    expect(changes).toEqual([false, false, false]);
  });

  it("a ticked filter is a change too", async () => {
    await mount();
    await act(async () => checkbox("Country")!.click());
    await settle();
    await act(async () => button(flyout(), common.cancel)!.click());
    await settle();
    expect(question()).not.toBeNull();
  });

  it("a filter ticked and unticked again is no change", async () => {
    await mount();
    await act(async () => checkbox("Country")!.click());
    await settle();
    await act(async () => checkbox("Country")!.click());
    await settle();
    await act(async () => button(flyout(), common.cancel)!.click());
    await settle();
    expect(question()).toBeNull();
    expect(changes).toEqual([false]);
  });

  it("starts from the saved screen when it opens again", async () => {
    updateDevice.mockRejectedValue(new ApiError(500, "internal_error"));
    await mount();
    await type(nameInput(), "Atrium");
    await submit();
    expect(flyout()!.querySelector('[role="alert"]')).not.toBeNull();
    await act(async () => show(null));
    await settle(400);
    await act(async () => show(row()));
    await settle();
    expect(nameInput().value).toBe("Lobby TV");
    expect(flyout()!.querySelector('[role="alert"]')).toBeNull();
  });

  it("a new dashboard on a scoped screen says the limit goes and sends scope null", async () => {
    updateDevice.mockResolvedValue({
      device: { ...SCOPED().device, dashboardId: SALES, scope: null },
    });
    await mount(SCOPED());
    expect(checkbox("Country")?.getAttribute("aria-checked")).toBe("true");
    await chooseDashboard("Sales");
    expect(describedBy(field(t.dashboard)!)).toContain(t.scopeRemoved);
    expect(flyout()!.textContent).toContain(t.scopeSaveDashboardFirst);
    expect(checkbox("Country")).toBeUndefined();
    await submit();
    expect(updateDevice).toHaveBeenCalledWith("w1", "s1", {
      dashboardId: SALES,
      scope: null,
    });
  });

  it("a ticked filter without values is said at the scope, nothing sent", async () => {
    await mount();
    await act(async () => checkbox("Country")!.click());
    await settle();
    await submit();
    expect(updateDevice).not.toHaveBeenCalled();
    expect(flyout()!.textContent).toContain(
      t.scopeEmpty.replace("{name}", "Country"),
    );
  });

  it("Revoke is the page's (its question and request); revoked, the flyout closes clean", async () => {
    await mount();
    await type(nameInput(), "Atrium");
    await act(async () => button(flyout(), t.revoke)!.click());
    await settle();
    expect(revoked).toEqual(["s1"]);
    // The settings went with the screen: nothing is asked on the way out.
    expect(question()).toBeNull();
    expect(changes).toEqual([false]);
  });

  it("opens on itself, not in a field: the notice first, a stray key edits nothing", async () => {
    await mount(row("offline"));
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(document.activeElement).toBe(dialog);
    expect(document.activeElement).not.toBe(nameInput());
  });

  it("says where the limit is set that older widgets are not shown under it", async () => {
    await mount(SCOPED());
    expect(flyout()!.textContent).toContain(t.scopeHelp);
    expect(t.scopeHelp).toContain("Older widgets");
    await unmount?.();
    unmount = null;
    await mount(SCOPED(), { locale: "de" });
    expect(flyout()!.textContent).toContain(screensDe.screens.flyout.scopeHelp);
    expect(screensDe.screens.flyout.scopeHelp).toContain("Ältere Widgets");
  });

  it("another screen opened in place is a new form", async () => {
    await mount();
    await type(nameInput(), "Atrium");
    await act(async () =>
      show(
        row(
          "online",
          { id: "s2", name: "Kitchen" },
          { id: "s2", name: "Kitchen" },
        ),
      ),
    );
    await settle();
    expect(nameInput().value).toBe("Kitchen");
    await act(async () => button(flyout(), common.cancel)!.click());
    await settle();
    expect(question()).toBeNull();
  });

  it("a Revoke not done (cancelled, or failed: the page says why) keeps the flyout and its input", async () => {
    revokeAnswer = async () => false;
    await mount();
    await type(nameInput(), "Atrium");
    await act(async () => button(flyout(), t.revoke)!.click());
    await settle();
    expect(revoked).toEqual([]);
    expect(changes).toEqual([]);
    expect(nameInput().value).toBe("Atrium");
  });

  it("speaks German, the settings' words included", async () => {
    const de = screensDe.screens.flyout;
    await mount(row("online", { platform: "tvos" }), { locale: "de" });
    for (const text of [de.health, de.settings, de.name, de.orientation])
      expect(flyout()!.textContent).toContain(text);
    expect(field(de.mode)!.textContent).toContain("Bildschirm-Ansicht");
    expect(describedBy(field(de.mode)!)).toContain(de.appleTvMode);
    expect(flyout()!.textContent).not.toContain("Orientation");
  });
});
