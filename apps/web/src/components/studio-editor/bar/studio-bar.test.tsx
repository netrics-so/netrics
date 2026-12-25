// @vitest-environment jsdom
import type { Dashboard } from "@netrics/contracts";
import { StageFrame } from "@netrics/ui/components/stage-frame";
import { act, createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import {
  StudioProvider,
  type StudioContextValue,
} from "../context/studio-context";
import {
  StudioModelProvider,
  type StudioModelValue,
} from "../context/studio-model";
import type { UnsavedChip } from "../session/use-unsaved-work";
import { StudioEditor, type StudioLoad } from "../studio-editor";
import { StudioBar } from "./studio-bar";

// The Studio's top bar (web UI redesign, stage 5, Task 8; spec "The top
// bar"): Save's reasons, Undo and Redo, the name as the page's h1, Show on
// screens by role, and the frame inert while a save runs (#9).

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
const api = vi.hoisted(() => ({ saveDashboard: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** The window's width the frame and the bar read (matchMedia). */
let windowWidth = 1280;

beforeEach(() => {
  windowWidth = 1280;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 503 })),
  );
  // A 1,280 px laptop for the frame's layout.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= windowWidth,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const LONG = "Q".repeat(100);

type Bar = {
  chip?: UnsavedChip;
  dirty?: boolean;
  saving?: boolean;
  waiting?: boolean;
  past?: number;
  future?: number;
  manageDevices?: boolean;
  name?: string;
  liveScreens?: string[] | null;
  /** The Studio's devices read failed (with devices:manage). */
  devicesFailed?: boolean;
};

/** The bar in a frame, on contexts made for the case. */
async function mountBar({
  chip = "saved",
  dirty = false,
  saving = false,
  waiting = false,
  past = 0,
  future = 0,
  manageDevices = true,
  name = "Sales",
  liveScreens = null,
  devicesFailed = false,
}: Bar = {}) {
  const retryDevices = vi.fn();
  const studio = {
    workspaceId: ID(3),
    dashboardId: ID(4),
    can: { manageDevices, createGoals: true, publishData: true },
    catalogs: {
      storeUpdate: null,
      devices: {
        value: devicesFailed ? null : [],
        loadError: devicesFailed ? "Screens could not be loaded." : null,
        retry: retryDevices,
      },
    },
  } as unknown as StudioContextValue;
  const model = {
    state: { past: Array(past).fill({}), future: Array(future).fill({}) },
    draft: { name },
    savedSlides: [],
    liveScreens,
    session: { saving, waiting, save: vi.fn(), discard: vi.fn() },
    heading: createRef(),
    format: { selectTarget: vi.fn() },
    dispatch: vi.fn(),
    dirty,
    setPlaying: vi.fn(),
    setAssigning: vi.fn(),
    slide: { id: ID(5) },
    railCollapsed: false,
    setRailCollapsed: vi.fn(),
    inspectorCollapsed: false,
    setInspectorCollapsed: vi.fn(),
  } as unknown as StudioModelValue;
  const keep = () => {};
  ({ unmount } = await mountI18n(
    <StudioProvider value={studio}>
      <StudioModelProvider value={model}>
        <StageFrame
          bar={<StudioBar chip={chip} />}
          rail={null}
          stage={null}
          inspector={null}
          railLabel="Slides"
          stageLabel="Slide"
          inspectorLabel="Inspector"
          railCollapsed={false}
          onRailCollapsedChange={keep}
          inspectorCollapsed={false}
          onInspectorCollapsedChange={keep}
          inspectorWidth={352}
          onInspectorWidthChange={keep}
          inspectorWidthLimits={[304, 480]}
          sheet="peek"
          onSheetChange={keep}
          sheetTitle=""
          labels={{
            divider: "d",
            sheetHandle: "h",
            sheetExpand: "e",
            sheetCollapse: "c",
          }}
        />
      </StudioModelProvider>
    </StudioProvider>,
  ));
  return Object.assign(model, { retryDevices });
}

const bar = () =>
  document.querySelector<HTMLElement>('[data-testid="studio-bar"]')!;
const button = (name: string) =>
  [...bar().querySelectorAll<HTMLElement>("button")].find(
    (entry) =>
      entry.getAttribute("aria-label") === name ||
      entry.textContent?.trim() === name,
  )!;
/** A control's reason: the text its aria-describedby names. */
const reason = (control: HTMLElement) =>
  (control.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join("")
    .trim();

describe("the Studio's bar", () => {
  it("Save's reason for clean, saving, pending and offline", async () => {
    await mountBar();
    const save = button("Save");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(reason(save)).toBe("No changes to save.");
    await unmount!();
    await mountBar({ dirty: true, chip: "saving", saving: true });
    expect(reason(button("Save"))).toBe("Saving…");
    await unmount!();
    await mountBar({ dirty: true, chip: "unsaved", waiting: true });
    expect(reason(button("Save"))).toBe("Waiting for a check to finish.");
    await unmount!();
    await mountBar({ dirty: true, chip: "offline" });
    expect(reason(button("Save"))).toBe(
      "You are offline. Your changes stay here until you save.",
    );
    await unmount!();
    // Dirty, online, nothing running: Save saves.
    const model = await mountBar({ dirty: true, chip: "unsaved" });
    const save2 = button("Save");
    expect(save2.hasAttribute("aria-disabled")).toBe(false);
    await act(async () => save2.click());
    expect(model.session.save).toHaveBeenCalledOnce();
  });

  it("Undo and Redo disabled without a reason when the history is empty", async () => {
    await mountBar();
    for (const name of ["Undo", "Redo"]) {
      const control = button(name);
      expect(control.hasAttribute("disabled")).toBe(true);
      expect(control.getAttribute("aria-describedby")).toBeNull();
    }
    await unmount!();
    await mountBar({ past: 1, future: 1, dirty: true, chip: "unsaved" });
    expect(button("Undo").hasAttribute("disabled")).toBe(false);
    expect(button("Redo").hasAttribute("disabled")).toBe(false);
    await unmount!();
    // While saving: disabled with the reason.
    await mountBar({ past: 1, saving: true, chip: "saving" });
    expect(reason(button("Undo"))).toBe("Saving…");
  });

  it("the name is the h1 inside the package's Truncate", async () => {
    await mountBar({ name: LONG });
    const headings = document.querySelectorAll("h1");
    expect(headings).toHaveLength(1);
    const heading = headings[0]!;
    expect(heading.closest('[data-testid="studio-bar"]')).not.toBeNull();
    expect(heading.getAttribute("tabindex")).toBe("-1");
    const truncate = heading.querySelector('[data-slot="truncate"]');
    expect(truncate?.textContent).toBe(LONG);
    // No title of its own: the package's Truncate sets one when cut.
    expect(bar().querySelectorAll("[title]")).toHaveLength(0);
  });

  it("without devices:manage Show on screens is disabled with its reason", async () => {
    await mountBar({ manageDevices: false });
    const show = button("Show on screens");
    expect(show.getAttribute("aria-disabled")).toBe("true");
    expect(reason(show)).toBe("Your role cannot choose screens.");
  });

  it("a failed devices read says the screens are unknown, with Try again", async () => {
    // Not just absent: no count and no live chip could read as "on no
    // screen" (Task 19, the old dialog's load error).
    const model = await mountBar({ devicesFailed: true });
    const unknown = [
      ...bar().querySelectorAll('[data-slot="status-chip"]'),
    ].find((chip) => chip.textContent?.startsWith("Screens unknown"));
    expect(unknown?.getAttribute("data-tone")).toBe("warning");
    expect(unknown?.textContent).toContain("Screens could not be loaded.");
    await act(async () => button("Try again").click());
    expect(model.retryDevices).toHaveBeenCalledOnce();
    await unmount!();
    // Read: no such line.
    await mountBar({ liveScreens: [] });
    expect(bar().textContent).not.toContain("Screens unknown");
    expect(button("Try again")).toBeUndefined();
  });

  it("says the state in a polite chip", async () => {
    await mountBar({ dirty: true, chip: "unsaved" });
    const chip = bar().querySelector('[data-slot="status-chip"]')!;
    expect(chip.getAttribute("aria-live")).toBe("polite");
    expect(chip.textContent).toBe("Unsaved changes");
    expect(chip.getAttribute("data-tone")).toBe("warning");
  });
});

describe("while saving (#9)", () => {
  const dashboard = {
    id: ID(4),
    name: "Sales",
    projectId: null,
    version: 1,
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    archivedAt: null,
    settings: {
      showHeader: true,
      autoAdvance: true,
      defaultSlideSeconds: 20,
      transition: "fade",
      themeBuiltin: "netrics_dark",
      themeId: null,
      accentColor: null,
      logoImageId: null,
    },
    primaryFormat: "16x9",
    slides: [
      {
        id: ID(5),
        position: 0,
        name: null,
        durationSeconds: null,
        enabled: true,
        background: null,
        logoImageId: null,
        scope: {},
        widgets: [],
        layouts: [],
        formatWarnings: [],
      },
    ],
    tiles: [],
  } as unknown as Dashboard;
  const load: StudioLoad = {
    workspaceId: ID(3),
    timeZone: "UTC",
    activeProjectId: null,
    can: { manageDevices: true, createGoals: true, publishData: true },
    metrics: [],
    connections: {},
    themes: { builtins: [], custom: [] },
    images: [],
    displayCurrency: "EUR",
    degradable: { projects: [], devices: [], convertible: [], goals: [] },
    storeUpdate: null,
  };

  it("while saving, the rail, stage and inspector are inert and the bar is not", async () => {
    api.saveDashboard.mockReturnValue(new Promise(() => {}));
    ({ unmount } = await mountI18n(
      <StudioEditor dashboard={dashboard} load={load} />,
    ));
    const regions = () =>
      ["stage-frame-rail", "stage-frame-stage", "stage-frame-inspector"].map(
        (slot) => document.querySelector(`[data-slot="${slot}"]`)!,
      );
    expect(regions().map((region) => region.hasAttribute("inert"))).toEqual([
      false,
      false,
      false,
    ]);
    // A change, then Save by its key.
    const add = document.querySelector<HTMLButtonElement>(
      '[data-testid="studio-rail"] button[aria-label="Add slide"]',
    )!;
    await act(async () => add.click());
    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "s",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(api.saveDashboard).toHaveBeenCalledOnce();
    expect(regions().map((region) => region.hasAttribute("inert"))).toEqual([
      true,
      true,
      true,
    ]);
    const frameBar = document.querySelector('[data-slot="stage-frame-bar"]')!;
    expect(frameBar.closest("[inert]")).toBeNull();
    expect(
      frameBar.querySelector('[data-slot="status-chip"]')?.textContent,
    ).toBe("Saving…");
  });
});

describe("the live line in More (review B-I1)", () => {
  async function moreItems() {
    const more = [...bar().querySelectorAll("button")].find(
      (button) => button.getAttribute("aria-label") === "More",
    )!;
    await act(async () => {
      more.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
      );
      more.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      more.click();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    return [...document.querySelectorAll('[role="menuitem"]')].map(
      (item) => item.textContent,
    );
  }

  it("is More's first item at 1,100 px, where the bar has no live chip", async () => {
    windowWidth = 1100;
    await mountBar({ liveScreens: ["Lobby", "Front desk"] });
    const items = await moreItems();
    expect(items[0]).toBe("Live on Lobby and Front desk");
    // Play and Show on screens stay in the bar from 1,020 px.
    expect(items).not.toContain("Play");
  });

  it("is not in More from 1,280 px, where the chip shows it", async () => {
    await mountBar({ liveScreens: ["Lobby"] });
    const items = await moreItems();
    expect(items.some((item) => item?.startsWith("Live on"))).toBe(false);
  });
});
