// @vitest-environment jsdom
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Goal, WorkspaceMetric } from "@netrics/contracts";

import { initialBinding, targetUnit, type GoalBinding } from "@/lib/goals";
import { mountI18n } from "@/lib/i18n/test-render";
import { goalsEn } from "@/messages/goals/en";
import { click } from "@/test/interact";
import { byRole } from "@/test/roles";

import { goalRequest, useGoalForm, type GoalForm } from "./use-goal-form";

const createGoal = vi.fn();
const updateGoal = vi.fn();
const fetchGoal = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  fetchGoal: (...args: unknown[]) => fetchGoal(...args) as unknown,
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
      message: "tooLarge",
    });
    expect(
      goalRequest({ name: "Rate", targetText: "100", ...ratio }),
    ).toMatchObject({ ok: true, body: { target: 1 } });
    const count = bound(visitors);
    for (const [text, message] of [
      ["0", "range"],
      ["-5", "range"],
      ["abc", "format"],
      ["1e16", "format"],
      ["10000000000000000", "tooLarge"],
    ] as const)
      expect(
        goalRequest({ name: "Count", targetText: text, ...count }),
      ).toEqual({ ok: false, field: "target", message });
  });

  it("a thousands separator is read in the reader's language, never 1000 times too small", () => {
    const amount = bound(spend, { displayCurrency: "EUR" });
    const count = bound(visitors);
    const body = (targetText: string, locale: "en" | "de") =>
      goalRequest({ name: "Ad budget", targetText, locale, ...amount });
    expect(body("1,000", "en")).toMatchObject({
      ok: true,
      body: { target: 100_000 },
    });
    expect(body("1.000", "de")).toMatchObject({
      ok: true,
      body: { target: 100_000 },
    });
    expect(body("1.000,50", "de")).toMatchObject({
      ok: true,
      body: { target: 100_050 },
    });
    expect(body("1.000", "en")).toEqual({
      ok: false,
      field: "target",
      message: "ambiguous",
    });
    expect(body("1,000", "de")).toEqual({
      ok: false,
      field: "target",
      message: "ambiguous",
    });
    // Rounds to nothing in cents: said at Target, never sent.
    expect(body("0,001", "de")).toEqual({
      ok: false,
      field: "target",
      message: "precision",
    });
    expect(body("0,00", "de")).toEqual({
      ok: false,
      field: "target",
      message: "range",
    });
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
  // The way out is required: a gone goal's Banner never has an empty
  // button.
  void (() =>
    // @ts-expect-error `leave` is required
    useGoalForm({ workspaceId: WORKSPACE, goal: null, metrics: METRICS }));
  let form: GoalForm;
  let unmount: (() => Promise<void>) | null = null;
  let setGoal: (goal: Goal | null) => void = () => {};
  const onSaved = vi.fn();
  function Harness({ initial }: { initial: Goal | null }) {
    const [goal, set] = useState(initial);
    setGoal = set;
    form = useGoalForm({
      workspaceId: WORKSPACE,
      goal,
      metrics: METRICS,
      onSaved,
      leave: { label: "Close", onLeave: () => {} },
    });
    return form.conflict.banner;
  }
  async function mount(initial: Goal | null, locale: "en" | "de" = "en") {
    ({ unmount } = await mountI18n(
      createElement(Harness, { initial }),
      locale,
    ));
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

  it("a filter value too long is said as that, other filter problems in their own words", async () => {
    const errors = goalsEn.goals.flyout.errors;
    await mount(goal({ dimensions: { country: "D".repeat(201) } }));
    act(() => form.setName("Long"));
    await act(async () => {
      expect(await form.save()).toBeNull();
    });
    expect(form.errors.filters).toBe(errors.filterValueTooLong);
    act(() => form.patch({ dimensions: { "": "DE" } }));
    await act(async () => {
      expect(await form.save()).toBeNull();
    });
    expect(form.errors.filters).toBe(errors.filtersInvalid);
    expect(updateGoal).not.toHaveBeenCalled();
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
    expect(form.conflict.open).toBe(true);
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
    expect(form.conflict.open).toBe(false);
    expect(form.errors.name).toBeTruthy();
  });

  it("a saved decimal target shows with the reader's decimal mark and reads back unchanged", async () => {
    updateGoal.mockResolvedValue({ goal: goal() });
    await mount(goal({ target: 1234.5 }), "de");
    expect(form.targetText).toBe("1234,5");
    act(() => form.setName("Besucher DE"));
    await act(async () => {
      await form.save();
    });
    expect(updateGoal).toHaveBeenCalledWith(
      WORKSPACE,
      goal().id,
      expect.objectContaining({ target: 1234.5 }),
    );
  });

  it("an existing goal edited and put back is clean again", async () => {
    await mount(goal());
    act(() => {
      form.setName("Other");
      form.setTargetText("4000");
      form.patch({ dimensions: { country: "DE" } });
    });
    expect(form.dirty).toBe(true);
    act(() => {
      form.setName("Visitors DE");
      form.setTargetText("3000");
      form.patch({
        dimensions: { browser: "Safari", device: "mobile", country: "DE" },
      });
    });
    expect(form.dirty).toBe(false);
  });

  it("a failed save keeps the input and says why", async () => {
    updateGoal.mockRejectedValue(new Error("network down"));
    await mount(goal());
    act(() => form.setTargetText("4500"));
    await act(async () => {
      expect(await form.save()).toBeNull();
    });
    expect(form.error).toBeTruthy();
    expect(form.conflict.open).toBe(false);
    expect(form.targetText).toBe("4500");
    expect(form.dirty).toBe(true);
    // Not stuck: the next attempt sends again.
    updateGoal.mockResolvedValue({ goal: goal({ version: 5 }) });
    await act(async () => {
      await form.save();
    });
    expect(updateGoal).toHaveBeenCalledTimes(2);
  });

  it("a conflict opens the save conflict choice; Load theirs asks, then puts the newer version in place of the input (#1207)", async () => {
    const { ApiError } = await import("@/lib/api");
    updateGoal.mockRejectedValue(new ApiError(409, "version_conflict"));
    refresh.mockClear();
    await mount(goal());
    act(() => form.setTargetText("4500"));
    await act(async () => {
      await form.save();
    });
    expect(form.conflict.open).toBe(true);
    expect(form.error).toBe(null);
    expect(form.targetText).toBe("4500");
    // Save again does not overwrite: it shows the choice again.
    await act(async () => {
      expect(await form.save()).toBeNull();
    });
    expect(updateGoal).toHaveBeenCalledTimes(1);
    fetchGoal.mockResolvedValue({
      goal: goal({ version: 5, target: 5000, name: "Theirs" }),
    });
    await click(byRole("button", "Load theirs", byRole("alert")));
    await click(byRole("button", "Discard and load", byRole("alertdialog")));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(form.targetText).toBe("5000");
    expect(form.name).toBe("Theirs");
    expect(form.conflict.open).toBe(false);
    expect(form.dirty).toBe(false);
    // The list's older copy arriving late does not replace it.
    act(() => setGoal(goal()));
    expect(form.name).toBe("Theirs");
  });

  it("Save mine anyway after a conflict sends the input naming the version there now (#1207)", async () => {
    const { ApiError } = await import("@/lib/api");
    updateGoal.mockRejectedValueOnce(new ApiError(409, "version_conflict"));
    await mount(goal());
    act(() => form.setTargetText("4500"));
    await act(async () => {
      await form.save();
    });
    fetchGoal.mockResolvedValue({ goal: goal({ version: 9 }) });
    updateGoal.mockResolvedValueOnce({ goal: goal({ version: 10 }) });
    await click(byRole("button", "Save mine anyway", byRole("alert")));
    expect(updateGoal.mock.calls[1]![2]).toMatchObject({ version: 9 });
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ version: 10 }),
    );
    expect(form.conflict.open).toBe(false);
    expect(form.dirty).toBe(false);
  });

  it("Save mine anyway with a name taken meanwhile marks the name field, not the Banner alone (#1207 M-2)", async () => {
    const { ApiError } = await import("@/lib/api");
    updateGoal.mockRejectedValueOnce(new ApiError(409, "version_conflict"));
    await mount(goal());
    act(() => form.setTargetText("4500"));
    await act(async () => {
      await form.save();
    });
    fetchGoal.mockResolvedValue({ goal: goal({ version: 9 }) });
    updateGoal.mockRejectedValueOnce(new ApiError(409, "goal_name_taken"));
    await click(byRole("button", "Save mine anyway", byRole("alert")));
    expect(form.errors.name).toBeTruthy();
    expect(form.conflict.open).toBe(true);
    expect(byRole("alert").textContent).toContain(
      "Not saved: fix what is marked first.",
    );
  });

  it("a metric that left the source is an ordinary refusal of Save mine anyway, not 'deleted' (#1207 N-1)", async () => {
    const { ApiError } = await import("@/lib/api");
    updateGoal.mockRejectedValueOnce(new ApiError(409, "version_conflict"));
    await mount(goal());
    act(() => form.setTargetText("4500"));
    await act(async () => {
      await form.save();
    });
    fetchGoal.mockResolvedValue({ goal: goal({ version: 9 }) });
    updateGoal.mockRejectedValueOnce(
      new ApiError(400, "tile_metric_not_found"),
    );
    await click(byRole("button", "Save mine anyway", byRole("alert")));
    expect(document.body.textContent).not.toContain("deleted");
    expect(byRole("button", "Save mine anyway", byRole("alert"))).toBeTruthy();
    expect(form.conflict.open).toBe(true);
  });

  it("after a save, another click while the flyout closes sends nothing", async () => {
    createGoal.mockResolvedValue({ goal: goal() });
    await mount(null);
    act(() => {
      form.setName("Visitors");
      form.setTargetText("10");
    });
    await act(async () => {
      expect(await form.save()).not.toBeNull();
    });
    await act(async () => {
      expect(await form.save()).toBeNull();
    });
    expect(createGoal).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a number finer than the field shows", "demo.visitors", 1.23456],
    ["half a cent", "ads.spend", 12_345.5],
    ["a number that shows as 0", "demo.visitors", 0.00001],
  ])(
    "%s: a name-only save sends the stored target unchanged",
    async (_case, metricKey, target) => {
      const stored = goal({
        metricKey,
        aggregation: metricKey === "ads.spend" ? "sum" : "last",
        dimensions: metricKey === "ads.spend" ? { currency: "EUR" } : {},
        target,
      });
      updateGoal.mockResolvedValue({ goal: stored });
      await mount(stored);
      // Clean as it opened, whatever the field could show.
      expect(form.dirty).toBe(false);
      act(() => form.setName("Renamed"));
      await act(async () => {
        expect(await form.save()).not.toBeNull();
      });
      expect(form.errors).toEqual({});
      expect(updateGoal).toHaveBeenCalledWith(
        WORKSPACE,
        stored.id,
        expect.objectContaining({ name: "Renamed", target }),
      );
    },
  );

  it("a changed unit reads the untouched text in the new unit; changed back, the stored target is sent", async () => {
    // €1,000 in cents, shown "1000".
    const stored = goal({
      metricKey: "ads.spend",
      aggregation: "sum",
      dimensions: { currency: "EUR" },
      target: 100_000,
    });
    updateGoal.mockResolvedValue({ goal: stored });
    await mount(stored);
    expect(form.targetText).toBe("1000");
    // Yen have no minor unit: "1000" is 1,000, not the stored 100,000.
    act(() => form.patch({ dimensions: { currency: "JPY" } }));
    expect(form.unit).toEqual({ kind: "currency", currency: "JPY" });
    expect(form.dirty).toBe(true);
    await act(async () => {
      await form.save();
    });
    expect(updateGoal).toHaveBeenLastCalledWith(
      WORKSPACE,
      stored.id,
      expect.objectContaining({
        dimensions: { currency: "JPY" },
        target: 1000,
      }),
    );
  });

  it("a unit changed and changed back, the text untouched, sends the stored target", async () => {
    const stored = goal({ target: 1.23456 });
    updateGoal.mockResolvedValue({ goal: stored });
    await mount(stored);
    // To a ratio (the text would read as 1.2346 %) and back.
    act(() => form.patch({ metricKey: "demo.conversion" }));
    expect(form.unit).toEqual({ kind: "percent" });
    act(() => form.patch({ metricKey: "demo.visitors" }));
    expect(form.dirty).toBe(false);
    act(() => form.setName("Renamed"));
    await act(async () => {
      await form.save();
    });
    expect(updateGoal).toHaveBeenLastCalledWith(
      WORKSPACE,
      stored.id,
      expect.objectContaining({ target: 1.23456 }),
    );
  });

  it("a unit changed with the text untouched does not keep the stored target", async () => {
    const stored = goal({ target: 1.23456 });
    updateGoal.mockResolvedValue({ goal: stored });
    await mount(stored);
    act(() => form.patch({ metricKey: "demo.conversion" }));
    await act(async () => {
      await form.save();
    });
    // "1.2346" read as a percent: a share of 0.012346, not 1.23456.
    expect(updateGoal).toHaveBeenLastCalledWith(
      WORKSPACE,
      stored.id,
      expect.objectContaining({
        metricKey: "demo.conversion",
        target: 0.012346,
      }),
    );
  });

  it("a typed target replaces the stored one, read as typed", async () => {
    const stored = goal({ target: 1.23456 });
    updateGoal.mockResolvedValue({ goal: stored });
    await mount(stored);
    expect(form.targetText).toBe("1.2346");
    act(() => form.setTargetText("2"));
    expect(form.dirty).toBe(true);
    await act(async () => {
      await form.save();
    });
    expect(updateGoal).toHaveBeenCalledWith(
      WORKSPACE,
      stored.id,
      expect.objectContaining({ target: 2 }),
    );
  });
});

describe("what the contract refuses lands at its own field", () => {
  const count = bound(visitors);
  const request = (patch: Partial<GoalBinding>, name = "Visitors") =>
    goalRequest({
      name,
      targetText: "10",
      ...count,
      binding: { ...count.binding, ...patch } as GoalBinding,
    });
  it.each([
    ["the name", {}, "x".repeat(61), "name", "invalid"],
    [
      "the connection",
      { connectionId: "not-a-uuid" },
      undefined,
      "form",
      "invalid",
    ],
    ["the metric", { metricKey: "" }, undefined, "form", "invalid"],
    ["the period", { period: "someday" }, undefined, "form", "invalid"],
    ["the aggregation", { aggregation: "bogus" }, undefined, "form", "invalid"],
    [
      "the currency",
      { displayCurrency: "eur" },
      undefined,
      "currency",
      "invalid",
    ],
    // Its value too long: said as that (#1220), not as any filter problem.
    [
      "a filter",
      { dimensions: { country: "x".repeat(201) } },
      undefined,
      "filters",
      "valueTooLong",
    ],
    [
      "a filter's dimension",
      { dimensions: { "": "DE" } },
      undefined,
      "filters",
      "invalid",
    ],
  ] as const)("%s", (_case, patch, name, field, message) => {
    expect(request(patch as Partial<GoalBinding>, name ?? "Visitors")).toEqual({
      ok: false,
      field,
      message,
    });
  });
});
