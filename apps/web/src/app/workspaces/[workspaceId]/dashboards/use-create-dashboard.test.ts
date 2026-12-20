// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardTemplateOptionsResponse } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { READ_TIMEOUT_MS } from "@/lib/icon-pixels";
import { NAVIGATION_GIVE_UP_MS } from "@/lib/navigation-give-up";
import { apiErrorsEn } from "@/messages/api-errors/en";
import { dashboardsEn } from "@/messages/dashboards/en";

import {
  blankDashboardRequest,
  useCreateDashboard,
} from "./use-create-dashboard";

/*
 * The requests, the icon fetch and the accent reading of "New dashboard"
 * (moved from create-dashboard-form.tsx), and what the flyout reads from
 * them: why Create is disabled, where an error lands, whether anything
 * is unsaved, and that a create sends once and stays busy until the page
 * has left.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const createDashboard = vi.fn();
const createDashboardFromTemplate = vi.fn();
const getDashboardTemplates = vi.fn();
const fetchResourceIcon = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  createDashboard: (...args: unknown[]) => createDashboard(...args) as unknown,
  createDashboardFromTemplate: (...args: unknown[]) =>
    createDashboardFromTemplate(...args) as unknown,
  getDashboardTemplates: (...args: unknown[]) =>
    getDashboardTemplates(...args) as unknown,
  fetchResourceIcon: (...args: unknown[]) =>
    fetchResourceIcon(...args) as unknown,
}));

const readIconPixels = vi.fn();
vi.mock("@/lib/icon-pixels", async (original) => ({
  ...(await original<typeof import("@/lib/icon-pixels")>()),
  readIconPixels: (...args: unknown[]) => readIconPixels(...args) as unknown,
}));

const t = dashboardsEn.createDashboard;
const WORKSPACE = "00000000-0000-4000-8000-000000000001";
const PROJECT = "00000000-0000-4000-8000-0000000000aa";
const CONNECTION = "00000000-0000-4000-8000-0000000000c1";

const APP = {
  connectionId: CONNECTION,
  connectionName: "Apple team",
  connectorId: "app-store-connect",
  resourceId: "1001",
  name: "Puzzle Quest",
  kind: "app",
  iconSupported: true,
};
const OPTIONS: DashboardTemplateOptionsResponse = {
  overview: {
    sources: [
      {
        connectionId: CONNECTION,
        connectionName: "Apple team",
        connectorId: "app-store-connect",
      },
    ],
  },
  brand: { resources: [APP] },
};
const NO_SOURCES: DashboardTemplateOptionsResponse = {
  overview: { sources: [] },
  brand: { resources: [] },
};
const ICON = {
  id: "00000000-0000-4000-8000-0000000000e1",
  url: "/v1/images/icon.png",
};

/** 64 × 64 pixels of one colour. */
function pixels(r: number, g: number, b: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(64 * 64 * 4);
  for (let at = 0; at < data.length; at += 4) data.set([r, g, b, 255], at);
  return data;
}

type Hook = ReturnType<typeof useCreateDashboard>;
let hook: Hook;
function Harness(props: Parameters<typeof useCreateDashboard>[0]) {
  hook = useCreateDashboard(props);
  return null;
}

let unmount: (() => Promise<void>) | null = null;
async function mount(
  initial: "blank" | "overview" | "brand" = "blank",
  projectId: string | null = null,
) {
  ({ unmount } = await mountI18n(
    createElement(Harness, { workspaceId: WORKSPACE, projectId, initial }),
  ));
  await settle();
}

beforeEach(() => {
  for (const mock of [
    createDashboard,
    createDashboardFromTemplate,
    getDashboardTemplates,
    fetchResourceIcon,
    readIconPixels,
  ])
    mock.mockReset();
  getDashboardTemplates.mockResolvedValue(OPTIONS);
  fetchResourceIcon.mockResolvedValue({ image: ICON });
  // An orange icon: read as a readable accent on the default theme.
  readIconPixels.mockResolvedValue(pixels(255, 90, 31));
  createDashboard.mockResolvedValue({
    dashboard: { id: "d1", name: "Wall" },
  });
  createDashboardFromTemplate.mockResolvedValue({ dashboard: { id: "d2" } });
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.useRealTimers();
});

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
const run = (change: () => void) =>
  act(async () => {
    change();
  });
async function submit(): Promise<string | null> {
  let id: string | null = null;
  await act(async () => {
    id = await hook.submit();
  });
  return id;
}

describe("blankDashboardRequest (#573)", () => {
  it("creates a blank dashboard in the active project, 16:9 unsaid", () => {
    expect(blankDashboardRequest("Wall", "16x9", PROJECT)).toEqual({
      name: "Wall",
      projectId: PROJECT,
    });
    expect(blankDashboardRequest("Wall", "9x16", null)).toEqual({
      name: "Wall",
      primaryFormat: "9x16",
    });
  });
});

describe("useCreateDashboard", () => {
  it("starts with the opening choice and creates in the active project (#304, #573)", async () => {
    await mount("overview", PROJECT);
    expect(hook.choice).toBe("overview");
    expect(hook.format).toBe("16x9");
    expect(await submit()).toBe("d2");
    expect(createDashboardFromTemplate).toHaveBeenCalledWith(WORKSPACE, {
      template: "overview",
      projectId: PROJECT,
    });

    await unmount!();
    await mount("blank", PROJECT);
    await run(() => hook.setName("  Wall  "));
    await run(() => hook.setFormat("9x16"));
    expect(await submit()).toBe("d1");
    // The name trimmed, the format and the project sent.
    expect(createDashboard).toHaveBeenCalledWith(WORKSPACE, {
      name: "Wall",
      primaryFormat: "9x16",
      projectId: PROJECT,
    });
  });

  it("Overview without sources disables Create with the reason and shows Add source", async () => {
    getDashboardTemplates.mockResolvedValue(NO_SOURCES);
    await mount("overview");
    expect(hook.templates.state).toBe("ready");
    expect(hook.busyReason).toBe(t.reasons.noSource);
    expect(await submit()).toBeNull();
    expect(createDashboardFromTemplate).not.toHaveBeenCalled();
    // Blank needs no source.
    await run(() => hook.setChoice("blank"));
    expect(hook.busyReason).toBeNull();
  });

  it("Brand: Create is disabled with its reason while the icon is read", async () => {
    let iconArrives: (value: unknown) => void = () => {};
    fetchResourceIcon.mockReturnValue(
      new Promise((resolve) => {
        iconArrives = resolve;
      }),
    );
    let colourArrives: (value: unknown) => void = () => {};
    readIconPixels.mockReturnValue(
      new Promise((resolve) => {
        colourArrives = resolve;
      }),
    );
    await mount("brand");
    // Nothing chosen yet: that is the reason.
    expect(hook.busyReason).toBe(t.reasons.chooseApp);
    await run(() => hook.setTarget(`${CONNECTION}|1001`));
    // The app's name fills the empty name.
    expect(hook.name).toBe("Puzzle Quest");
    expect(hook.busyReason).toBe(t.reasons.fetchingIcon);
    await act(async () => iconArrives({ image: ICON }));
    expect(hook.icon).toEqual(ICON);
    expect(hook.busyReason).toBe(t.reasons.readingColour);
    expect(await submit()).toBeNull();
    expect(createDashboardFromTemplate).not.toHaveBeenCalled();

    await act(async () => colourArrives(pixels(255, 90, 31)));
    expect(hook.busyReason).toBeNull();
    expect(hook.accentState).toBe("fromIcon");
    expect(hook.accent).toMatch(/^#[0-9a-f]{6}$/);
    expect(await submit()).toBe("d2");
    expect(createDashboardFromTemplate).toHaveBeenCalledWith(WORKSPACE, {
      template: "brand",
      connectionId: CONNECTION,
      resourceId: "1001",
      name: "Puzzle Quest",
      accentColor: hook.accent,
      logoImageId: ICON.id,
    });
  });

  it("an icon request that never answers gives way to the theme accent after READ_TIMEOUT_MS", async () => {
    fetchResourceIcon.mockReturnValue(new Promise(() => {}));
    await mount("brand");
    vi.useFakeTimers();
    await run(() => hook.setTarget(`${CONNECTION}|1001`));
    expect(hook.iconState).toBe("loading");
    expect(hook.busyReason).toBe(t.reasons.fetchingIcon);
    await act(async () => {
      vi.advanceTimersByTime(READ_TIMEOUT_MS - 100);
    });
    expect(hook.busyReason).toBe(t.reasons.fetchingIcon);
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(hook.iconState).toBe("slow");
    expect(hook.accentState).toBe("theme");
    expect(hook.busyReason).toBeNull();
    vi.useRealTimers();
    await submit();
    expect(createDashboardFromTemplate).toHaveBeenCalledWith(
      WORKSPACE,
      expect.objectContaining({ accentColor: null, logoImageId: null }),
    );
  });

  it("a chosen accent between 3:1 and 4.5:1 is below AA, said and not blocked", async () => {
    await mount("brand");
    await run(() => hook.setTarget(`${CONNECTION}|1001`));
    await settle();
    // Mid grey on the dark surface: about 3.5:1.
    await run(() => hook.setAccent("#6b6b6b"));
    expect(hook.accentRatio).toBeGreaterThanOrEqual(3);
    expect(hook.accentRatio).toBeLessThan(4.5);
    expect(hook.accentState).toBe("chosen");
    expect(hook.accentBelowAa).toBe(true);
    expect(hook.busyReason).toBeNull();
    await run(() => hook.setAccent("#ffd166"));
    expect(hook.accentBelowAa).toBe(false);
  });

  it("an untouched accent sends no colour of its own: none read is the theme's", async () => {
    readIconPixels.mockResolvedValue(null);
    await mount("brand");
    await run(() => hook.setTarget(`${CONNECTION}|1001`));
    await settle();
    expect(hook.accentState).toBe("theme");
    // The field shows the theme's accent, but nothing is chosen.
    expect(hook.accent).toMatch(/^#[0-9a-f]{6}$/);
    await submit();
    expect(createDashboardFromTemplate).toHaveBeenCalledWith(
      WORKSPACE,
      expect.objectContaining({ accentColor: null }),
    );
  });

  it("an accent below the contrast limit is the ColorField's error", async () => {
    await mount("brand");
    await run(() => hook.setTarget(`${CONNECTION}|1001`));
    await settle();
    // Dark grey on the default theme's dark surface.
    await run(() => hook.setAccent("#262626"));
    expect(hook.accentState).toBe("tooLow");
    expect(hook.accentRatio).toBeLessThan(3);
    expect(hook.busyReason).toBe(t.reasons.tooLow);
    expect(await submit()).toBeNull();

    // A colour of one's own that reads well is sent as chosen.
    await run(() => hook.setAccent("#ffd166"));
    expect(hook.accentState).toBe("chosen");
    await submit();
    expect(createDashboardFromTemplate).toHaveBeenCalledWith(
      WORKSPACE,
      expect.objectContaining({ accentColor: "#ffd166" }),
    );
  });

  it("takes a typed accent only once it is six digits; until it names a colour, Create waits", async () => {
    await mount("brand");
    await run(() => hook.setTarget(`${CONNECTION}|1001`));
    await settle();
    const read = hook.accent;
    // Half typed: no colour, Create disabled with the reason.
    await run(() => hook.setAccentText("#ff", null));
    expect(hook.accentText).toBe("#ff");
    expect(hook.busyReason).toBe(t.reasons.accentInvalid);
    // "#fd1" names a colour, but is on its way to six digits: not taken.
    await run(() => hook.setAccentText("#fd1", "#ffdd11"));
    expect(hook.accent).toBe(read);
    expect(hook.busyReason).toBeNull();
    await run(() => hook.setAccentText("#fd1166", "#fd1166"));
    expect(hook.accent).toBe("#fd1166");
    expect(hook.accentState).toBe("chosen");
  });

  it("changing only the Start with choice is not dirty, typing a name is", async () => {
    await mount("blank");
    expect(hook.dirty).toBe(false);
    await run(() => hook.setChoice("overview"));
    await run(() => hook.setChoice("brand"));
    expect(hook.dirty).toBe(false);
    await run(() => hook.setName("Wall"));
    expect(hook.dirty).toBe(true);
    // Typed, then cleared: nothing is unsaved.
    await run(() => hook.setName("   "));
    expect(hook.dirty).toBe(false);
    await run(() => hook.setChoice("blank"));
    await run(() => hook.setFormat("4x3"));
    expect(hook.dirty).toBe(true);
    await run(() => hook.setFormat("16x9"));
    expect(hook.dirty).toBe(false);
    // Clean once created.
    await run(() => hook.setName("Wall"));
    await submit();
    expect(hook.dirty).toBe(false);
  });

  it("a blank name, empty after trimming, is the Name field's error; nothing is sent", async () => {
    await mount("blank");
    await run(() => hook.setName("    "));
    expect(await submit()).toBeNull();
    expect(hook.nameError).toBe(t.nameRequired);
    expect(createDashboard).not.toHaveBeenCalled();
    await run(() => hook.setName("x".repeat(101)));
    expect(await submit()).toBeNull();
    expect(hook.nameError).toBe(t.nameTooLong);
    // Typing clears it.
    await run(() => hook.setName("Wall"));
    expect(hook.nameError).toBeNull();
  });

  it("a template that no longer exists lands at the template choice, and the list is read again", async () => {
    await mount("brand");
    await run(() => hook.setTarget(`${CONNECTION}|1001`));
    await settle();
    createDashboardFromTemplate.mockRejectedValueOnce(
      new ApiError(404, "resource_not_found"),
    );
    expect(getDashboardTemplates).toHaveBeenCalledTimes(1);
    expect(await submit()).toBeNull();
    expect(hook.templateError).toBe(apiErrorsEn.apiErrors.resource_not_found);
    expect(hook.error).toBeNull();
    expect(hook.name).toBe("Puzzle Quest");
    await settle();
    expect(getDashboardTemplates).toHaveBeenCalledTimes(2);

    // Read again without it: no icon is being fetched any more.
    getDashboardTemplates.mockResolvedValueOnce(NO_SOURCES);
    createDashboardFromTemplate.mockRejectedValueOnce(
      new ApiError(404, "resource_not_found"),
    );
    await submit();
    await settle();
    expect(hook.iconState).toBe("idle");
    expect(hook.busyReason).toBe(t.reasons.chooseApp);
    // The sources are back.
    await act(async () => hook.retryTemplates());
    await settle();

    await run(() => hook.setChoice("overview"));
    createDashboardFromTemplate.mockRejectedValueOnce(
      new ApiError(409, "none_connected"),
    );
    await submit();
    expect(hook.templateError).toBe(apiErrorsEn.apiErrors.none_connected);
  });

  it("the templates that cannot be read land at the template choice, with a retry", async () => {
    getDashboardTemplates.mockRejectedValueOnce(
      new ApiError(500, "internal_error"),
    );
    await mount("overview");
    expect(hook.templates.state).toBe("failed");
    expect(hook.busyReason).toBe(t.reasons.loadFailed);
    await act(async () => hook.retryTemplates());
    await settle();
    expect(hook.templates.state).toBe("ready");
    expect(hook.busyReason).toBeNull();
  });

  it("any other failure is the banner's, and keeps every input", async () => {
    await mount("blank");
    await run(() => hook.setName("Wall"));
    await run(() => hook.setFormat("21x9"));
    createDashboard.mockRejectedValueOnce(new ApiError(500, "internal_error"));
    expect(await submit()).toBeNull();
    expect(hook.error).not.toBeNull();
    expect(hook.nameError).toBeNull();
    expect(hook.name).toBe("Wall");
    expect(hook.format).toBe("21x9");
    expect(hook.submitting).toBe(false);
    expect(hook.dirty).toBe(true);
    // And it sends again.
    expect(await submit()).toBe("d1");
    expect(hook.error).toBeNull();
  });

  it("a double click sends once", async () => {
    let answer: (value: unknown) => void = () => {};
    createDashboard.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await mount("blank");
    await run(() => hook.setName("Wall"));
    let first: Promise<string | null> = Promise.resolve(null);
    let second: Promise<string | null> = Promise.resolve(null);
    await act(async () => {
      first = hook.submit();
      second = hook.submit();
    });
    expect(hook.submitting).toBe(true);
    await act(async () => answer({ dashboard: { id: "d1" } }));
    expect(await first).toBe("d1");
    expect(await second).toBeNull();
    expect(createDashboard).toHaveBeenCalledTimes(1);
  });

  it("stays busy until the route changes; restored from the back/forward cache it offers the dashboard made, never a second create", async () => {
    await mount("blank");
    await run(() => hook.setName("Wall"));
    expect(await submit()).toBe("d1");
    // The navigation runs: still busy, a second create does nothing.
    expect(hook.submitting).toBe(true);
    expect(await submit()).toBeNull();
    expect(createDashboard).toHaveBeenCalledTimes(1);
    // Back from the Studio into a page the browser kept: released.
    await act(async () => {
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
    });
    expect(hook.submitting).toBe(false);
    expect(hook.created).toEqual({ id: "d1", name: "Wall" });
    expect(hook.dirty).toBe(false);
    // The same input never makes a second dashboard.
    expect(await submit()).toBeNull();
    await run(() => hook.setName("Wall two"));
    expect(hook.dirty).toBe(false);
    expect(await submit()).toBeNull();
    expect(createDashboard).toHaveBeenCalledTimes(1);
  });

  it("after NAVIGATION_GIVE_UP_MS it offers the dashboard made, never a second create", async () => {
    await mount("blank");
    vi.useFakeTimers();
    await run(() => hook.setName("Wall"));
    await act(async () => {
      await hook.submit();
    });
    expect(hook.submitting).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(NAVIGATION_GIVE_UP_MS - 100);
    });
    expect(hook.submitting).toBe(true);
    expect(hook.created).toEqual({ id: "d1", name: "Wall" });
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(hook.submitting).toBe(false);
    expect(hook.dirty).toBe(false);
    await act(async () => {
      expect(await hook.submit()).toBeNull();
    });
    expect(createDashboard).toHaveBeenCalledTimes(1);
  });
});
