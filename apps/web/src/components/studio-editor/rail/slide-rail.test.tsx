import { describe, expect, it } from "vitest";
import {
  dashboardWidgetInputSchema,
  type Dashboard,
  type DashboardWidget,
  type WorkspaceMetric,
  type DashboardSettings,
} from "@netrics/contracts";
import { BUILTIN_THEMES, WIDGET_TYPES, STUDIO_LIMITS } from "@netrics/domain";
import {
  initialStudioState,
  type StudioSlide,
  type StudioDocument,
  insertionIndex,
  reorderTarget,
} from "@/lib/studio-document";
import { newWidget } from "@/lib/studio-new-widget";
import { AddWidgetMenu } from "../add-widget-menu";
import {
  SlideRail,
  rotationSeconds,
  rotationText,
  cutOffText,
} from "../slide-rail";
import { renderI18n } from "@/lib/i18n/test-render";

// The slide rail and its add-widget chips (web UI redesign, stage 5, Task 3:
// the rail's cases of studio-editor.test.tsx and canvas-extras.test.tsx,
// unchanged, and the rail's logic). Rewritten with the rail (Task 10).

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const dark = BUILTIN_THEMES.netrics_dark.tokens;

const noop = () => undefined;

const metric: WorkspaceMetric = {
  connectionId: ID(9),
  connectionName: "App Store",
  key: "downloads",
  name: "Downloads",
  description: "",
  kind: "counter",
  unit: "count",
  granularity: "day",
  dimensions: ["resource", "territory"],
  aggregations: ["sum"],
  better: "higher",
  role: "primary",
} as WorkspaceMetric;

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

describe("slide rail", () => {
  const slides = [
    slide(2, { name: "Sales", widgets: [textWidget] }),
    slide(3, { enabled: false, durationSeconds: 45 }),
  ];
  const html = renderI18n(
    <SlideRail
      slides={slides}
      selectedSlideId={ID(3)}
      tokens={dark}
      defaultSeconds={20}
      slidesWithProblems={new Set([ID(2)])}
      dispatch={noop}
    />,
  );

  it("labels every slide with its position, duration and state", () => {
    expect(html).toContain(
      'aria-label="1 of 2: Sales, 20 seconds, has problems"',
    );
    expect(html).toContain(
      'aria-label="2 of 2: Slide 2, 45 seconds, hidden on screens"',
    );
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
    expect(html).toContain("Alt plus Arrow Up or Down moves the");
  });

  it("shows the rotation's length and cards with name and duration", () => {
    // Only visible slides count: the hidden one's 45 s do not.
    expect(html).toContain(">· 20 s</span>");
    expect(html).toContain('<span class="rail-seconds">45 s</span>');
    expect(html).toContain('aria-label="Add slide"');
    expect(html).toContain(">+ Add</button>");
    // The settings moved to the inspector.
    expect(html).not.toContain("slide-name");
  });

  it("puts children (the add-widget chips) at its foot", () => {
    const withFoot = renderI18n(
      <SlideRail
        slides={slides}
        selectedSlideId={ID(2)}
        tokens={dark}
        defaultSeconds={20}
        slidesWithProblems={new Set()}
        dispatch={noop}
      >
        <span id="foot" />
      </SlideRail>,
    );
    expect(withFoot).toContain('<div class="rail-foot"><span id="foot">');
  });

  it("formats the rotation in seconds and minutes", () => {
    expect(rotationSeconds(slides, 20)).toBe(20);
    expect(
      rotationSeconds([...slides, slide(4, { durationSeconds: 70 })], 20),
    ).toBe(90);
    expect(rotationText(20, "en")).toBe("20 s");
    expect(rotationText(90, "en")).toBe("1 min 30 s");
    expect(rotationText(120, "en")).toBe("2 min");
    expect(rotationText(Number.NaN, "en")).toBe("0 s");
  });
});

describe("add widget", () => {
  it("makes every type with defaults the API accepts", () => {
    for (const type of WIDGET_TYPES) {
      const made = newWidget(type, {
        models: [
          {
            modelId: ID(80),
            modelName: "Published portfolio",
            measures: [{ id: "income", name: "Income" }],
            dimensions: [],
          },
          // With an image and a time: latest items (#810).
          {
            modelId: ID(81),
            modelName: "Photos",
            measures: [],
            dimensions: [
              {
                id: "photo",
                name: "Photo",
                type: "string" as const,
                role: "image" as const,
              },
              { id: "taken", name: "Taken", type: "timestamp" as const },
            ],
          },
          // With a name and a state: service status (#875).
          {
            modelId: ID(82),
            modelName: "Services",
            measures: [],
            dimensions: [
              {
                id: "service",
                name: "Service",
                type: "string" as const,
                // Not personal as published: a rows widget may show it (#948).
                personal: false,
              },
              { id: "state", name: "State", type: "string" as const },
            ],
          },
        ],
        metrics: [metric],
        imageIds: [ID(50)],
        locale: "en",
        goals: [{ id: ID(70), name: "Monthly downloads" }],
        reviewConnectionIds: [ID(70)],
      });
      expect("widget" in made).toBe(true);
      if ("widget" in made) {
        const input = { ...made.widget, id: ID(60), x: 0, y: 0, w: 6, h: 4 };
        expect(() => dashboardWidgetInputSchema.parse(input)).not.toThrow();
      }
    }
  });

  it("says why a type cannot be added yet", () => {
    const state = initialStudioState(dashboard, "en");
    const html = renderI18n(
      <AddWidgetMenu
        document={state.draft}
        slide={state.draft.slides[0]!}
        metrics={[]}
        imageIds={[]}
        dispatch={noop}
      />,
    );
    expect(html).toContain(
      'aria-label="Add metric (Add a connection with metrics first.)"',
    );
    expect(html).toMatch(/aria-label="Add image \(Upload an image first/);
    expect(html).toContain('aria-label="Add text"');
  });
});

describe("canvas additions in the rail (#241)", () => {
  const ID = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  const dark = BUILTIN_THEMES.netrics_dark.tokens;

  const noop = () => undefined;

  const text: DashboardWidget = {
    type: "text",
    id: ID(21),
    x: 0,
    y: 0,
    w: 4,
    h: 2,
    title: "Notes",
    text: "Hello",
    options: { size: "body", align: "start" },
  };

  const slide: StudioSlide = {
    id: ID(2),
    name: null,
    durationSeconds: null,
    enabled: true,
    background: null,
    logoImageId: null,
    scope: {},
    widgets: [text],
  };

  const settings: DashboardSettings = {
    showHeader: true,
    autoAdvance: true,
    defaultSlideSeconds: 20,
    transition: "fade",
    themeBuiltin: "netrics_dark",
    themeId: null,
    accentColor: null,
    logoImageId: null,
  };

  describe("readability badges", () => {
    it("shows the count per slide in the rail", () => {
      const html = renderI18n(
        <SlideRail
          slides={[slide, { ...slide, id: ID(3), widgets: [] }]}
          selectedSlideId={ID(2)}
          tokens={dark}
          defaultSeconds={20}
          slidesWithProblems={new Set()}
          unreadableCounts={new Map([[ID(2), 2]])}
          dispatch={noop}
        />,
      );
      expect(html).toContain(
        "1 of 2: Slide 1, 20 seconds, 2 widgets cut off on TVs",
      );
      expect(html.match(/rail-unreadable/g)).toHaveLength(1);
      expect(cutOffText(1, "en")).toBe("1 widget cut off");
    });
  });

  describe("a new widget dragged from the add menu", () => {
    it("tells pointer users they can drag the add buttons", () => {
      const document: StudioDocument = {
        name: "Overview",
        projectId: null,
        settings,
        slides: [slide],
      };
      const html = renderI18n(
        <AddWidgetMenu
          document={document}
          slide={slide}
          metrics={[] as WorkspaceMetric[]}
          imageIds={[]}
          dispatch={noop}
          onDragNew={noop}
        />,
      );
      expect(html).toContain(
        'title="Click to add it in the first free spot, or drag it onto the slide"',
      );
    });
  });
});

describe("the rail's logic (web UI redesign, stage 5, Task 3)", () => {
  it("drops a slide in the gap under the pointer, counted before it is taken out", () => {
    const midpoints = [20, 60, 100];
    expect(insertionIndex(midpoints, 10)).toBe(0);
    expect(insertionIndex(midpoints, 59)).toBe(1);
    expect(insertionIndex(midpoints, 60)).toBe(2);
    expect(insertionIndex(midpoints, 500)).toBe(3);
    // From the first slide: the gap after the second is index 1.
    expect(reorderTarget(0, 2)).toBe(1);
    expect(reorderTarget(0, 3)).toBe(2);
    expect(reorderTarget(2, 0)).toBe(0);
    // Its own gaps leave it in place.
    expect(reorderTarget(1, 1)).toBe(1);
    expect(reorderTarget(1, 2)).toBe(1);
  });

  it("totals the visible slides with the default for those without their own", () => {
    const slides = [
      slide(1, { durationSeconds: 30 }),
      slide(2),
      slide(3, { enabled: false, durationSeconds: 600 }),
    ];
    expect(rotationSeconds(slides, 20)).toBe(50);
    expect(rotationSeconds(slides, Number.NaN)).toBe(30);
    expect(rotationText(3599, "en")).toBe("59 min 59 s");
    expect(rotationText(120, "de")).toBe(rotationText(120, "en"));
  });

  it(`offers no new slide past ${STUDIO_LIMITS.slides}, and says why`, () => {
    const rail = (count: number) =>
      renderI18n(
        <SlideRail
          slides={Array.from({ length: count }, (_, n) => slide(n + 1))}
          selectedSlideId={ID(1)}
          tokens={dark}
          defaultSeconds={20}
          slidesWithProblems={new Set()}
          dispatch={noop}
        />,
      );
    const add = (html: string) =>
      html.match(/<button[^>]*aria-label="Add slide"[^>]*>/)![0];
    expect(add(rail(STUDIO_LIMITS.slides - 1))).not.toContain("disabled");
    const full = add(rail(STUDIO_LIMITS.slides));
    expect(full).toContain('disabled=""');
    expect(full).toContain(`title="At most ${STUDIO_LIMITS.slides} slides"`);
  });

  it("says for each type that cannot be added its own reason", () => {
    const state = initialStudioState(
      {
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
        slides: [{ ...slide(2), position: 0, layouts: [], formatWarnings: [] }],
        tiles: [],
      },
      "en",
    );
    const html = renderI18n(
      <AddWidgetMenu
        document={state.draft}
        slide={state.draft.slides[0]!}
        metrics={[]}
        imageIds={[]}
        dispatch={noop}
      />,
    );
    const labels = [...html.matchAll(/aria-label="(Add [^"]*)"/g)].map(
      (match) => match[1],
    );
    // Each type its own reason, not the first one's.
    expect(labels).toEqual([
      "Add a widget",
      "Add metric (Add a connection with metrics first.)",
      "Add line chart (Add a connection with metrics first.)",
      "Add bar chart (No metric can be broken down yet.)",
      "Add image (Upload an image first (dashboard settings, Logo).)",
      "Add text",
      "Add clock",
      "Add table (No metric can be broken down yet.)",
      "Add status board",
      "Add comparison (Add a connection with metrics first.)",
      "Add countdown",
      "Add widget (Create a goal first (Goals page).)",
      "Add latest review (Connect App Store Connect first.)",
      "Add measure (Publish a model or add a table in Data &amp; measures first.)",
      "Add latest items (Publish a model with an image field first, for example from a custom API.)",
      "Add service status (Publish a model with a state field first, for example from Railway, Vercel or Hetzner Cloud.)",
      "Add rows (Publish a model or add a table in Data &amp; measures first.)",
    ]);
  });
});
