// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PointerEvent, ReactNode } from "react";

import type { DashboardWidget, WorkspaceMetric } from "@netrics/contracts";

import {
  initialStudioState,
  type NewWidget,
  type StudioAction,
} from "@/lib/studio-document";

import {
  StudioProvider,
  type StudioContextValue,
} from "../context/studio-context";
import type { CanvasOutline } from "../shared/studio-types";
import { renderHook } from "../test-hook";
import {
  incomingLabel,
  useAddWidgetDrag,
  type AddWidgetMenuProps,
} from "./use-add-widget-drag";

// Dragging a new widget from the add menu onto the canvas (#241, web UI
// redesign, stage 5): the outline follows the pointer over the
// canvas's grid, and a drop where there is no room is refused, announced.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const text: DashboardWidget = {
  type: "text",
  id: ID(21),
  x: 0,
  y: 0,
  w: 6,
  h: 4,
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
        name: null,
        durationSeconds: null,
        enabled: true,
        background: null,
        logoImageId: null,
        scope: {},
        widgets: [text],
        position: 0,
        layouts: [],
        formatWarnings: [],
      },
    ],
    tiles: [],
  },
  "en",
);
const newText = {
  type: "text",
  title: null,
  text: "",
  options: { size: "body", align: "start" },
} as NewWidget;

const actions: StudioAction[] = [];
const outlines: Array<CanvasOutline | null> = [];
const props: AddWidgetMenuProps = {
  document: state.draft,
  slide: state.draft.slides[0]!,
  metrics: [],
  imageIds: [],
  dispatch: (action) => actions.push(action),
  onDragNew: (outline) => outlines.push(outline),
};

/** A pointer event on an add button, as the hook reads it. */
const pointer = (clientX: number, clientY: number) =>
  ({
    button: 0,
    pointerId: 7,
    clientX,
    clientY,
    currentTarget: { setPointerCapture: () => undefined },
  }) as unknown as PointerEvent<HTMLButtonElement>;

// The canvas's overlay, as the stage's handle gives its box: 1,200 × 675
// px at the page's corner.
const canvas = {
  left: 0,
  top: 0,
  right: 1200,
  bottom: 675,
  width: 1200,
  height: 675,
} as DOMRect;
const stage = {
  current: { focusCanvas: () => undefined, canvasRect: () => canvas },
};
const wrap = (node: ReactNode) => (
  <StudioProvider value={{ stage } as unknown as StudioContextValue}>
    {node}
  </StudioProvider>
);

let hook: { unmount(): Promise<void> } | null = null;
beforeEach(() => {
  actions.length = 0;
  outlines.length = 0;
});
afterEach(async () => {
  await hook?.unmount();
  hook = null;
});

async function drag(toX: number, toY: number) {
  const view = await renderHook(useAddWidgetDrag, props, { wrap });
  hook = view;
  await view.run(() =>
    view.current().onPointerDown(pointer(5, 700), "text", newText),
  );
  await view.run(() => view.current().onPointerMove(pointer(toX, toY)));
  await view.run(() => view.current().onPointerEnd(pointer(toX, toY), true));
  return view;
}

describe("useAddWidgetDrag", () => {
  it('a drop on an occupied cell is refused and announces "No room there"', async () => {
    await drag(60, 120);
    const shown = outlines.find((outline) => outline !== null)!;
    expect(shown.blocked).toBe(true);
    expect(shown.label).toBe(incomingLabel(shown.placement, true, "en"));
    expect(shown.label).toMatch(/no room here$/);
    // Cleared once the pointer is up.
    expect(outlines.at(-1)).toBeNull();
    expect(actions).toEqual([
      {
        type: "announce",
        text: "That spot is taken; the widget was not added.",
      },
    ]);
  });

  it("a drop on free cells adds the widget there", async () => {
    await drag(1100, 600);
    const shown = outlines.find((outline) => outline !== null)!;
    expect(shown.blocked).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(actions).toEqual([
      {
        type: "addWidgetAt",
        // Its own id, so its scope's name can follow into its step.
        id: expect.any(String),
        widget: newText,
        placement: shown.placement,
      },
    ]);
  });

  it("a metric widget dropped is added at once, though its resources are still read (#1466)", async () => {
    // A read that never answers: the drop does not wait for it.
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    const metric = {
      connectionId: ID(9),
      connectionName: "Shop",
      key: "sessions",
      name: "Sessions",
      description: "",
      kind: "delta",
      unit: "count",
      granularity: "day",
      dimensions: ["resource"],
      aggregations: ["sum"],
      better: "higher",
      role: "primary",
    } as unknown as WorkspaceMetric;
    const newMetric = {
      type: "metric",
      title: null,
      connectionId: ID(9),
      metricKey: "sessions",
      aggregation: "sum",
      period: "last_7_days",
      dimensions: {},
      displayCurrency: null,
      resourceName: null,
      allResourcesName: null,
      options: { showSparkline: true, showChange: true },
    } as NewWidget;
    const view = await renderHook(
      useAddWidgetDrag,
      { ...props, metrics: [metric], workspaceId: ID(3) },
      { wrap },
    );
    hook = view;
    await view.run(() =>
      view.current().onPointerDown(pointer(5, 700), "metric", newMetric),
    );
    await view.run(() => view.current().onPointerMove(pointer(1100, 600)));
    await view.run(() => view.current().onPointerEnd(pointer(1100, 600), true));
    expect(actions).toEqual([
      expect.objectContaining({
        type: "addWidgetAt",
        id: expect.any(String),
        widget: newMetric,
      }),
    ]);
    vi.unstubAllGlobals();
  });

  it("a press that does not travel is a click: no outline, nothing added by the drag", async () => {
    const view = await renderHook(useAddWidgetDrag, props, { wrap });
    hook = view;
    await view.run(() =>
      view.current().onPointerDown(pointer(5, 700), "text", newText),
    );
    await view.run(() => view.current().onPointerMove(pointer(7, 701)));
    await view.run(() => view.current().onPointerEnd(pointer(7, 701), true));
    expect(outlines).toEqual([null]);
    expect(actions).toEqual([]);
    expect(view.current().suppressClick.current).toBe(false);
  });

  it("outside the canvas there is no outline and no drop", async () => {
    await drag(1300, 900);
    expect(outlines.every((outline) => outline === null)).toBe(true);
    expect(actions).toEqual([]);
  });
});
