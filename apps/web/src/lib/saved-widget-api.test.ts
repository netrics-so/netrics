import { afterEach, describe, expect, it, vi } from "vitest";

import {
  readSavedWidgetBreakdown,
  readSavedWidgetMetric,
  readSavedWidgetReview,
} from "./api";
import { readSavedCompareMeasure } from "./dashboard-data-api";

// Saved widgets are read by the dashboard and the widget's id (#1015): the
// browser names no metric, binding or app, so a viewer reads only what the
// saved dashboard shows.

const W = "00000000-0000-4000-8000-000000000001";
const D = "00000000-0000-4000-8000-000000000002";
const X = "00000000-0000-4000-8000-000000000003";

afterEach(() => vi.unstubAllGlobals());

function stub(body: unknown) {
  const fetch = vi.fn(
    async () => new Response(JSON.stringify(body), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetch);
  return () =>
    fetch.mock.calls.map((call) => {
      const [path, init] = call as unknown as [string, RequestInit];
      return [path, init.method, init.body];
    });
}

describe("saved widget reads", () => {
  it("ask for a saved widget by id, with no query of its own", async () => {
    const calls = stub({});
    const saved = { dashboardId: D, widgetId: X };
    // The responses are not what the schemas expect; only the requests count.
    await readSavedWidgetMetric(W, saved).catch(() => undefined);
    await readSavedWidgetMetric(W, saved, "denominator").catch(() => undefined);
    await readSavedWidgetBreakdown(W, saved).catch(() => undefined);
    await readSavedWidgetReview(W, saved).catch(() => undefined);
    await readSavedCompareMeasure(W, D, X).catch(() => undefined);
    const base = `/v1/workspaces/${W}/dashboards/${D}/widgets/${X}`;
    expect(calls()).toEqual([
      [`${base}/metric`, "GET", undefined],
      [`${base}/metric?side=denominator`, "GET", undefined],
      [`${base}/breakdown`, "GET", undefined],
      [`${base}/review`, "GET", undefined],
      [`${base}/compare`, "GET", undefined],
    ]);
  });
});
