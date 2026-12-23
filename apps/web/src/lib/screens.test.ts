import { describe, expect, it } from "vitest";

import type {
  Dashboard,
  DashboardListResponse,
  Device,
  WorkspaceTheme,
} from "@netrics/contracts";
import {
  BUILTIN_THEMES,
  SCREEN_FORMATS,
  type ScreenFormat,
} from "@netrics/domain";

import {
  assignedDashboardIds,
  assignmentChanges,
  restricts,
  scopeLimits,
  scopeSummary,
  screenState,
  slideStubs,
} from "./screens";

const NOW = Date.parse("2026-10-04T12:00:00Z");
const minutesAgo = (minutes: number) =>
  new Date(NOW - minutes * 60_000).toISOString();

function widget(
  type: string,
  x: number,
  y: number,
  w: number,
  h: number,
): Dashboard["slides"][number]["widgets"][number] {
  return { id: `${type}-${x}-${y}`, type, x, y, w, h } as never;
}

const SLIDE_WIDGETS = [
  widget("metric", 0, 0, 3, 3),
  widget("text", 6, 4, 6, 4),
  widget("line", 3, 0, 3, 2),
  widget("bar", 0, 3, 2, 2),
];

function dashboard(overrides: Partial<Dashboard> = {}): Dashboard {
  return {
    id: "00000000-0000-4000-8000-000000000010",
    name: "Lobby",
    settings: {
      themeBuiltin: "netrics_dark",
      themeId: null,
      accentColor: null,
    },
    primaryFormat: "16x9",
    slides: [
      {
        id: "s2",
        position: 1,
        enabled: true,
        widgets: [widget("metric", 0, 0, 12, 8)],
      },
      { id: "s0", position: 0, enabled: false, widgets: [] },
      { id: "s1", position: 0.5, enabled: true, widgets: SLIDE_WIDGETS },
    ],
    ...overrides,
  } as Dashboard;
}

type Summary = DashboardListResponse["dashboards"][number];

/**
 * The list's entry for `full`, as the server writes it
 * (apps/server/src/dashboards/summaries.ts): the theme's colours, the
 * accent (the dashboard's own, else the theme's) and the widgets of the
 * first enabled slide.
 */
function summaryOf(full: Dashboard, theme: WorkspaceTheme | null): Summary {
  const tokens =
    full.settings.themeId && theme
      ? theme.tokens
      : BUILTIN_THEMES[
          (full.settings.themeBuiltin ??
            "netrics_dark") as keyof typeof BUILTIN_THEMES
        ].tokens;
  const first = full.slides
    .filter((slide) => slide.enabled)
    .toSorted((a, b) => a.position - b.position)[0];
  return {
    id: full.id,
    name: full.name,
    projectId: null,
    version: 1,
    tileCount: 0,
    slideCount: full.slides.length,
    widgetCount: 0,
    updatedAt: minutesAgo(5),
    theme: { builtin: null, id: null, name: "x" },
    accent: full.settings.accentColor ?? tokens.accent,
    primaryFormat: full.primaryFormat,
    screenCount: 0,
    archivedAt: null,
    preview: {
      background: tokens.background,
      surface: tokens.surface,
      border: tokens.border,
      widgets: (first?.widgets ?? []).map(({ type, x, y, w, h }) => ({
        type,
        x,
        y,
        w,
        h,
      })),
    },
  } as Summary;
}

const BRAND: WorkspaceTheme = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Brand",
  base: "netrics_dark",
  tokens: { ...BUILTIN_THEMES.netrics_dark.tokens, background: "#123456" },
  version: 1,
  warnings: [],
  createdAt: minutesAgo(100),
  updatedAt: minutesAgo(100),
};

describe("screenState", () => {
  const device = (
    overrides: Partial<Device>,
  ): Pick<Device, "platform" | "lastSeenAt" | "revokedAt" | "heartbeat"> => ({
    platform: "tvos",
    lastSeenAt: minutesAgo(1),
    revokedAt: null,
    heartbeat: null,
    ...overrides,
  });

  it("is online for a TV seen within 15 minutes", () => {
    expect(screenState(device({}), NOW)).toBe("online");
    expect(screenState(device({ lastSeenAt: minutesAgo(15) }), NOW)).toBe(
      "online",
    );
  });

  it("is offline for a TV silent past the limit, or never seen", () => {
    expect(screenState(device({ lastSeenAt: minutesAgo(16) }), NOW)).toBe(
      "offline",
    );
    expect(screenState(device({ lastSeenAt: null }), NOW)).toBe("offline");
    expect(
      screenState(device({ platform: "web", lastSeenAt: minutesAgo(60) }), NOW),
    ).toBe("offline");
  });

  it("is away for an iPad or iPhone that is not open now (#406)", () => {
    expect(
      screenState(
        device({ platform: "ipados", lastSeenAt: minutesAgo(60) }),
        NOW,
      ),
    ).toBe("away");
    expect(
      screenState(device({ platform: "ios", lastSeenAt: null }), NOW),
    ).toBe("away");
    expect(screenState(device({ platform: "ios" }), NOW)).toBe("online");
    // Before #406 a handheld said so only in its app version.
    expect(
      screenState(
        device({
          platform: null,
          lastSeenAt: minutesAgo(60),
          heartbeat: {
            at: minutesAgo(60),
            appVersion: "ipados 1.2.0",
            uptimeSeconds: 10,
            lastError: null,
          },
        }),
        NOW,
      ),
    ).toBe("away");
  });

  it("is revoked once revoked, whatever it last said", () => {
    expect(screenState(device({ revokedAt: minutesAgo(1) }), NOW)).toBe(
      "revoked",
    );
    expect(
      screenState(
        device({ platform: "ios", revokedAt: minutesAgo(1), lastSeenAt: null }),
        NOW,
      ),
    ).toBe("revoked");
  });
});

describe("slideStubs", () => {
  it("draws the first enabled slide's widgets on the 12×8 grid in percent", () => {
    const drawing = slideStubs(dashboard());
    expect(drawing?.aspectRatio).toBe(1920 / 1080);
    expect(drawing?.stubs).toEqual([
      { left: 0, top: 0, width: 25, height: 37.5, kind: "plain" },
      { left: 50, top: 50, width: 50, height: 50, kind: "text", quiet: true },
      { left: 25, top: 0, width: 25, height: 25, kind: "chart" },
      { left: 0, top: 37.5, width: 16.667, height: 25, kind: "bars" },
    ]);
    expect(drawing?.colors).toEqual({
      background: BUILTIN_THEMES.netrics_dark.tokens.background,
      surface: BUILTIN_THEMES.netrics_dark.tokens.surface,
      border: BUILTIN_THEMES.netrics_dark.tokens.border,
      accent: BUILTIN_THEMES.netrics_dark.tokens.accent,
    });
  });

  it("is the same drawing from the list's preview and from the full dashboard, in every format", () => {
    for (const format of Object.keys(SCREEN_FORMATS) as ScreenFormat[]) {
      const full = dashboard({ primaryFormat: format });
      const drawing = slideStubs(full);
      expect(slideStubs(summaryOf(full, null)), format).toEqual(drawing);
      const { width, height } = SCREEN_FORMATS[format].reference;
      expect(drawing?.aspectRatio, format).toBe(width / height);
    }
  });

  it("is the same drawing in a custom theme and with the dashboard's own accent", () => {
    const branded = dashboard({
      settings: {
        ...dashboard().settings,
        themeBuiltin: null,
        themeId: BRAND.id,
        accentColor: "#FF5A1F",
      },
    });
    const drawing = slideStubs(branded, BRAND);
    expect(drawing?.colors.background).toBe("#123456");
    expect(drawing?.colors.accent).toBe("#ff5a1f");
    expect(slideStubs(summaryOf(branded, BRAND))?.colors.background).toBe(
      "#123456",
    );
    // A light built-in.
    const light = dashboard({
      settings: { ...dashboard().settings, themeBuiltin: "light" },
    });
    expect(slideStubs(light)).toEqual(slideStubs(summaryOf(light, null)));
    expect(slideStubs(light)?.colors.background).toBe(
      BUILTIN_THEMES.light.tokens.background,
    );
  });

  it("falls back to the built-in when the custom theme is not given (as the server does)", () => {
    const missing = dashboard({
      settings: {
        ...dashboard().settings,
        themeBuiltin: "light",
        themeId: BRAND.id,
      },
    });
    expect(slideStubs(missing)?.colors.background).toBe(
      BUILTIN_THEMES.light.tokens.background,
    );
  });

  it("is null without a slide, and an empty slide without an enabled one", () => {
    expect(slideStubs(dashboard({ slides: [] }))).toBeNull();
    expect(slideStubs(summaryOf(dashboard({ slides: [] }), null))).toBeNull();
    const off = dashboard({
      slides: dashboard().slides.map((slide) => ({
        ...slide,
        enabled: false,
      })),
    });
    expect(slideStubs(off)?.stubs).toEqual([]);
    expect(slideStubs(summaryOf(off, null))).toEqual(slideStubs(off));
  });
});

describe("assignedDashboardIds", () => {
  it("lists each shown dashboard once, ignoring revoked screens", () => {
    expect(
      assignedDashboardIds([
        { dashboardId: "a", revokedAt: null },
        { dashboardId: "a", revokedAt: null },
        { dashboardId: null, revokedAt: null },
        { dashboardId: "b", revokedAt: minutesAgo(5) },
        { dashboardId: "c", revokedAt: null },
      ]),
    ).toEqual(["a", "c"]);
  });
});

describe("scopeSummary", () => {
  const words = { true: "Yes", false: "No", missing: "—" };
  it("names each scoped filter with its values or range", () => {
    expect(
      scopeSummary(
        [
          { id: "country", name: "Country" },
          { id: "day", name: "Date" },
        ],
        {
          dashboardId: "d",
          values: {
            country: { kind: "values", values: ["DE", "FR", null] },
            day: { kind: "range", from: "2026-01-01", to: null },
          },
        },
        words,
      ),
    ).toBe("Country: DE, FR, — · Date: 2026-01-01 – …");
  });
  it("keeps a filter the dashboard no longer has and reads no scope as null", () => {
    expect(
      scopeSummary(
        [],
        {
          dashboardId: "d",
          values: { paid: { kind: "values", values: [true] } },
        },
        words,
      ),
    ).toBe("paid: Yes");
    expect(scopeSummary([], null, words)).toBeNull();
  });
});

describe("restricts", () => {
  it("is false for nothing, an empty list and an open range", () => {
    expect(restricts(null)).toBe(false);
    expect(restricts({ kind: "values", values: [] })).toBe(false);
    expect(restricts({ kind: "range", from: null, to: null })).toBe(false);
  });

  it("is true for a value, or a range with a start or an end", () => {
    expect(restricts({ kind: "values", values: [null] })).toBe(true);
    expect(restricts({ kind: "range", from: 1, to: null })).toBe(true);
    expect(restricts({ kind: "range", from: null, to: "2026-01-01" })).toBe(
      true,
    );
  });
});

describe("assignmentChanges", () => {
  const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const SCOPE: Device["scope"] = {
    dashboardId: ID(2),
    values: { country: { kind: "values", values: ["DE"] } },
  };

  // The cases of studio-editor.test.tsx ("show on TVs"), which stays.
  it("assigns checked TVs and unassigns unchecked ones", () => {
    const devices = [
      { id: "a", dashboardId: ID(1) },
      { id: "b", dashboardId: ID(2) },
      { id: "c", dashboardId: null },
    ];
    expect(assignmentChanges(devices, ID(1), new Set(["b", "c"]))).toEqual([
      { deviceId: "a", dashboardId: null },
      { deviceId: "b", dashboardId: ID(1) },
      { deviceId: "c", dashboardId: ID(1) },
    ]);
    expect(assignmentChanges(devices, ID(1), new Set(["a"]))).toEqual([]);
  });

  it("a device without a scope key is an unscoped one", () => {
    const [change] = assignmentChanges(
      [{ id: "a", dashboardId: ID(2) }],
      ID(1),
      new Set(["a"]),
    );
    expect(change).toEqual({ deviceId: "a", dashboardId: ID(1) });
    expect(change).not.toHaveProperty("scope");
  });

  it("a scoped screen that is ticked carries scope null", () => {
    expect(
      assignmentChanges(
        [{ id: "a", dashboardId: ID(2), scope: SCOPE }],
        ID(1),
        new Set(["a"]),
      ),
    ).toEqual([{ deviceId: "a", dashboardId: ID(1), scope: null }]);
  });

  it("a scoped screen that is unticked carries scope null and dashboardId null", () => {
    expect(
      assignmentChanges(
        [{ id: "a", dashboardId: ID(2), scope: SCOPE }],
        ID(2),
        new Set(),
      ),
    ).toEqual([{ deviceId: "a", dashboardId: null, scope: null }]);
  });

  it("an unscoped screen has no scope key", () => {
    const changes = assignmentChanges(
      [
        { id: "a", dashboardId: ID(2), scope: null },
        { id: "b", dashboardId: ID(1), scope: null },
      ],
      ID(1),
      new Set(["a"]),
    );
    expect(changes).toEqual([
      { deviceId: "a", dashboardId: ID(1) },
      { deviceId: "b", dashboardId: null },
    ]);
    for (const change of changes) expect(change).not.toHaveProperty("scope");
  });

  it("a scoped screen that does not change is not in the list", () => {
    expect(
      assignmentChanges(
        [
          {
            id: "a",
            dashboardId: ID(1),
            scope: { ...SCOPE!, dashboardId: ID(1) },
          },
          { id: "b", dashboardId: ID(2), scope: SCOPE },
        ],
        ID(1),
        new Set(["a"]),
      ),
    ).toEqual([]);
  });
});

describe("scopeLimits", () => {
  const words = { true: "Yes", false: "No", missing: "(none)" };
  it("names what a scope keeps, values only, filters apart", () => {
    expect(scopeLimits(null, words)).toBeNull();
    expect(
      scopeLimits(
        {
          dashboardId: "d",
          values: {
            country: { kind: "values", values: ["DE", "FR"] },
            day: { kind: "range", from: "2026-01-01", to: null },
            paid: { kind: "values", values: [true, null] },
          },
        },
        words,
      ),
    ).toBe("DE, FR · 2026-01-01 – … · Yes, (none)");
  });
});

// From the Studio's studio-editor.test.tsx (web UI redesign, stage 5,
// Task 3), unchanged: it tests @/lib/screens.
describe("show on TVs", () => {
  const ID = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  it("assigns checked TVs and unassigns unchecked ones", () => {
    const devices = [
      { id: "a", dashboardId: ID(1) },
      { id: "b", dashboardId: ID(2) },
      { id: "c", dashboardId: null },
    ];
    expect(assignmentChanges(devices, ID(1), new Set(["b", "c"]))).toEqual([
      { deviceId: "a", dashboardId: null },
      { deviceId: "b", dashboardId: ID(1) },
      { deviceId: "c", dashboardId: ID(1) },
    ]);
    expect(assignmentChanges(devices, ID(1), new Set(["a"]))).toEqual([]);
  });
});
