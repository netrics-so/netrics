import { describe, expect, it } from "vitest";

import type {
  Dashboard,
  DashboardListResponse,
  Device,
} from "@netrics/contracts";
import { BUILTIN_THEMES } from "@netrics/domain";

import { webTranslator } from "@/lib/i18n/catalogs";

import { screenRows, withRevoked, type ScreenRow } from "./screen-rows";

const NOW = Date.parse("2026-10-04T12:00:00Z");
const minutesAgo = (minutes: number) =>
  new Date(NOW - minutes * 60_000).toISOString();

const LOBBY = "00000000-0000-4000-8000-000000000001";
const GONE = "00000000-0000-4000-8000-000000000002";

function device(overrides: Partial<Device>): Device {
  return {
    id: "d1",
    name: "Lobby TV",
    dashboardId: LOBBY,
    rotation: 0,
    displayMode: "screen",
    screen: null,
    platform: "tvos",
    createdAt: minutesAgo(10_000),
    lastSeenAt: minutesAgo(1),
    revokedAt: null,
    heartbeat: null,
    scope: null,
    ...overrides,
  };
}

const COUNTRY = {
  id: "country",
  name: "Country",
  type: "string" as const,
  mode: "values" as const,
  mappings: [{ modelId: "m", dimensionId: "country" }],
  defaultValue: null,
};

const SUMMARY = {
  id: LOBBY,
  name: "Lobby",
  projectId: null,
  version: 1,
  tileCount: 0,
  slideCount: 1,
  widgetCount: 1,
  updatedAt: minutesAgo(5),
  theme: { builtin: "netrics_dark", id: null, name: "netrics Dark" },
  accent: BUILTIN_THEMES.netrics_dark.tokens.accent,
  primaryFormat: "16x9",
  screenCount: 1,
  archivedAt: null,
  preview: {
    background: BUILTIN_THEMES.netrics_dark.tokens.background,
    surface: BUILTIN_THEMES.netrics_dark.tokens.surface,
    border: BUILTIN_THEMES.netrics_dark.tokens.border,
    widgets: [{ type: "metric", x: 0, y: 0, w: 6, h: 4 }],
  },
} as DashboardListResponse["dashboards"][number];

const FULL = {
  id: LOBBY,
  name: "Lobby",
  settings: {
    themeBuiltin: "netrics_dark",
    themeId: null,
    accentColor: null,
    dataFilters: [COUNTRY],
  },
  primaryFormat: "16x9",
  slides: [
    {
      id: "s1",
      position: 0,
      enabled: true,
      widgets: [{ id: "w", type: "metric", x: 0, y: 0, w: 6, h: 4 }],
    },
  ],
} as unknown as Dashboard;

function rows(devices: Device[], locale: "en" | "de" = "en") {
  return screenRows({
    devices,
    dashboards: [SUMMARY],
    shown: new Map([[LOBBY, FULL]]),
    themes: new Map(),
    now: NOW,
    t: {
      screens: webTranslator(locale, "screens"),
      devices: webTranslator(locale, "devices"),
    },
  });
}

describe("screenRows", () => {
  it("gives each screen its state, dashboard, platform, app and display", () => {
    const [lobby] = rows([
      device({
        heartbeat: {
          at: minutesAgo(1),
          appVersion: "tvos 1.4.2",
          uptimeSeconds: 100,
          lastError: null,
        },
        screen: {
          width: 3840,
          height: 2160,
          scale: 2,
          format: "16x9",
          mode: "screen",
        },
        rotation: 90,
      }),
    ]);
    expect(lobby).toMatchObject({
      id: "d1",
      name: "Lobby TV",
      platform: "Apple TV",
      state: "online",
      dashboard: { id: LOBBY, name: "Lobby" },
      app: "tvOS 1.4.2",
      display: "3840 × 2160 · 16:9 · Portrait 90°",
      filters: [COUNTRY],
    });
    expect(lobby!.drawing?.stubs).toHaveLength(1);
    expect(lobby!.device.id).toBe("d1");
  });

  it("leaves out what a screen has not reported", () => {
    const [bare] = rows([
      device({ platform: null, dashboardId: null, lastSeenAt: null }),
    ]);
    expect(bare).toMatchObject({
      platform: null,
      state: "offline",
      dashboard: null,
      app: null,
      display: null,
      drawing: null,
      filters: [],
    });
    // The display without a format: size only; landscape is not said.
    const [sized] = rows([
      device({
        screen: { width: 1920, height: 1080, scale: 1, mode: "screen" },
      }),
    ]);
    expect(sized!.display).toBe("1920 × 1080");
  });

  it("speaks German", () => {
    const [ipad] = rows(
      [
        device({
          platform: "ipados",
          lastSeenAt: minutesAgo(90),
          rotation: 0,
        }),
      ],
      "de",
    );
    expect(ipad).toMatchObject({ platform: "iPad", state: "away" });
  });

  it("does not throw for a screen whose dashboard is not in the list (Review Focus 3)", () => {
    const [orphan] = rows([device({ dashboardId: GONE })]);
    expect(orphan).toMatchObject({
      dashboard: null,
      drawing: null,
      filters: [],
    });
  });

  it("sorts by name in the reader's language, numbers in order", () => {
    const sorted = rows([
      device({ id: "a", name: "Screen 10" }),
      device({ id: "b", name: "screen 2" }),
      device({ id: "c", name: "Ärzte" }),
    ]).map((row) => row.name);
    expect(sorted).toEqual(["Ärzte", "screen 2", "Screen 10"]);
  });
});

describe("withRevoked (#835)", () => {
  const given = rows([
    device({ id: "a", name: "A" }),
    device({ id: "b", name: "B", lastSeenAt: minutesAgo(60) }),
    device({ id: "c", name: "C", revokedAt: minutesAgo(600) }),
  ]);

  it("shows a screen revoked here as revoked before the data reloads", () => {
    const shown = withRevoked(given, new Set(["a", "c"]), NOW);
    expect(shown[0]).toMatchObject({
      state: "revoked",
      revokedAt: new Date(NOW).toISOString(),
      device: { revokedAt: new Date(NOW).toISOString() },
    });
    expect(shown[1]).toBe(given[1]);
    // Already revoked in the page's data: kept as it was.
    expect(shown[2]).toBe(given[2]);
  });

  it("is the same list when nothing was revoked here", () => {
    expect(withRevoked(given, new Set(), NOW)).toBe(given);
  });

  it("keeps the row's other facts", () => {
    const [a] = withRevoked(given, new Set(["a"]), NOW) as [ScreenRow];
    expect(a.name).toBe("A");
    expect(a.dashboard).toEqual(given[0]!.dashboard);
  });
});
