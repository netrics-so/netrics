import { describe, expect, it } from "vitest";
import type { Dashboard, DashboardWidget } from "@netrics/contracts";
import { BUILTIN_THEMES } from "@netrics/domain";
import { initialStudioState, type StudioSlide } from "@/lib/studio-document";
import {
  DashboardSettingsPanel,
  WidgetPanel,
  accentHint,
  themeChoice,
} from "../inspector";
import { SlideSettings } from "../slide-settings";
import { renderI18n } from "@/lib/i18n/test-render";

// The inspector's slide, dashboard and widget panels (web UI redesign,
// stage 5, Task 3: the inspector's cases of studio-editor.test.tsx,
// unchanged, and the theme and accent logic). Rewritten with the inspector
// (Task 13).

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

describe("slide settings in the inspector", () => {
  const slides = [
    slide(2, { name: "Sales", widgets: [textWidget] }),
    slide(3, { enabled: false, durationSeconds: 45 }),
  ];
  const settings = (
    selectedSlideId: string,
    list: StudioSlide[] = slides,
    confirmDelete: string | null = null,
  ) =>
    renderI18n(
      <SlideSettings
        slides={list}
        selectedSlideId={selectedSlideId}
        defaultSeconds={20}
        images={[]}
        dispatch={noop}
        confirmDelete={confirmDelete}
        onConfirmDelete={noop}
      />,
    );

  it("edits the selected slide with labelled fields", () => {
    const html = settings(ID(3));
    expect(html).toContain('<h2 id="inspector-slide">Slide 2</h2>');
    expect(html).toContain('<label for="slide-name">Name</label>');
    expect(html).toContain('placeholder="20 (dashboard default)"');
    expect(html).toContain('value="45"');
    expect(html).toContain('disabled="" aria-label="Move slide down"');
  });

  it("offers the slide's header logo and scope (#707)", () => {
    const html = settings(ID(3));
    expect(html).toContain("Header logo");
    expect(html).toContain("The dashboard&#x27;s logo");
    expect(html).toContain("<legend>Slide scope</legend>");
    expect(html).toContain(
      "To show one app on this slide, add a shared filter to the dashboard first.",
    );
    const scoped = renderI18n(
      <SlideSettings
        slides={slides}
        selectedSlideId={ID(3)}
        defaultSeconds={20}
        images={[]}
        dispatch={noop}
        confirmDelete={null}
        onConfirmDelete={noop}
        filters={[
          {
            id: "app",
            name: "App",
            type: "string",
            mode: "values",
            mappings: [],
            defaultValue: null,
          },
        ]}
      />,
      "de",
    );
    expect(scoped).toContain("Logo in der Kopfzeile");
    expect(scoped).toContain("<legend>Bereich der Folie</legend>");
    expect(scoped).toContain("<legend>App</legend>");
  });

  it("never offers to delete the only slide", () => {
    const single = settings(ID(2), [slide(2)]);
    expect(single).toMatch(/<button[^>]*disabled=""[^>]*>Delete<\/button>/);
  });

  it("asks before deleting", () => {
    expect(settings(ID(2))).not.toContain("alertdialog");
    expect(settings(ID(2), slides, ID(2))).toContain(
      "Delete Sales and its widget? You can undo this until you save.",
    );
  });
});

describe("inspector", () => {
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
      problems={[]}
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

  it("edits a text widget's title and text", () => {
    const html = renderI18n(
      <WidgetPanel
        widget={textWidget}
        workspaceId={ID(3)}
        metrics={[]}
        images={[]}
        problems={[{ slideId: ID(2), widgetId: ID(21), message: "Overlaps." }]}
        dispatch={noop}
      />,
    );
    expect(html).toContain('<label for="widget-title">Title</label>');
    expect(html).toContain('<label for="widget-text">Text</label>');
    expect(html).toContain("Overlaps.");
    expect(html).toContain("Delete widget");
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
