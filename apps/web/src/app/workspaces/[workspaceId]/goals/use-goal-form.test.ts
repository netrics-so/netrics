// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Goal, WorkspaceMetric } from "@netrics/contracts";

import { initialBinding, targetUnit, type GoalBinding } from "@/lib/goals";
import { mountI18n } from "@/lib/i18n/test-render";

import { goalRequest, useGoalForm, type GoalForm } from "./use-goal-form";

const createGoal = vi.fn();
const updateGoal = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  createGoal: (...args: unknown[]) => createGoal(...args) as unknown,
  updateGoal: (...args: unknown[]) => updateGoal(...args) as unknown,
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh }),
}));

const WORKSPACE = "00000000-0000-4000-8000-000000000001";
const CONNECTION = "00000000-0000-4000-8000-000000000002";

const visitors = {
  connectionId: CONNECTION,
  connectionName: "Demo sites",
  connectorId: "demo",
  key: "demo.visitors",
  name: "Visitors",
  description: "",
  kind: "gauge",
  unit: "visitors",
  granularity: "day",
  dimensions: ["resource", "country", "device", "browser"],
  aggregations: ["sum", "last"],
  better: "higher",
  role: "primary",
} as unknown as WorkspaceMetric;

const spend = {
  ...visitors,
  key: "ads.spend",
  name: "Ad spend",
  kind: "delta",
  unit: "currency_minor",
  dimensions: ["resource", "country", "currency"],
  aggregations: ["sum"],
} as unknown as WorkspaceMetric;

const rate = {
  ...visitors,
  key: "demo.conversion",
  name: "Conversion",
  unit: "ratio",
  aggregations: ["last"],
} as unknown as WorkspaceMetric;

const METRICS = [visitors, spend, rate];

function goal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: "00000000-0000-4000-8000-000000000010",
    name: "Visitors DE",
    connectionId: CONNECTION,
    metricKey: "demo.visitors",
    aggregation: "last",
    period: "this_month",
    dimensions: { country: "DE", device: "mobile", browser: "Safari" },
    displayCurrency: null,
    target: 3000,
    version: 4,
    resourceName: null,
    allResourcesName: null,
    current: null,
    dashboards: [],
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

const bound = (metric: WorkspaceMetric, patch: Partial<GoalBinding> = {}) => {
  const binding = {
    ...initialBinding(null, METRICS)!,
    connectionId: metric.connectionId,
    metricKey: metric.key,
    aggregation: metric.aggregations.includes("last") ? "last" : "sum",
    ...patch,
  } as GoalBinding;
  return { binding, unit: targetUnit(metric.unit, binding) };
};

describe("goalRequest", () => {
  it("an amount metric without a currency is refused at the Currency field and sends nothing", () => {
    const { binding, unit } = bound(spend);
    expect(
      goalRequest({ name: "Ad budget", binding, targetText: "500", unit }),
    ).toEqual({ ok: false, field: "currency", message: "required" });
  });

  it("with a currency the body has displayCurrency", () => {
    const { binding, unit } = bound(spend, { displayCurrency: "EUR" });
    const request = goalRequest({
      name: "  Ad budget ",
      binding,
      targetText: "500",
      unit,
    });
    expect(request).toEqual({
      ok: true,
      body: {
        name: "Ad budget",
        connectionId: CONNECTION,
        metricKey: "ads.spend",
        aggregation: "sum",
        period: "this_month",
        dimensions: {},
        displayCurrency: "EUR",
        // Minor units.
        target: 50_000,
      },
    });
    // One currency exactly is a currency too.
    const only = bound(spend, { dimensions: { currency: "USD" } });
    expect(
      goalRequest({ name: "Ad budget", targetText: "5", ...only }),
    ).toMatchObject({ ok: true, body: { dimensions: { currency: "USD" } } });
  });

  it("an eleventh filter is refused", () => {
    const ten = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`d${i}`, `v${i}`]),
    );
    const { binding, unit } = bound(visitors, { dimensions: ten });
    expect(
      goalRequest({ name: "Ten", binding, targetText: "1", unit }),
    ).toMatchObject({ ok: true });
    const eleven = bound(visitors, { dimensions: { ...ten, d10: "v10" } });
    expect(goalRequest({ name: "Eleven", targetText: "1", ...eleven })).toEqual(
      { ok: false, field: "filters", message: "tooMany" },
    );
  });

  it("a ratio target of 250 % and a target of 0 are out of range", () => {
    const ratio = bound(rate);
    expect(ratio.unit).toEqual({ kind: "percent" });
    expect(goalRequest({ name: "Rate", targetText: "250", ...ratio })).toEqual({
      ok: false,
      field: "target",
      message: "range",
    });
    expect(
      goalRequest({ name: "Rate", targetText: "100", ...ratio }),
    ).toMatchObject({ ok: true, body: { target: 1 } });
    const count = bound(visitors);
    for (const text of ["0", "-5", "abc", "1e16"])
      expect(
        goalRequest({ name: "Count", targetText: text, ...count }),
      ).toEqual({ ok: false, field: "target", message: "range" });
    expect(goalRequest({ name: "Count", targetText: " ", ...count })).toEqual({
      ok: false,
      field: "target",
      message: "required",
    });
  });

  it("a name is required, trimmed", () => {
    const count = bound(visitors);
    expect(goalRequest({ name: "   ", targetText: "5", ...count })).toEqual({
      ok: false,
      field: "name",
      message: "required",
    });
  });
});

describe("useGoalForm", () => {
  let form: GoalForm;
  let unmount: (() => Promise<void>) | null = null;
  function Harness({ initial }: { initial: Goal | null }) {
    form = useGoalForm({
      workspaceId: WORKSPACE,
      goal: initial,
      metrics: METRICS,
    });
    return null;
  }
  async function mount(initial: Goal | null) {
    ({ unmount } = await mountI18n(createElement(Harness, { initial })));
  }
  beforeEach(() => {
    createGoal.mockReset();
    updateGoal.mockReset();
  });
  afterEach(async () => {
    await unmount?.();
    unmount = null;
  });

  it("a new goal nobody touched is not unsaved", async () => {
    await mount(null);
    expect(form.dirty).toBe(false);
    act(() => form.setName("Visitors"));
    expect(form.dirty).toBe(true);
    act(() => form.setName(""));
    expect(form.dirty).toBe(false);
  });

  it("a goal with three dimension filters, edited in its name only, sends the three unchanged", async () => {
    const saved = goal({ name: "Visitors in Germany", version: 5 });
    updateGoal.mockResolvedValue({ goal: saved });
    await mount(goal());
    expect(form.targetText).toBe("3000");
    act(() => form.setName("Visitors in Germany "));
    expect(form.dirty).toBe(true);
    let result: Goal | null = null;
    await act(async () => {
      result = await form.save();
    });
    expect(result).toEqual(saved);
    expect(updateGoal).toHaveBeenCalledTimes(1);
    expect(updateGoal).toHaveBeenCalledWith(WORKSPACE, goal().id, {
      name: "Visitors in Germany",
      connectionId: CONNECTION,
      metricKey: "demo.visitors",
      aggregation: "last",
      period: "this_month",
      dimensions: { country: "DE", device: "mobile", browser: "Safari" },
      displayCurrency: null,
      target: 3000,
      version: 4,
    });
    // Saved: clean, so the page may navigate without a question.
    expect(form.dirty).toBe(false);
  });

  it("an amount metric without a currency is refused at the Currency field and sends nothing", async () => {
    await mount(null);
    act(() => {
      form.setName("Ad budget");
      form.patch({ metricKey: "ads.spend", aggregation: "sum" });
      form.setTargetText("500");
    });
    expect(form.unit).toEqual({ kind: "currency_missing" });
    await act(async () => {
      expect(await form.save()).toBeNull();
    });
    expect(form.errors.currency).toBeTruthy();
    expect(createGoal).not.toHaveBeenCalled();
    act(() => form.patch({ displayCurrency: "EUR" }));
    expect(form.errors.currency).toBeUndefined();
  });

  it("a 409 sets conflict and keeps the input", async () => {
    const { ApiError } = await import("@/lib/api");
    updateGoal.mockRejectedValue(new ApiError(409, "version_conflict"));
    await mount(goal());
    act(() => {
      form.setName("Mine");
      form.setTargetText("4500");
    });
    await act(async () => {
      expect(await form.save()).toBeNull();
    });
    expect(form.conflict).toBe(true);
    expect(form.name).toBe("Mine");
    expect(form.targetText).toBe("4500");
    expect(form.dirty).toBe(true);
    expect(form.saving).toBe(false);
  });

  it("a name taken is told at the name; a double click sends once", async () => {
    const { ApiError } = await import("@/lib/api");
    let fail: (cause: unknown) => void = () => {};
    createGoal.mockReturnValue(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    await mount(null);
    act(() => {
      form.setName("Visitors");
      form.setTargetText("10");
    });
    let first: Promise<Goal | null> = Promise.resolve(null);
    let second: Goal | null = null;
    await act(async () => {
      first = form.save();
      second = await form.save();
    });
    expect(second).toBeNull();
    expect(createGoal).toHaveBeenCalledTimes(1);
    await act(async () => {
      fail(new ApiError(409, "goal_name_taken"));
      await first;
    });
    expect(form.conflict).toBe(false);
    expect(form.errors.name).toBeTruthy();
  });
});
