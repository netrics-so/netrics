// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import type { DashboardWidget, WorkspaceMetric } from "@netrics/contracts";

import type { StudioDocument } from "@/lib/studio-document";

import { renderHook } from "../test-hook";
import { useUnreadableLabels } from "./use-unreadable-labels";

// Labels cut off on TVs (#241; web UI redesign, stage 5, Task 3): a data
// widget's label as its renderer says it (the metric's name when it has
// no title), by widget and counted per slide.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const metricWidget = (n: number, x: number): DashboardWidget => ({
  type: "metric",
  id: ID(n),
  x,
  y: 0,
  w: 3,
  h: 2,
  title: null,
  connectionId: ID(9),
  metricKey: "downloads",
  aggregation: "sum",
  period: "last_7_days",
  dimensions: {},
  displayCurrency: null,
  resourceName: null,
  allResourcesName: null,
  options: { showSparkline: true, showChange: true },
});
const longName = {
  connectionId: ID(9),
  key: "downloads",
  name: "Downloads of every app in every territory this year",
} as WorkspaceMetric;
const metrics = new Map([[`${ID(9)}|downloads`, longName]]);

const document: StudioDocument = {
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
      widgets: [metricWidget(11, 0), metricWidget(12, 3)],
    },
    {
      id: ID(2),
      name: null,
      durationSeconds: null,
      enabled: true,
      background: null,
      logoImageId: null,
      scope: {},
      widgets: [],
    },
  ],
};

type Input = {
  document: StudioDocument;
  metrics: ReadonlyMap<string, WorkspaceMetric>;
  fontScale: number;
};
const hookOf = ({ document, metrics, fontScale }: Input) =>
  useUnreadableLabels(document, metrics, fontScale);

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("useUnreadableLabels", () => {
  it("finds the labels cut off, named by the metric, by widget and per slide", async () => {
    const hook = await renderHook(hookOf, { document, metrics, fontScale: 1 });
    view = hook;
    const { byWidget, perSlide } = hook.current();
    expect([...byWidget.keys()]).toEqual([ID(11), ID(12)]);
    expect(byWidget.get(ID(11))).toMatchObject({
      kind: "label",
      slideId: ID(1),
      widgetId: ID(11),
    });
    expect(perSlide.get(ID(1))).toBe(2);
    expect(perSlide.get(ID(2)) ?? 0).toBe(0);
  });

  it("reads the label without the metric as the metric's key, which fits", async () => {
    const hook = await renderHook(hookOf, {
      document,
      metrics: new Map(),
      fontScale: 1,
    });
    view = hook;
    expect(hook.current().byWidget.size).toBe(0);
  });

  it("answers the same object while nothing it reads changes", async () => {
    const input = { document, metrics, fontScale: 1 };
    const hook = await renderHook(hookOf, input);
    view = hook;
    const first = hook.current();
    await hook.rerender({ ...input });
    expect(hook.current()).toBe(first);
    await hook.rerender({ ...input, fontScale: 1.3 });
    expect(hook.current()).not.toBe(first);
  });
});
