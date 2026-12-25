import { describe, expect, it } from "vitest";
import type { Dashboard, DashboardWidget } from "@netrics/contracts";
import { BUILTIN_THEMES } from "@netrics/domain";
import { initialStudioState, type StudioSlide } from "@/lib/studio-document";
import {
  DashboardSettingsPanel,
  accentHint,
  themeChoice,
} from "./dashboard-settings";
import { renderI18n } from "@/lib/i18n/test-render";

// The dashboard's settings in the inspector's Dashboard tab (web UI
// redesign, stage 5: Task 3's cases of studio-editor.test.tsx, unchanged,
// and the theme and accent logic; moved here from inspector.test.tsx by
// Task 13). Rewritten with the Dashboard tab (Task 18).

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const dark = BUILTIN_THEMES.netrics_dark.tokens;

const noop = () => undefined;

const textWidget: DashboardWidget = {
  type: "text",
  id: ID(21),
  x: 0,
  y: 0,
  w: 4,
  h: 2,
  title: null,
  text: "## Hello",
  options: { size: "body", align: "start" },
};

function slide(n: number, extra: Partial<StudioSlide> = {}): StudioSlide {
  return {
    id: ID(n),
    name: null,
    durationSeconds: null,
    enabled: true,
    background: null,
    logoImageId: null,
    scope: {},
    widgets: [],
    ...extra,
  };
}

const dashboard: Dashboard = {
  id: ID(1),
  name: "Overview",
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
      ...slide(2, { widgets: [textWidget] }),
      position: 0,
      layouts: [],
      formatWarnings: [],
    },
  ],
  tiles: [],
};

describe("the dashboard settings", () => {
  const state = initialStudioState(dashboard, "en");

  const settingsPanel = (
    <DashboardSettingsPanel
      document={{
        ...state.draft,
        settings: { ...state.draft.settings, accentColor: "#20242c" },
      }}
      themes={{
        builtins: Object.entries(BUILTIN_THEMES).map(([key, theme]) => ({
          key: key as "netrics_dark",
          name: theme.name,
          tokens: theme.tokens,
        })),
        custom: [
          {
            id: ID(40),
            name: "Wurfel",
            base: "netrics_dark",
            tokens: dark,
            version: 1,
            warnings: [],
            createdAt: "2026-10-01T00:00:00.000Z",
            updatedAt: "2026-10-01T00:00:00.000Z",
          },
        ],
      }}
      baseTokens={dark}
      projects={[]}
      images={[]}
      themesHref="/themes"
      dispatch={noop}
    />
  );

  it("shows the dashboard settings as labelled controls", () => {
    const html = renderI18n(settingsPanel);
    for (const label of [
      '<label for="dashboard-name">Name</label>',
      '<label for="dashboard-theme">Theme</label>',
      '<label for="dashboard-logo">Logo</label>',
      '<label for="dashboard-duration">Default duration (seconds)</label>',
      '<label for="dashboard-transition">Transition</label>',
    ]) {
      expect(html).toContain(label);
    }
    expect(html).toContain('<optgroup label="Custom">');
    expect(html).toContain(`value="custom:${ID(40)}"`);
    // A dark accent on a dark surface is flagged as unreadable.
    expect(html).toContain("too low to read on a TV");
    expect(html).toContain(">Paper</option>");
  });

  it("names the built-in themes in the viewer's language", () => {
    const html = renderI18n(settingsPanel, "de");
    expect(html).toContain(">Papier</option>");
    expect(html).toContain(">netrics Dunkel</option>");
    expect(html).not.toContain(">Paper</option>");
  });

  it("names the theme choice and judges accent contrast", () => {
    expect(themeChoice({ themeBuiltin: "light", themeId: null })).toBe(
      "builtin:light",
    );
    expect(themeChoice({ themeBuiltin: null, themeId: ID(4) })).toBe(
      `custom:${ID(4)}`,
    );
    expect(accentHint("#ffffff", dark, "en").level).toBe("pass");
    expect(accentHint("#20242c", dark, "en").level).toBe("fail");
  });
});

describe("theme and accent (web UI redesign, stage 5, Task 3)", () => {
  it("names a theme choice by builtin or custom id, the default when none", () => {
    expect(themeChoice({ themeBuiltin: "paper", themeId: null })).toBe(
      "builtin:paper",
    );
    expect(themeChoice({ themeBuiltin: null, themeId: null })).toBe(
      "builtin:netrics_dark",
    );
    // A custom theme wins over a builtin left in the settings.
    expect(themeChoice({ themeBuiltin: "paper", themeId: "t1" })).toBe(
      "custom:t1",
    );
  });

  it("judges an accent at each level, with its ratio in the language", () => {
    expect(accentHint("#ffffff", dark, "en")).toEqual({
      level: "pass",
      text: "Contrast 18.44:1 against the widget surface: readable.",
    });
    const warn = accentHint("#6b7280", dark, "en");
    expect(warn.level).toBe("warn");
    expect(warn.text).toContain("3.81:1");
    const fail = accentHint("#20242c", dark, "de");
    expect(fail.level).toBe("fail");
    expect(fail.text).toContain("1,18:1");
  });
});
