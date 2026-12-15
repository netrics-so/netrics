// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { workspaceDe } from "@/messages/workspace/de";
import { workspaceEn } from "@/messages/workspace/en";

import { ApprovePairing } from "./approve-pairing";

/*
 * /devices/approve (spec "Pair a screen"): where a TV's QR code lands.
 * The form starts in the workspace and on the dashboard the link asked
 * for (#835), the Workspace select only with more than one, a wrong code
 * at the Code field, and a done state with Open Screens of that
 * workspace and Pair another; once paired, the code leaves the URL.
 * Codes are the tests' fake fixture codes.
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

const t = workspaceEn.devices.pairing;
const WORKSPACES = [
  { id: "default", name: "Default", dashboards: [{ id: "d0", name: "Home" }] },
  {
    id: "gate",
    name: "M13 gate",
    dashboards: [
      { id: "d1", name: "Weather" },
      { id: "d2", name: "Images" },
    ],
  },
];

let unmount: (() => Promise<void>) | null = null;
async function mount(
  props: Partial<Parameters<typeof ApprovePairing>[0]> = {},
  locale: "en" | "de" = "en",
) {
  ({ unmount } = await mountI18n(
    <ApprovePairing initialCode="" workspaces={WORKSPACES} {...props} />,
    locale,
  ));
  await settle();
}
beforeEach(() => {
  lookupPairing.mockReset();
  approveDevice.mockReset();
  lookupPairing.mockResolvedValue({ pairing: { platform: "tvos" } });
  window.history.replaceState(null, "", "/devices/approve");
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
const field = (label: string) => {
  const element = [...document.querySelectorAll("label")].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  const id = element?.getAttribute("for");
  return id ? document.getElementById(id) : null;
};
const button = (text: string) =>
  [...document.querySelectorAll<HTMLElement>("button, a")].find(
    (element) => element.textContent?.trim() === text,
  );
async function submit() {
  await act(async () =>
    document.querySelector<HTMLFormElement>("form")!.requestSubmit(),
  );
  await settle();
}

describe("ApprovePairing", () => {
  it("preselects the workspace and dashboard it was opened from (#835)", async () => {
    const chosen = () => [
      field(t.workspace)!.textContent,
      field(t.show)!.textContent,
    ];
    await mount({ initialWorkspaceId: "gate" });
    expect(chosen()).toEqual(["M13 gate", "Weather"]);
    await unmount!();
    await mount({ initialWorkspaceId: "gate", initialDashboardId: "d2" });
    expect(chosen()).toEqual(["M13 gate", "Images"]);
    await unmount!();
    // Without one (a TV's QR code), or one the person cannot pair into:
    // the first workspace, as before.
    await mount();
    expect(chosen()).toEqual(["Default", "Home"]);
    await unmount!();
    await mount({ initialWorkspaceId: "elsewhere", initialDashboardId: "d2" });
    expect(chosen()).toEqual(["Default", "Home"]);
  });

  it("has no Workspace select with one workspace; the code from the QR code is filled in", async () => {
    await mount({ initialCode: "acde-fghj", workspaces: [WORKSPACES[0]!] });
    expect(field(t.workspace)).toBeNull();
    expect((field(t.code) as HTMLInputElement).value).toBe("ACDE-FGHJ");
    expect((field(t.name) as HTMLInputElement).value).toBe("Apple TV");
  });

  it("an expired or used code is the Code field's error", async () => {
    await mount({ initialCode: "ACDE-FGHJ" });
    approveDevice.mockRejectedValue(new ApiError(404, "pairing_not_found"));
    await submit();
    expect(document.body.textContent).toContain(t.codeInvalid);
    expect(document.activeElement).toBe(field(t.code));
  });

  it("ends on the done state: Open Screens of that workspace, Pair another; the code leaves the URL", async () => {
    window.history.replaceState(
      null,
      "",
      "/devices/approve?code=ACDE-FGHJ&workspace=gate",
    );
    approveDevice.mockResolvedValue({ device: { id: "s9", name: "Lobby" } });
    await mount({ initialCode: "ACDE-FGHJ", initialWorkspaceId: "gate" });
    await act(async () => {
      const name = field(t.name) as HTMLInputElement;
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(name, "Lobby");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await submit();
    expect(approveDevice).toHaveBeenCalledWith("gate", {
      code: "ACDEFGHJ",
      name: "Lobby",
      dashboardId: "d1",
    });
    const status = document.querySelector('[role="status"]')!;
    expect(status.textContent).toContain(
      t.approve.doneTitle.replace("{name}", "Lobby"),
    );
    expect(status.textContent).toContain(
      t.approve.doneText.replace("{dashboard}", "Weather"),
    );
    const open = button(t.approve.openScreens)!;
    expect(open.getAttribute("href")).toBe("/workspaces/gate/screens");
    expect(document.activeElement).toBe(open);
    expect(window.location.search).toBe("?workspace=gate");

    await act(async () => button(t.approve.pairAnother)!.click());
    await settle();
    expect((field(t.code) as HTMLInputElement).value).toBe("");
    expect(document.activeElement).toBe(field(t.code));
    expect(field(t.workspace)!.textContent).toBe("M13 gate");
  });

  it("speaks German", async () => {
    const de = workspaceDe.devices.pairing;
    await mount({}, "de");
    expect(field(de.code)).not.toBeNull();
    expect(field(de.show)).not.toBeNull();
    expect(button(de.pair)).toBeDefined();
  });
});
