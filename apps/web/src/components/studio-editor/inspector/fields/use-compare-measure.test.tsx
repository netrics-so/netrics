// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  CompareMeasurePreview,
  CompareMeasureResponse,
  PublishedModelCatalog,
  WorkspaceMetric,
} from "@netrics/contracts";
import { COMPARE_MEASURE_REFUSALS } from "@netrics/domain";

import { ApiError } from "@/lib/api";
import {
  compareMeasureRequestOf,
  readSavedMeasure,
  savedMeasureOf,
  writeSavedMeasure,
  type CompareWidget,
} from "@/lib/compare-measure";

import { deferred, renderHook } from "../../test-hook";
import {
  useCompareMeasureBound,
  useCompareMeasureSave,
  type CompareMeasureBoundInput,
  type CompareMeasureSaveInput,
} from "./use-compare-measure";

// "Save as measure" of a compare widget (#508, web UI redesign, stage 5,
// Task 3): each step of the flow and each refusal, on the hook the view
// is rebuilt on. The server's answers are the test's.

const api = vi.hoisted(() => ({
  previewCompareMeasure: vi.fn(),
  createCompareMeasure: vi.fn(),
}));
vi.mock("@/lib/compare-measure", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/compare-measure")>()),
  ...api,
}));
const currencies = vi.hoisted(() => ({
  totals: null as Array<{ currency: string }> | null,
  asked: [] as Array<unknown>,
}));
vi.mock(
  "@/components/studio-editor/inspector/fields/use-metric-choices",
  () => ({
    useCurrencies: (_workspace: string, metric: unknown) => {
      currencies.asked.push(metric);
      return {
        totals: metric ? currencies.totals : null,
        error: null,
        list: { status: "ready", retry: () => undefined },
      };
    },
  }),
);
const reading = vi.hoisted(() => ({
  value: {
    data: null as { error?: string } | null,
    error: null as string | null,
  },
}));
vi.mock("@/components/studio/use-widget-data", () => ({
  useCompareMeasureData: () => reading.value,
}));

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const WORKSPACE = ID(1);
const MODEL = ID(30);

const signups = {
  connectionId: ID(9),
  connectionName: "Shop",
  key: "shop.signups",
  name: "Signups",
  description: "",
  kind: "delta",
  unit: "count",
  granularity: "day",
  dimensions: ["resource"],
  aggregations: ["sum", "avg"],
  better: "higher",
  role: "primary",
} as WorkspaceMetric;
const visits = { ...signups, key: "shop.visits", name: "Visits" };
const proceeds = {
  ...signups,
  key: "shop.proceeds",
  name: "Proceeds",
  unit: "currency_minor",
  dimensions: ["resource", "currency"],
} as WorkspaceMetric;

const widget: CompareWidget = {
  type: "compare",
  id: ID(20),
  x: 0,
  y: 0,
  w: 4,
  h: 3,
  title: null,
  connectionId: ID(9),
  metricKey: "shop.signups",
  aggregation: "sum",
  period: "last_7_days",
  dimensions: { resource: "app-1" },
  displayCurrency: null,
  resourceName: null,
  allResourcesName: null,
  denominator: {
    connectionId: ID(9),
    metricKey: "shop.visits",
    aggregation: "avg",
    dimensions: {},
    resourceName: null,
    allResourcesName: null,
  },
  options: { format: "percent", ratioLabel: "conversion", showChange: true },
};
const result: CompareMeasureResponse = {
  preparationId: ID(31),
  datasetId: `prepared:${ID(31)}:compare`,
  modelId: MODEL,
  modelVersion: 1,
  dateDimensionId: "date",
  measures: {
    numerator: "numerator",
    denominator: "denominator",
    ratio: "ratio",
    previous: "ratio_previous",
    change: "ratio_change",
  },
};
const preview: CompareMeasurePreview = {
  preparation: { name: "Conversion", steps: [] },
  model: { name: "Conversion" },
  dateDimensionId: "date",
  measures: {
    numerator: { id: "numerator", name: "Signups" },
    denominator: { id: "denominator", name: "Visits" },
    ratio: { id: "ratio", name: "Conversion" },
    previous: { id: "ratio_previous", name: "Conversion · previous period" },
    change: { id: "ratio_change", name: "Conversion · change (pt)" },
  },
  currency: null,
};
const published: PublishedModelCatalog["models"] = [
  {
    modelId: MODEL,
    modelName: "Conversion",
    measures: [{ id: "ratio", name: "Conversion" }],
    dimensions: [{ id: "date", name: "Date", type: "date" }],
  },
];

const bound: string[] = [];
const refreshed: number[] = [];
const input = (
  overrides: Partial<CompareMeasureSaveInput> = {},
): CompareMeasureSaveInput => ({
  widget,
  numerator: signups,
  denominator: visits,
  workspaceId: WORKSPACE,
  canPublish: true,
  models: [],
  onRefreshModels: () => refreshed.push(1),
  onBind: (saved) => bound.push(saved.modelId),
  ...overrides,
});

let hook: { unmount(): Promise<void> } | null = null;
async function mount(initial: CompareMeasureSaveInput) {
  const view = await renderHook(useCompareMeasureSave, initial);
  hook = view;
  return view;
}
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  bound.length = 0;
  refreshed.length = 0;
  currencies.totals = null;
  currencies.asked.length = 0;
});
afterEach(async () => {
  await hook?.unmount();
  hook = null;
});

describe("useCompareMeasureSave (#508)", () => {
  it("check: previews exactly the widget's request with the name, waiting while it loads", async () => {
    const view = await mount(input());
    expect(view.current().flow).toEqual({ step: "idle" });
    // The suggested name: the widget's ratio label.
    expect(view.current().name).toBe("conversion");
    await view.run(() => view.current().onName("Signup rate"));
    const answer = deferred<CompareMeasurePreview>();
    api.previewCompareMeasure.mockReturnValue(answer.promise);
    await view.run(() => view.current().onPreview(null));
    expect(view.current().flow).toEqual({ step: "checking", currency: null });
    const request = compareMeasureRequestOf(widget, "Signup rate", null);
    expect(api.previewCompareMeasure).toHaveBeenCalledWith(WORKSPACE, request);
    await view.run(() => answer.resolve(preview));
    expect(view.current().flow).toEqual({
      step: "preview",
      currency: null,
      request,
      preview,
    });
    // Back: to the name, nothing created.
    await view.run(() => view.current().onBack());
    expect(view.current().flow).toEqual({ step: "idle" });
    expect(api.createCompareMeasure).not.toHaveBeenCalled();
  });

  it("create: sends exactly the request previewed and keeps the draft for this widget", async () => {
    const view = await mount(input());
    api.previewCompareMeasure.mockResolvedValue(preview);
    await view.run(() => view.current().onPreview(null));
    const { request } = view.current().flow as { request: object };
    // The name typed after the preview is not what was previewed.
    await view.run(() => view.current().onName("Another"));
    const answer = deferred<CompareMeasureResponse>();
    api.createCompareMeasure.mockReturnValue(answer.promise);
    await view.run(() => view.current().onCreate());
    expect(view.current().flow).toMatchObject({
      step: "preview",
      creating: true,
    });
    expect(api.createCompareMeasure).toHaveBeenCalledWith(WORKSPACE, request);
    await view.run(() => answer.resolve(result));
    const saved = savedMeasureOf(result, widget, "conversion");
    expect(view.current().flow).toEqual({ step: "draft", saved });
    // Open the model: the draft is remembered in this tab.
    expect(readSavedMeasure(WORKSPACE, widget)).toEqual(saved);
    expect(view.current().published).toBeNull();
  });

  it("open the model, check again, bind once it is published", async () => {
    const saved = savedMeasureOf(result, widget, "Conversion");
    writeSavedMeasure(WORKSPACE, saved);
    // A draft compiled earlier in this tab is picked up.
    const view = await mount(input());
    expect(view.current().flow).toEqual({ step: "draft", saved });
    // Not published yet: still a draft, and the models are read again.
    await view.run(() => view.current().onCheckAgain());
    expect(view.current().flow).toEqual({
      step: "draft",
      saved,
      stillDraft: true,
    });
    expect(refreshed).toHaveLength(1);
    await view.run(() => view.current().onBind());
    expect(view.current().published).toBeNull();
    // Published in the other tab: offered for the binding.
    await view.rerender(input({ models: published }));
    expect(view.current().published).toEqual({ modelName: "Conversion" });
    await view.run(() => view.current().onBind());
    expect(bound).toEqual([MODEL, MODEL]);
  });

  it("start over: forgets the draft, for another name or currency", async () => {
    writeSavedMeasure(WORKSPACE, savedMeasureOf(result, widget, "Conversion"));
    const view = await mount(input());
    await view.run(() => view.current().onStartOver?.());
    expect(view.current().flow).toEqual({ step: "idle" });
    expect(readSavedMeasure(WORKSPACE, widget)).toBeNull();
  });

  it("bind: only a draft binds", async () => {
    const view = await mount(input());
    await view.run(() => view.current().onBind());
    expect(bound).toEqual([]);
  });

  for (const code of COMPARE_MEASURE_REFUSALS) {
    it(`refusal ${code}: the step says which, for preview and create`, async () => {
      const view = await mount(input());
      api.previewCompareMeasure.mockRejectedValue(new ApiError(400, code));
      await view.run(() => view.current().onPreview(null));
      expect(view.current().flow).toEqual({
        step: "refused",
        code,
        currency: null,
      });
      api.previewCompareMeasure.mockResolvedValue(preview);
      await view.run(() => view.current().onPreview(null));
      api.createCompareMeasure.mockRejectedValue(new ApiError(409, code));
      await view.run(() => view.current().onCreate());
      expect(view.current().flow).toEqual({
        step: "refused",
        code,
        currency: null,
      });
    });
  }

  it("another failure: the API's message", async () => {
    const view = await mount(input());
    api.previewCompareMeasure.mockRejectedValue(
      new ApiError(500, "internal_error"),
    );
    await view.run(() => view.current().onPreview(null));
    expect(view.current().flow).toMatchObject({ step: "failed" });
    expect(
      (view.current().flow as { message: string }).message.length,
    ).toBeGreaterThan(0);
  });

  it("an unpinned currency: offers the side's currencies and retries with the one pinned", async () => {
    currencies.totals = [{ currency: "EUR" }, { currency: "USD" }];
    const view = await mount(input({ numerator: proceeds }));
    // Nothing is read before the refusal asks for it.
    expect(view.current().currencies).toBeNull();
    api.previewCompareMeasure.mockRejectedValue(
      new ApiError(400, "compare_currency_unpinned"),
    );
    await view.run(() => view.current().onPreview(null));
    expect(view.current().currencies).toEqual(["EUR", "USD"]);
    expect(view.current().pin).toBe("EUR");
    await view.run(() => view.current().onPin("USD"));
    api.previewCompareMeasure.mockResolvedValue({
      ...preview,
      currency: "USD",
    });
    await view.run(() => view.current().onPreview(view.current().pin));
    expect(api.previewCompareMeasure).toHaveBeenLastCalledWith(
      WORKSPACE,
      compareMeasureRequestOf(widget, "conversion", "USD"),
    );
    expect(view.current().flow).toMatchObject({
      step: "preview",
      currency: "USD",
    });
  });
});

describe("useCompareMeasureBound (#508)", () => {
  const boundWidget = {
    ...widget,
    measure: {
      modelId: MODEL,
      dateDimensionId: "date",
      measureIds: {
        numerator: "numerator",
        denominator: "denominator",
        ratio: "ratio",
      },
    },
  } as CompareMeasureBoundInput["widget"];
  const boundInput = (
    models: PublishedModelCatalog["models"] = published,
  ): CompareMeasureBoundInput => ({
    widget: boundWidget,
    workspaceId: WORKSPACE,
    models,
    numerator: signups,
    denominator: undefined,
    onUnbind: () => undefined,
  });

  it("names the measure and keeps the inline definition", async () => {
    reading.value = { data: null, error: null };
    const view = await renderHook(useCompareMeasureBound, boundInput());
    hook = view;
    expect(view.current()).toMatchObject({
      modelId: MODEL,
      error: null,
      kept: { numerator: "Signups", denominator: "shop.visits" },
    });
    expect(view.current().bound.kind).not.toBe("unpublished");
  });

  it("words the reading's typed error, else the data error", async () => {
    reading.value = {
      data: { error: "compare_measure_not_numeric" },
      error: null,
    };
    const view = await renderHook(useCompareMeasureBound, boundInput());
    hook = view;
    expect(view.current().error).toBe(
      "A measure this widget uses doesn’t give a number.",
    );
    reading.value = { data: null, error: "Offline." };
    await view.rerender(boundInput());
    expect(view.current().error).toBe("Offline.");
  });

  it("an unpublished model: no numbers until it is", async () => {
    reading.value = { data: null, error: null };
    const view = await renderHook(useCompareMeasureBound, boundInput([]));
    hook = view;
    expect(view.current().bound.kind).toBe("unpublished");
  });
});
