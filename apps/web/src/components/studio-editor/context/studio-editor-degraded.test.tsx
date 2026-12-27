// @vitest-environment jsdom
import type { Dashboard } from "@netrics/contracts";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { studioEn } from "@/messages/studio/en";

import { StudioEditor } from "../studio-editor";
import { type StudioLoad } from "./studio-load";

/*
 * `(editor)/page.tsx`'s editor with every degradable read null (spec
 * "States", Review Focus 5): it renders, the Project field says its list
 * failed, and Show on screens is still offered.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio.states;
const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

beforeEach(() => {
  // The editor's own browser reads (models, tables, products) find nothing.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 503 })),
  );
  // The frame's layout by the window (StageFrame): a 1,280 px laptop.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= 1280,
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

const dashboard: Dashboard = {
  id: ID(4),
  name: "Sales",
  projectId: ID(7),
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
} as Dashboard;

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
  degradable: { projects: null, devices: null, convertible: null, goals: null },
  storeUpdate: null,
};

describe("the Studio with its degradable lists failed", () => {
  it("the editor renders and the control shows its load error", async () => {
    ({ unmount } = await mountI18n(
      <StudioEditor dashboard={dashboard} load={load} />,
    ));
    const bar = document.querySelector('[data-testid="studio-bar"]');
    expect(bar?.querySelector("h1")?.textContent).toBe("Sales");
    const inspector = document.querySelector(
      '[data-testid="studio-inspector"]',
    );
    // The Project field is on the inspector's Dashboard tab (Task 13).
    const dashboardTab = [
      ...(inspector?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []),
    ].find((tab) => tab.textContent === studioEn.studio.inspector.dashboard);
    await act(async () => dashboardTab?.click());
    expect(inspector?.textContent).toContain(t.projectsFailed);
    const show = [...(bar?.querySelectorAll("button") ?? [])].find(
      (button) => button.textContent === studioEn.studio.editor.showOnTvs,
    );
    expect(show).toBeDefined();
    await act(async () => {});
  });
});
