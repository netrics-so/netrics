// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceMetric } from "@netrics/contracts";

import { ApiError } from "@/lib/api";

import { deferred, renderHook } from "../../test-hook";
import {
  useCurrencies,
  useDimensionValues,
  useResources,
} from "./use-metric-choices";

// What the inspector offers for a data widget's binding (#191, #194, #218;
// web UI redesign, stage 5, Task 3): loaded per choice, nothing for a
// metric without them, and a slow answer for an earlier choice never
// shows.

const api = vi.hoisted(() => ({
  listMetricResources: vi.fn(),
  listMetricCurrencies: vi.fn(),
  queryMetricBreakdown: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));

const metric = (key: string, extra: Partial<WorkspaceMetric> = {}) =>
  ({
    connectionId: "c1",
    connectionName: "App Store",
    key,
    name: key,
    description: "",
    kind: "counter",
    unit: "count",
    granularity: "day",
    dimensions: ["resource", "territory"],
    aggregations: ["sum"],
    better: "higher",
    role: "primary",
    ...extra,
  }) as WorkspaceMetric;
const downloads = metric("downloads");
const installs = metric("installs");
const proceeds = metric("proceeds", {
  unit: "currency_minor",
  dimensions: ["resource", "currency"],
});

let view: { unmount(): Promise<void> } | null = null;
beforeEach(() => vi.clearAllMocks());
afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("useResources", () => {
  it("loads a metric's resources; a slow answer for an earlier metric never shows", async () => {
    const first = deferred<object>();
    const second = deferred<object>();
    api.listMetricResources
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const hook = await renderHook(
      (m: WorkspaceMetric) => useResources("ws", m),
      downloads,
    );
    view = hook;
    expect(hook.current().resources).toBeNull();
    await hook.rerender(installs);
    await hook.run(() =>
      first.resolve({
        resources: [{ id: "a", name: "Old" }],
        resourceNoun: "app",
      }),
    );
    expect(hook.current().resources).toBeNull();
    await hook.run(() =>
      second.resolve({
        resources: [{ id: "b", name: "Wurfel" }],
        resourceNoun: "app",
      }),
    );
    expect(hook.current()).toEqual({
      resources: [{ id: "b", name: "Wurfel" }],
      noun: "app",
      error: null,
    });
    // Another metric: the last one's resources are not shown for it.
    api.listMetricResources.mockReturnValueOnce(deferred<object>().promise);
    await hook.rerender(downloads);
    expect(hook.current().resources).toBeNull();
  });

  it("loads nothing for a metric without resources, and words a failure", async () => {
    const hook = await renderHook(
      (m: WorkspaceMetric) => useResources("ws", m),
      metric("total", { dimensions: [] }),
    );
    view = hook;
    expect(api.listMetricResources).not.toHaveBeenCalled();
    api.listMetricResources.mockRejectedValue(new ApiError(500, "internal"));
    await hook.rerender(downloads);
    await hook.flush();
    expect(hook.current().resources).toBeNull();
    expect(hook.current().error).toEqual(expect.any(String));
  });
});

describe("useCurrencies", () => {
  it("only for a per-currency amount, and again for a new revision", async () => {
    api.listMetricCurrencies.mockResolvedValue({
      currencies: [{ currency: "EUR", total: 10 }],
    });
    const hook = await renderHook(
      ({ m, revision }: { m: WorkspaceMetric; revision: number }) =>
        useCurrencies("ws", m, "last_7_days", "app-1", revision),
      { m: downloads, revision: 0 },
    );
    view = hook;
    expect(api.listMetricCurrencies).not.toHaveBeenCalled();
    await hook.rerender({ m: proceeds, revision: 0 });
    await hook.flush();
    expect(api.listMetricCurrencies).toHaveBeenCalledWith("ws", {
      connectionId: "c1",
      metricKey: "proceeds",
      period: "last_7_days",
      dimensions: { resource: "app-1" },
    });
    expect(hook.current().totals).toEqual([{ currency: "EUR", total: 10 }]);
    await hook.rerender({ m: proceeds, revision: 1 });
    await hook.flush();
    expect(api.listMetricCurrencies).toHaveBeenCalledTimes(2);
  });
});

describe("useDimensionValues", () => {
  it("asks for the largest ten values without the dimension's own filter", async () => {
    api.queryMetricBreakdown.mockResolvedValue({
      groups: [{ key: "de", label: "Germany", value: 3 }],
    });
    const hook = await renderHook(
      () =>
        useDimensionValues(
          "ws",
          {
            connectionId: "c1",
            metricKey: "downloads",
            period: "last_7_days",
            aggregation: "sum",
            displayCurrency: null,
            dimensions: { territory: "de", resource: "app-1" },
          },
          "territory",
        ),
      undefined,
    );
    view = hook;
    await hook.flush();
    expect(api.queryMetricBreakdown).toHaveBeenCalledWith("ws", {
      connectionId: "c1",
      metricKey: "downloads",
      period: "last_7_days",
      aggregation: "sum",
      groupBy: "territory",
      limit: 10,
      dimensions: { resource: "app-1" },
    });
    expect(hook.current()).toEqual({
      values: [{ key: "de", label: "Germany" }],
      error: null,
    });
  });
});

// Fix round 1 of Task 14 (review M1): a list read in the browser that
// fails offers "Try again" (spec "Per type"), which reads it again.
describe("a failed list is read again for a new revision", () => {
  it("useResources: a new revision asks again and shows the new answer", async () => {
    api.listMetricResources
      .mockRejectedValueOnce(new ApiError(500, "internal"))
      .mockResolvedValueOnce({
        resources: [{ id: "a", name: "Alpha" }],
        resourceNoun: "app",
      });
    const hook = await renderHook(
      (revision: number) => useResources("ws", downloads, revision),
      0 as number,
    );
    view = hook;
    await hook.flush();
    expect(hook.current().error).toEqual(expect.any(String));
    await hook.rerender(1);
    await hook.flush();
    expect(api.listMetricResources).toHaveBeenCalledTimes(2);
    expect(hook.current().error).toBeNull();
    expect(hook.current().resources).toEqual([{ id: "a", name: "Alpha" }]);
  });

  it("useDimensionValues: a new revision asks again", async () => {
    api.queryMetricBreakdown
      .mockRejectedValueOnce(new ApiError(500, "internal"))
      .mockResolvedValueOnce({
        groups: [{ key: "de", label: "Germany", value: 3 }],
      });
    const binding = {
      connectionId: "c1",
      metricKey: "downloads",
      period: "last_7_days" as const,
      aggregation: "sum" as const,
      displayCurrency: null,
      dimensions: {},
    };
    const hook = await renderHook(
      (revision: number) =>
        useDimensionValues("ws", binding, "territory", revision),
      0 as number,
    );
    view = hook;
    await hook.flush();
    expect(hook.current().error).toEqual(expect.any(String));
    await hook.rerender(1);
    await hook.flush();
    expect(api.queryMetricBreakdown).toHaveBeenCalledTimes(2);
    expect(hook.current()).toEqual({
      values: [{ key: "de", label: "Germany" }],
      error: null,
    });
  });
});
