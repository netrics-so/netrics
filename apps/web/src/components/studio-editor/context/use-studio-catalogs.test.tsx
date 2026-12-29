// @vitest-environment jsdom
import type { Device, Goal } from "@netrics/contracts";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { studioDe } from "@/messages/studio/de";
import { studioEn } from "@/messages/studio/en";

import { renderHook } from "../test-hook";
import {
  useStudioCatalogs,
  type StudioDegradableInitial,
} from "./use-studio-catalogs";

/*
 * The Studio's degradable lists (spec "States", Review Focus 5): a list
 * the server could not read is null with its load error, and "Try again"
 * reads it again in the browser, on the endpoint the server read.
 */

const api = vi.hoisted(() => ({
  fetchProjects: vi.fn(),
  fetchDevices: vi.fn(),
  fetchCurrencyConversion: vi.fn(),
  fetchGoals: vi.fn(),
}));
vi.mock("@/lib/api", () => api);

const goal = { id: "g1", name: "Revenue" } as Goal;
const device = { id: "s1", name: "Lobby" } as Device;

const FAILED: StudioDegradableInitial = {
  projects: null,
  devices: null,
  convertible: null,
  goals: null,
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});
beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
});

async function mount(
  initial: StudioDegradableInitial,
  canManageDevices = true,
  locale: "en" | "de" = "en",
) {
  const hook = await renderHook(
    useStudioCatalogs,
    { workspaceId: "w1", initial, canManageDevices, displayCurrency: "EUR" },
    { locale },
  );
  unmount = hook.unmount;
  return hook;
}

describe("useStudioCatalogs", () => {
  it("each degradable catalog failing gives null and its load error; retry reads it again in the browser", async () => {
    const words = studioEn.studio.lists;
    const hook = await mount(FAILED);
    const failed = hook.current();
    expect(failed.projects).toMatchObject({
      value: null,
      loadError: words.projects.failed,
    });
    expect(failed.devices).toMatchObject({
      value: null,
      loadError: words.screens.failed,
    });
    expect(failed.currency).toMatchObject({
      value: null,
      loadError: words.conversions.failed,
    });
    expect(failed.goals).toMatchObject({
      value: null,
      loadError: words.goals.failed,
    });
    // Nothing is read again on its own.
    for (const fn of Object.values(api)) expect(fn).not.toHaveBeenCalled();

    api.fetchProjects.mockResolvedValue({
      projects: [{ id: "p1", name: "Shop", archivedAt: null, createdAt: "x" }],
    });
    api.fetchDevices.mockResolvedValue({ devices: [device] });
    api.fetchCurrencyConversion.mockResolvedValue({
      enabled: true,
      currencies: ["USD"],
    });
    api.fetchGoals.mockResolvedValue({ goals: [goal] });
    await act(async () => {
      failed.projects.retry();
      failed.devices.retry();
      failed.currency.retry();
      failed.goals.retry();
    });
    await hook.flush();
    expect(api.fetchProjects).toHaveBeenCalledWith("w1");
    expect(api.fetchDevices).toHaveBeenCalledWith("w1");
    expect(api.fetchCurrencyConversion).toHaveBeenCalledWith("w1");
    expect(api.fetchGoals).toHaveBeenCalledWith("w1");
    const read = hook.current();
    expect(read.projects).toMatchObject({
      value: [{ id: "p1", name: "Shop", archivedAt: null }],
      loadError: null,
    });
    expect(read.devices).toMatchObject({ value: [device], loadError: null });
    expect(read.currency).toMatchObject({
      value: { displayCurrency: "EUR", convertible: ["USD"] },
      loadError: null,
    });
    expect(read.goals).toMatchObject({ value: [goal], loadError: null });
  });

  it("a retry that fails again keeps the load error; one read at a time", async () => {
    let fail: (cause: Error) => void = () => {};
    api.fetchGoals.mockReturnValue(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    const hook = await mount(FAILED, true, "de");
    await act(async () => {
      hook.current().goals.retry();
      hook.current().goals.retry();
    });
    expect(api.fetchGoals).toHaveBeenCalledOnce();
    await act(async () => fail(new Error("still down")));
    await hook.flush();
    expect(hook.current().goals).toMatchObject({
      value: null,
      loadError: studioDe.studio.lists.goals.failed,
    });
  });

  it("a retry is reading until its answer comes, failed or read", async () => {
    let fail: (cause: Error) => void = () => {};
    api.fetchDevices.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    const hook = await mount(FAILED);
    expect(hook.current().devices.reading).toBe(false);
    await act(async () => hook.current().devices.retry());
    expect(hook.current().devices.reading).toBe(true);
    await act(async () => fail(new Error("still down")));
    await hook.flush();
    expect(hook.current().devices).toMatchObject({
      reading: false,
      loadError: studioEn.studio.lists.screens.failed,
    });
    let answer: (devices: Device[]) => void = () => {};
    api.fetchDevices.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = (devices) => resolve({ devices });
      }),
    );
    await act(async () => hook.current().devices.retry());
    expect(hook.current().devices.reading).toBe(true);
    await act(async () => answer([device]));
    await hook.flush();
    expect(hook.current().devices).toMatchObject({
      reading: false,
      loadError: null,
      value: [device],
    });
  });

  it("lists that were read carry no load error", async () => {
    const hook = await mount({
      projects: [],
      devices: [device],
      convertible: [],
      goals: [goal],
    });
    const lists = hook.current();
    for (const name of ["projects", "devices", "currency", "goals"] as const)
      expect(lists[name].loadError, name).toBe(null);
    expect(lists.currency.value).toEqual({
      displayCurrency: "EUR",
      convertible: [],
    });
  });

  it("devices without devices:manage are not a failure, and never read", async () => {
    const hook = await mount({ ...FAILED, devices: null }, false);
    expect(hook.current().devices).toMatchObject({
      value: null,
      loadError: null,
    });
    await act(async () => hook.current().devices.retry());
    expect(api.fetchDevices).not.toHaveBeenCalled();
  });

  it("reloadDevices reads the devices again, once more after a read that was running", async () => {
    // Show on screens saved (stage 5, Task 19): the Studio reads the
    // devices again (StudioLayers calls this from the flyout's onSaved,
    // studio-layers.test.tsx); the bar's count and live chip read the
    // list (show-on-screens-journey: "(3)" becomes "(4)").
    const lobby = { ...device, dashboardId: "d2" } as Device;
    const hook = await mount({ ...FAILED, devices: [lobby] });
    const showing = () =>
      (hook.current().devices.value ?? [])
        .filter((entry) => entry.dashboardId === "d1")
        .map((entry) => entry.name);
    expect(showing()).toEqual([]);
    let answer: (devices: Device[]) => void = () => {};
    api.fetchDevices.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = (devices) => resolve({ devices });
        }),
    );
    await act(async () => hook.current().reloadDevices());
    expect(api.fetchDevices).toHaveBeenCalledWith("w1");
    // A second save while the first read runs reads once more after it,
    // so the last answer is from after the last save.
    await act(async () => hook.current().reloadDevices());
    expect(api.fetchDevices).toHaveBeenCalledOnce();
    await act(async () => answer([{ ...lobby, dashboardId: "d1" }]));
    await hook.flush();
    expect(api.fetchDevices).toHaveBeenCalledTimes(2);
    await act(async () =>
      answer([
        { ...lobby, dashboardId: "d1" },
        { ...device, id: "s2", name: "Hall", dashboardId: "d1" } as Device,
      ]),
    );
    await hook.flush();
    expect(showing()).toEqual(["Lobby", "Hall"]);
    expect(hook.current().devices.loadError).toBe(null);
  });

  it("the editor's changes to a list stay (a goal created)", async () => {
    const hook = await mount({ ...FAILED, goals: [] });
    await act(async () => hook.current().setGoals([goal]));
    expect(hook.current().goals.value).toEqual([goal]);
  });
});
