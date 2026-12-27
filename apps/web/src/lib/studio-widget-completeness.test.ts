import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { Dashboard, WorkspaceMetric } from "@netrics/contracts";
import { STUDIO_MIN_WIDGET_SIZE, WIDGET_TYPES } from "@netrics/domain";
import { ICON_NAMES } from "@netrics/ui/components/icon";

import {
  createStudioReducer,
  documentProblems,
  initialStudioState,
} from "./studio-document";
import { convertWidget } from "./studio-inspector";

/*
 * What every widget type needs besides its inspector family
 * (`families/index.ts` holds those): a way to become it, the checks
 * before a save, a minimum size, an icon and a canvas renderer. A type
 * added to WIDGET_TYPES without one of them fails here.
 */

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const downloads = {
  connectionId: ID(9),
  connectionName: "App Store",
  key: "downloads",
  name: "Downloads",
  description: "",
  kind: "counter",
  unit: "count",
  granularity: "day",
  dimensions: ["resource", "territory"],
  aggregations: ["sum", "avg"],
  better: "higher",
  role: "primary",
} as WorkspaceMetric;

/** What a type change reads: enough for every type to be made. */
const context = {
  models: [
    {
      modelId: ID(80),
      modelName: "Published portfolio",
      measures: [{ id: "income", name: "Income" }],
      dimensions: [],
    },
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
    {
      modelId: ID(82),
      modelName: "Services",
      measures: [],
      dimensions: [
        {
          id: "service",
          name: "Service",
          type: "string" as const,
          personal: false,
        },
        { id: "state", name: "State", type: "string" as const },
      ],
    },
  ],
  metrics: [downloads],
  imageIds: [ID(50)],
  locale: "en" as const,
  goals: [{ id: ID(70), name: "Monthly downloads" }],
  reviewConnectionIds: [ID(9)],
};

/** A dashboard of one slide holding one clock, room around it. */
function dashboard(): Dashboard {
  return {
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
    slides: [
      {
        id: ID(2),
        position: 0,
        name: "Slide",
        durationSeconds: null,
        enabled: true,
        background: null,
        logoImageId: null,
        scope: {},
        widgets: [
          {
            type: "clock",
            id: ID(11),
            x: 0,
            y: 0,
            w: 6,
            h: 4,
            title: null,
            options: {
              showDate: true,
              hour12: false,
              timeZone: null,
              dateStyle: "short",
              showZone: false,
            },
          },
        ],
        layouts: [],
        formatWarnings: [],
      },
    ],
    primaryFormat: "16x9",
    tiles: [],
  };
}

describe("every widget type is complete", () => {
  it("every WidgetType has convertWidget, documentProblems, STUDIO_MIN_WIDGET_SIZE, a widget-<type> icon and a canvas renderer", () => {
    let next = 100;
    const reduce = createStudioReducer(() => ID(next++));
    // The canvas's renderer: one case per type in LiveWidget's switch
    // (a type without one falls to its default, the failed tile).
    const canvas = readFileSync(
      new URL("../components/studio/slide-canvas.tsx", import.meta.url),
      "utf8",
    );
    const live = /export function LiveWidget\([\s\S]*?\n {4}default:/.exec(
      canvas,
    )?.[0];
    expect(live, "LiveWidget's switch").toBeDefined();

    for (const type of WIDGET_TYPES) {
      // A widget becomes it, and the result passes the checks before a
      // save (an unknown type would be "invalid" there).
      const made = convertWidget(
        dashboard().slides[0]!.widgets[0]!,
        type,
        context,
      );
      expect("widget" in made, `convertWidget → ${type}`).toBe(true);
      if (!("widget" in made)) continue;
      const state = reduce(initialStudioState(dashboard(), "en"), {
        type: "changeWidgetType",
        widgetId: ID(11),
        widget: made.widget,
      });
      expect(state.draft.slides[0]!.widgets[0]!.type, type).toBe(type);
      expect(documentProblems(state.draft, "en"), type).toEqual([]);
      // A minimum size.
      expect(STUDIO_MIN_WIDGET_SIZE[type].w, type).toBeGreaterThan(0);
      expect(STUDIO_MIN_WIDGET_SIZE[type].h, type).toBeGreaterThan(0);
      // An icon (the add palette, the rail, the inspector's head).
      expect(ICON_NAMES, type).toContain(`widget-${type}`);
      // A renderer on the canvas.
      expect(live, type).toContain(`case "${type}":`);
    }
  });
});
