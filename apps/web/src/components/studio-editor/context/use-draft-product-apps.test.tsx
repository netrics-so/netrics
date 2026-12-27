// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardDataFilter, ProductApps } from "@netrics/domain";

import { deferred, renderHook } from "../test-hook";
import { useDraftProductApps } from "./use-draft-product-apps";

// The draft's linked products (#777; web UI redesign, stage 5, Task 3):
// asked again when the models the filters map to change and after a save;
// unknown until then, the canvas using the last ones meanwhile.

const load = vi.hoisted(() => ({
  calls: [] as Array<{
    models: string[];
    resolve: (apps: { productApps: ProductApps }) => void;
    reject: (cause: unknown) => void;
  }>,
}));
vi.mock("@/lib/dashboard-data-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/dashboard-data-api")>()),
  loadProductApps: (_workspace: string, models: string[]) => {
    const answer = deferred<{ productApps: ProductApps }>();
    load.calls.push({ models, ...answer });
    return answer.promise;
  },
}));

const filter = (model: string): DashboardDataFilter => ({
  id: `f-${model}`,
  name: "App",
  type: "string",
  mode: "values",
  mappings: [{ modelId: model, dimensionId: "app" }],
  defaultValue: null,
});
const SAVED: ProductApps = { p1: ["saved-app"] };
const FIRST: ProductApps = { p1: ["app-a"] };
const SECOND: ProductApps = { p1: ["app-b"] };

type Args = Parameters<typeof useDraftProductApps>;
const hookOf = (args: Args) => useDraftProductApps(...args);

let view: { unmount(): Promise<void> } | null = null;
beforeEach(() => {
  load.calls.length = 0;
});
afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("useDraftProductApps (#777)", () => {
  it("is unknown until loaded, the saved dashboard's apps meanwhile", async () => {
    const hook = await renderHook(hookOf, [
      "ws",
      [filter("m1")],
      1,
      SAVED,
    ] as Args);
    view = hook;
    expect(hook.current()).toEqual({ apps: SAVED, known: null });
    expect(load.calls.map((call) => call.models)).toEqual([["m1"]]);
    await hook.run(() => load.calls[0]!.resolve({ productApps: FIRST }));
    expect(hook.current()).toEqual({ apps: FIRST, known: FIRST });
  });

  it("asks again when the mapped models change; the last answer stands in meanwhile, and a late one never shows", async () => {
    const hook = await renderHook(hookOf, [
      "ws",
      [filter("m1")],
      1,
      SAVED,
    ] as Args);
    view = hook;
    await hook.run(() => load.calls[0]!.resolve({ productApps: FIRST }));
    await hook.rerender(["ws", [filter("m2")], 1, SAVED] as Args);
    expect(hook.current()).toEqual({ apps: FIRST, known: null });
    // Changed again before the answer: the earlier answer is dropped.
    await hook.rerender(["ws", [filter("m3")], 1, SAVED] as Args);
    await hook.run(() => load.calls[1]!.resolve({ productApps: SECOND }));
    expect(hook.current().known).toBeNull();
    await hook.run(() => load.calls[2]!.resolve({ productApps: SECOND }));
    expect(hook.current()).toEqual({ apps: SECOND, known: SECOND });
  });

  it("asks again after a save, and stays unknown when loading fails", async () => {
    const hook = await renderHook(hookOf, [
      "ws",
      [filter("m1")],
      1,
      SAVED,
    ] as Args);
    view = hook;
    await hook.run(() => load.calls[0]!.resolve({ productApps: FIRST }));
    await hook.rerender(["ws", [filter("m1")], 2, SAVED] as Args);
    expect(load.calls).toHaveLength(2);
    expect(hook.current().known).toBeNull();
    await hook.run(() => load.calls[1]!.reject(new Error("offline")));
    expect(hook.current()).toEqual({ apps: FIRST, known: null });
  });

  it("knows at once that filters mapped to no model link no products", async () => {
    const hook = await renderHook(hookOf, ["ws", [], 1, SAVED] as Args);
    view = hook;
    await hook.flush();
    expect(load.calls).toEqual([]);
    expect(hook.current()).toEqual({ apps: {}, known: {} });
  });
});
