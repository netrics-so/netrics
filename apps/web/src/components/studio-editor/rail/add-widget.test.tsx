// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  dashboardWidgetInputSchema,
  type Dashboard,
  type DashboardWidget,
  type WorkspaceMetric,
} from "@netrics/contracts";
import { WIDGET_TYPES } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import {
  createStudioReducer,
  initialStudioState,
  type StudioAction,
} from "@/lib/studio-document";
import { newWidget } from "@/lib/studio-new-widget";

import { AddWidget } from "./add-widget";
import {
  buttonNamed,
  click,
  descriptions,
  stubLayout,
  waitFor,
} from "./test-dom";

// Adding a widget from the rail (web UI redesign, stage 5, Task 10; spec
// "The slides rail", my call 13): the palette's tiles from 1,440 px, the
// popover's list below, each blocked type with its own reason.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const text: DashboardWidget = {
  type: "text",
  id: ID(21),
  x: 0,
  y: 0,
  w: 4,
  h: 2,
  title: null,
  text: "Hello",
  options: { size: "body", align: "start" },
};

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
    slides: [
      {
        id: ID(2),
        position: 0,
        name: null,
        durationSeconds: null,
        enabled: true,
        background: null,
        logoImageId: null,
        scope: {},
        widgets: [text],
        layouts: [],
        formatWarnings: [],
      },
    ],
    tiles: [],
  } as unknown as Dashboard,
  "en",
);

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

let unmount: (() => Promise<void>) | null = null;
async function mount(dispatch: (action: StudioAction) => void = () => {}) {
  ({ unmount } = await mountI18n(
    <AddWidget
      document={state.draft}
      slide={state.draft.slides[0]!}
      metrics={[]}
      imageIds={[]}
      dispatch={dispatch}
      onDragNew={() => {}}
    />,
  ));
}
beforeEach(stubLayout);
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

/** The palette's tiles: the buttons of its group "Add a widget". */
const tiles = () => [
  ...document.querySelectorAll<HTMLElement>(
    '[role="group"][aria-label="Add a widget"] button',
  ),
];

describe("AddWidget", () => {
  it("each blocked type shows its own reason, not a joined paragraph", async () => {
    await mount();
    const named = tiles().map((tile) => [
      tile.getAttribute("aria-label"),
      tile.getAttribute("aria-disabled") === "true" ? descriptions(tile) : null,
    ]);
    expect(named).toEqual([
      ["Add metric", ["Add a connection with metrics first."]],
      ["Add line chart", ["Add a connection with metrics first."]],
      ["Add bar chart", ["No metric can be broken down yet."]],
      // Where the Studio uploads one (final review B-M4): not "dashboard
      // settings", which it no longer has.
      [
        "Add image",
        [
          "Upload an image first: the Dashboard tab's Logo, or a slide's Background.",
        ],
      ],
      ["Add text", null],
      ["Add clock", null],
      ["Add table", ["No metric can be broken down yet."]],
      ["Add status board", null],
      ["Add comparison", ["Add a connection with metrics first."]],
      ["Add countdown", null],
      ["Add goal", ["Create a goal first (Goals page)."]],
      ["Add latest review", ["Connect App Store Connect first."]],
      [
        "Add measure",
        ["Publish a model or add a table in Data & measures first."],
      ],
      [
        "Add latest items",
        [
          "Publish a model with an image field first, for example from a custom API.",
        ],
      ],
      [
        "Add service status",
        [
          "Publish a model with a state field first, for example from Railway, Vercel or Hetzner Cloud.",
        ],
      ],
      [
        "Add rows",
        ["Publish a model or add a table in Data & measures first."],
      ],
    ]);
    // A blocked tile keeps the focus and adds nothing.
    const dispatch = vi.fn();
    await unmount?.();
    await mount(dispatch);
    const metricTile = buttonNamed("Add metric")!;
    metricTile.focus();
    expect(document.activeElement).toBe(metricTile);
    await click(metricTile);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("a tile adds its widget at the first free spot", async () => {
    const dispatch = vi.fn();
    await mount(dispatch);
    await click(buttonNamed("Add clock")!);
    await waitFor(() => dispatch.mock.calls.length === 1);
    expect(dispatch.mock.calls[0]![0]).toMatchObject({
      type: "addWidget",
      widget: { type: "clock" },
    });
  });

  it("the popover list adds at the first free spot", async () => {
    const actions: StudioAction[] = [];
    await mount((action) => actions.push(action));
    const opener = [...document.querySelectorAll("button")].find(
      (button) =>
        button.textContent === "Add widget" &&
        !button.closest('[role="group"]'),
    )!;
    await click(opener);
    const list = () =>
      document.querySelector<HTMLElement>(
        '[data-slot="popover-content"][aria-label="Add a widget"]',
      );
    await waitFor(() => list() !== null);
    // A blocked type: disabled, its own reason under its name.
    const blocked = [...list()!.querySelectorAll("button")].find(
      (button) => button.getAttribute("aria-label") === "Add metric",
    )!;
    expect(blocked.hasAttribute("disabled")).toBe(true);
    expect(descriptions(blocked)).toEqual([
      "Add a connection with metrics first.",
    ]);
    const addText = [...list()!.querySelectorAll("button")].find(
      (button) => button.getAttribute("aria-label") === "Add text",
    )!;
    await click(addText);
    await waitFor(() => actions.length === 1);
    const action = actions[0]!;
    // The reducer's first free spot, not a place of the list's own.
    expect(action.type).toBe("addWidget");
    // Its id is the menu's own (its scope's name may follow into it).
    const after = createStudioReducer(() => ID(99))(state, action);
    const added = after.draft.slides[0]!.widgets.find(
      (widget) => widget.id === (action as { id?: string }).id,
    )!;
    expect(added.type).toBe("text");
    expect(added.x >= text.x + text.w || added.y >= text.y + text.h).toBe(true);
    // The list closes.
    await waitFor(() => list() === null);
  });

  it("the compact rail's Add widget is the package's small AddTile and works as the popover's trigger", async () => {
    await mount();
    const opener = [...document.querySelectorAll("button")].find(
      (button) =>
        button.textContent === "Add widget" &&
        !button.closest('[role="group"]'),
    )!;
    // AddTile's own attribute (the trigger names the slot).
    expect(opener.getAttribute("data-size")).toBe("small");
    expect(opener.getAttribute("aria-expanded")).toBe("false");
    // The trigger's props (its click, its ref) reach the tile's button.
    await click(opener);
    await waitFor(
      () =>
        document.querySelector(
          '[data-slot="popover-content"][aria-label="Add a widget"]',
        ) !== null,
    );
    expect(opener.getAttribute("aria-expanded")).toBe("true");
  });

  it("the palette shows from xwide, the button below", async () => {
    await mount();
    // Drawn by the rail's own width (88 px or 208 px), not by JS: the
    // palette only in the wide rail, the button only in the compact one.
    const palette = document.querySelector(
      '[data-slot="disclosure"]',
    )!.parentElement!;
    const button = [...document.querySelectorAll("button")].find(
      (entry) => entry.textContent === "Add widget",
    )!.parentElement!;
    expect(palette.className).toBe("@max-[159px]/stage-rail:hidden");
    expect(button.className).toBe("@min-[160px]/stage-rail:hidden");
    // Open at first, with a tile per type.
    expect(
      (document.querySelector('[data-slot="disclosure"]') as HTMLDetailsElement)
        .open,
    ).toBe(true);
    expect(tiles()).toHaveLength(WIDGET_TYPES.length);
  });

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
});
