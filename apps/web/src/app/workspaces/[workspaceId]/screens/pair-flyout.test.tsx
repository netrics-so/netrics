// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { commonEn } from "@/messages/common/en";
import { workspaceEn } from "@/messages/workspace/en";

import { PairFlyout } from "./pair-flyout";

/*
 * The pairing flyout on Screens (spec "Pair a screen"; plan Task 12): the
 * pattern of every rebuilt flyout. A wrong code from the server at the
 * Code field with the focus on it, any other failure keeping the input, a
 * double click pairing once, the discard question on Cancel or Escape
 * while dirty (edit then revert is clean, clean after pairing), and a new
 * form on reopening. Codes are the tests' fake fixture codes.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const lookupPairing = vi.fn();
const approveDevice = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  lookupPairing: (...args: unknown[]) => lookupPairing(...args) as unknown,
  approveDevice: (...args: unknown[]) => approveDevice(...args) as unknown,
}));

const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

const t = workspaceEn.devices.pairing;
const common = commonEn.common;
const LOBBY = "00000000-0000-4000-8000-0000000000d1";
const SALES = "00000000-0000-4000-8000-0000000000d2";

let setOpen: (open: boolean) => void = () => {};
const changes: boolean[] = [];
const paired: { deviceId: string; name: string }[] = [];
function Page({
  initial,
}: {
  initial: { code?: string; dashboardId?: string };
}) {
  const [open, set] = useState(true);
  setOpen = set;
  return (
    <PairFlyout
      workspaceId="w1"
      workspaceName="Acme"
      open={open}
      onOpenChange={(next) => {
        changes.push(next);
        set(next);
      }}
      dashboards={[
        { id: LOBBY, name: "Lobby" },
        { id: SALES, name: "Sales" },
      ]}
      initial={initial}
      onPaired={(screen) => paired.push(screen)}
    />
  );
}

let unmount: (() => Promise<void>) | null = null;
async function mount(initial: { code?: string; dashboardId?: string } = {}) {
  ({ unmount } = await mountI18n(<Page initial={initial} />));
}
beforeEach(() => {
  lookupPairing.mockReset();
  approveDevice.mockReset();
  notify.mockReset();
  lookupPairing.mockResolvedValue({ pairing: { platform: "tvos" } });
  changes.length = 0;
  paired.length = 0;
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
const button = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (element) => element.textContent?.trim() === text,
  );
const field = (label: string) => {
  const element = [...flyout()!.querySelectorAll("label")].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  const id = element?.getAttribute("for");
  return id ? document.getElementById(id) : null;
};
const codeInput = () => field(t.code) as HTMLInputElement;
const nameInput = () => field(t.name) as HTMLInputElement;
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
  await settle();
}
async function submit(times = 1) {
  await act(async () => {
    for (let n = 0; n < times; n += 1) form().requestSubmit();
  });
  await settle();
}
async function escape() {
  await act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  await settle();
}

describe("PairFlyout", () => {
  it("opens on the Code field, filled from the link; Show on the linked dashboard", async () => {
    await mount({ code: "acde fghj", dashboardId: SALES });
    expect(flyout()!.textContent).toContain(t.flyoutTitle);
    expect(document.activeElement).toBe(codeInput());
    expect(codeInput().value).toBe("ACDE-FGHJ");
    expect(field(t.show)!.textContent).toContain("Sales");
    expect(nameInput().value).toBe("Apple TV");
    expect(button(t.pair)).toBeDefined();
  });

  it("a dashboard it cannot offer is the first one instead", async () => {
    await mount({ dashboardId: "00000000-0000-4000-8000-0000000000ff" });
    expect(field(t.show)!.textContent).toContain("Lobby");
  });

  it("a wrong code from the server is the Code field's error with the focus on it; the rest stays", async () => {
    await mount({ code: "ACDE-FGHJ" });
    await type(nameInput(), "Lobby left");
    nameInput().focus();
    approveDevice.mockRejectedValue(new ApiError(404, "pairing_not_found"));
    await submit();
    expect(codeInput().getAttribute("aria-invalid")).toBe("true");
    expect(flyout()!.textContent).toContain(t.codeInvalid);
    expect(document.activeElement).toBe(codeInput());
    expect(nameInput().value).toBe("Lobby left");
    expect(changes).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });

  it("any other failure is the form's alert and keeps the input", async () => {
    await mount({ code: "ACDE-FGHJ" });
    await type(nameInput(), "Lobby left");
    approveDevice.mockRejectedValue(new TypeError("Failed to fetch"));
    await submit();
    expect(flyout()!.querySelector('[role="alert"]')).not.toBeNull();
    expect(codeInput().value).toBe("ACDE-FGHJ");
    expect(nameInput().value).toBe("Lobby left");
    expect(changes).toEqual([]);
  });

  it("a double click pairs once, then says so, turns clean and closes", async () => {
    let answer!: (value: unknown) => void;
    approveDevice.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await mount({ code: "ACDE-FGHJ", dashboardId: SALES });
    await type(nameInput(), "Lobby left");
    await submit(2);
    await act(async () => answer({ device: { id: "s9", name: "Lobby left" } }));
    await settle();
    expect(approveDevice).toHaveBeenCalledTimes(1);
    expect(approveDevice).toHaveBeenCalledWith("w1", {
      code: "ACDEFGHJ",
      name: "Lobby left",
      dashboardId: SALES,
    });
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: "Lobby left is paired. It shows Sales within a minute.",
    });
    expect(paired).toEqual([{ deviceId: "s9", name: "Lobby left" }]);
    // Closed without a question: it was clean when it closed.
    expect(changes).toEqual([false]);
    expect(question()).toBeNull();
  });

  it("without a dashboard the notice says where to choose one", async () => {
    approveDevice.mockResolvedValue({ device: { id: "s9", name: "Kiosk" } });
    await mount({ code: "ACDE-FGHJ" });
    await act(async () => {
      // "No dashboard" is the last option.
      (field(t.show) as HTMLElement).click();
    });
    await settle();
    const none = [
      ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find((option) => option.textContent?.trim() === t.noDashboard)!;
    await act(async () => none.click());
    await settle();
    await type(nameInput(), "Kiosk");
    await submit();
    expect(approveDevice.mock.calls[0]![1]).toMatchObject({
      dashboardId: null,
    });
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: "Kiosk is paired. Choose what it shows in its settings.",
    });
  });

  it("Cancel and Escape ask while dirty; edit then revert is clean", async () => {
    await mount();
    // Clean: Cancel closes at once.
    await act(async () => button(common.cancel)!.click());
    await settle();
    expect(changes).toEqual([false]);
    await act(async () => setOpen(true));
    await settle();

    await type(codeInput(), "acde");
    await act(async () => button(common.cancel)!.click());
    await settle();
    expect(question()).not.toBeNull();
    await act(async () =>
      [...question()!.querySelectorAll("button")]
        .find((b) => b.textContent?.trim() === common.keepEditing)!
        .click(),
    );
    await settle(400);
    expect(changes).toEqual([false]);
    expect(codeInput().value).toBe("ACDE");

    codeInput().focus();
    await escape();
    expect(question()).not.toBeNull();
    await act(async () =>
      [...question()!.querySelectorAll("button")]
        .find((b) => b.textContent?.trim() === common.discard)!
        .click(),
    );
    await settle(400);
    expect(changes).toEqual([false, false]);

    // Typed and taken back: clean, so no question.
    await act(async () => setOpen(true));
    await settle();
    await type(codeInput(), "A");
    await type(codeInput(), "");
    await act(async () => button(common.cancel)!.click());
    await settle();
    expect(question()).toBeNull();
    expect(changes).toEqual([false, false, false]);
  });

  it("each opening starts a new form", async () => {
    await mount();
    await type(codeInput(), "ACDE-FG");
    await type(nameInput(), "Lobby");
    await act(async () => setOpen(false));
    await settle(400);
    await act(async () => setOpen(true));
    await settle();
    expect(codeInput().value).toBe("");
    expect(nameInput().value).toBe("");
    expect(field(t.show)!.textContent).toContain("Lobby");
  });
});
