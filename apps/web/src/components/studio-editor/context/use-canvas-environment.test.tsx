// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";
import type { DashboardDataFilter } from "@netrics/domain";

import type { StudioDocument } from "@/lib/studio-document";
import { resolveDashboardTheme } from "@/lib/studio-theme";

import {
  useCanvasEnvironment,
  type CanvasEnvironmentInput,
} from "./use-canvas-environment";

// The canvas environment the Studio's canvas, previews, Play and format
// warnings read (web UI redesign, stage 5, Task 1): pinned on a seeded
// draft with a 16:9 primary, a slide arranged by hand in 9:16, and a
// widget whose label is cut off on TVs.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function metric(id: number, x: number, title: string): DashboardWidget {
  return {
    type: "metric",
    id: ID(id),
    x,
    y: 0,
    w: 3,
    h: 2,
    title,
    connectionId: ID(9),
    metricKey: "downloads",
    aggregation: "sum",
    period: "last_7_days",
    dimensions: {},
    displayCurrency: null,
    resourceName: null,
    allResourcesName: null,
    options: { showSparkline: true, showChange: true },
  };
}

/** Too long for a 3 × 2 card's two lines on a TV. */
const CUT = metric(
  11,
  3,
  "Downloads of every app in every territory this year",
);

const filter: DashboardDataFilter = {
  id: ID(40),
  name: "App",
  type: "string",
  mode: "values",
  mappings: [{ modelId: ID(41), dimensionId: "app" }],
  defaultValue: null,
};

const draft: StudioDocument = {
  name: "Overview",
  projectId: null,
  primaryFormat: "16x9",
  settings: {
    showHeader: true,
    autoAdvance: true,
    defaultSlideSeconds: 20,
    transition: "fade",
    themeBuiltin: "netrics_dark",
    themeId: null,
    accentColor: null,
    logoImageId: null,
    dataFilters: [filter],
  },
  slides: [
    {
      id: ID(1),
      name: null,
      durationSeconds: null,
      enabled: true,
      background: null,
      logoImageId: null,
      scope: {},
      widgets: [metric(10, 0, "Downloads"), CUT],
      layouts: [],
    },
    {
      id: ID(2),
      name: "Portrait",
      durationSeconds: null,
      enabled: true,
      background: null,
      logoImageId: null,
      scope: {},
      widgets: [metric(20, 0, "Sales")],
      layouts: [
        {
          format: "9x16",
          pages: 1,
          placements: [
            {
              widgetId: ID(20),
              page: 0,
              x: 0,
              y: 0,
              w: 6,
              h: 2,
              hidden: false,
              autoPlaced: false,
            },
          ],
        },
      ],
    },
  ],
};

function inputFor(
  document: StudioDocument,
  filterValues: CanvasEnvironmentInput["filterValues"],
): CanvasEnvironmentInput {
  return {
    workspaceId: ID(3),
    draft: document,
    primaryFormat: "16x9",
    theme: THEME,
    timeZone: "Europe/Berlin",
    locale: "en",
    filterValues,
    catalogs: CATALOGS,
  };
}

const THEME = resolveDashboardTheme(draft.settings, null);
const CATALOGS: CanvasEnvironmentInput["catalogs"] = {
  metricsById: new Map(),
  connections: {},
  studioImages: new Map(),
  products: { apps: {} },
  catalog: { models: [] },
  tableCatalog: { tables: [] },
};
/** No preview values: one object, as the editor keeps its state. */
const NONE = {};
const VALUES = { [filter.id]: { kind: "values" as const, values: ["Notes"] } };

type Result = ReturnType<typeof useCanvasEnvironment>;

/** Renders the hook in a DOM; `rerender` passes new input. */
async function renderHook(initial: CanvasEnvironmentInput) {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const results: Result[] = [];
  function Probe({ input }: { input: CanvasEnvironmentInput }) {
    results.push(useCanvasEnvironment(input));
    return null;
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<Probe input={initial} />));
  unmount = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return {
    current: () => results.at(-1)!,
    rerender: (input: CanvasEnvironmentInput) =>
      act(async () => root.render(<Probe input={input} />)),
  };
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

describe("useCanvasEnvironment", () => {
  it("env carries the dashboard's filters and the preview values", async () => {
    const hook = await renderHook(inputFor(draft, VALUES));
    const { env } = hook.current();
    expect(env.dataFilters).toEqual([filter]);
    expect(env.filterValues).toBe(VALUES);
    expect(env).toMatchObject({
      workspaceId: ID(3),
      timeZone: "Europe/Berlin",
      fontScale: THEME.tokens.fontScale,
      showHeader: true,
    });
  });

  it("draftLayouts has the custom layout for the custom slide and auto for the rest", async () => {
    const hook = await renderHook(inputFor(draft, NONE));
    const { draftLayouts } = hook.current();
    expect(draftLayouts.get(ID(1))).toEqual([]);
    expect(draftLayouts.get(ID(2))).toEqual(draft.slides[1]!.layouts);
    expect(draftLayouts.get(ID(2))!.map((layout) => layout.format)).toEqual([
      "9x16",
    ]);
  });

  it("draftWarnings is the slide's whole warning set: the cut-off widget in the formats that cut it, nothing else", async () => {
    const hook = await renderHook(inputFor(draft, NONE));
    const warnings = hook.current().draftWarnings.get(ID(1))!;
    // Every format, code and widget: a warning for another format (or for
    // scroll view, which has none) fails here.
    expect(
      warnings.map((warning) => [
        warning.format,
        warning.code,
        warning.widgetId,
      ]),
    ).toEqual([
      ["16x9", "label_cut", CUT.id],
      ["4x3", "label_cut", CUT.id],
    ]);
  });

  it("previewContext is the same object while nothing it reads changes", async () => {
    const hook = await renderHook(inputFor(draft, NONE));
    const first = hook.current().previewContext;
    expect(first.document).toBe(draft);
    // A render with equal input: the same context.
    await hook.rerender(inputFor(draft, NONE));
    expect(hook.current().previewContext).toBe(first);
    // A new draft: a new context, holding it.
    const renamed = { ...draft, name: "Renamed" };
    await hook.rerender(inputFor(renamed, NONE));
    expect(hook.current().previewContext).not.toBe(first);
    expect(hook.current().previewContext.document).toBe(renamed);
  });
});
