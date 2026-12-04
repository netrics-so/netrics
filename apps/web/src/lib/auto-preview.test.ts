import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTO_PREVIEW_DELAY_MS,
  AUTO_PREVIEW_STORAGE_KEY,
  createPreviewScheduler,
  readAutoPreview,
  writeAutoPreview,
} from "./auto-preview";

/** A request the test answers by hand, with the signal it was given. */
function deferred() {
  const calls: Array<{
    label: string;
    signal: AbortSignal;
    resolve: (value: string) => void;
    reject: (failure: unknown) => void;
  }> = [];
  const task = (label: string) => (signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      calls.push({ label, signal, resolve, reject });
    });
  return { calls, task };
}

function setup() {
  const results: string[] = [],
    errors: unknown[] = [];
  let starts = 0;
  const scheduler = createPreviewScheduler<string>({
    onStart: () => starts++,
    onResult: (value) => results.push(value),
    onError: (failure) => errors.push(failure),
  });
  return { scheduler, results, errors, starts: () => starts };
}

describe("automatic preview scheduling (#950)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits for a pause in typing and then previews the last edit once", async () => {
    const { scheduler, results, starts } = setup();
    const { calls, task } = deferred();
    scheduler.schedule(task("G"));
    vi.advanceTimersByTime(AUTO_PREVIEW_DELAY_MS - 100);
    scheduler.schedule(task("GE"));
    vi.advanceTimersByTime(AUTO_PREVIEW_DELAY_MS - 100);
    scheduler.schedule(task("GER"));
    vi.advanceTimersByTime(AUTO_PREVIEW_DELAY_MS - 1);
    expect(calls).toHaveLength(0);
    expect(starts()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(calls.map((call) => call.label)).toEqual(["GER"]);
    expect(starts()).toBe(1);
    calls[0]!.resolve("GER");
    await vi.runAllTimersAsync();
    expect(results).toEqual(["GER"]);
  });

  it("aborts the request in flight when a newer edit arrives", async () => {
    const { scheduler, results } = setup();
    const { calls, task } = deferred();
    scheduler.schedule(task("old"));
    vi.advanceTimersByTime(AUTO_PREVIEW_DELAY_MS);
    expect(calls).toHaveLength(1);
    scheduler.schedule(task("new"));
    expect(calls[0]!.signal.aborted).toBe(true);
    vi.advanceTimersByTime(AUTO_PREVIEW_DELAY_MS);
    expect(calls[1]!.signal.aborted).toBe(false);
    calls[1]!.resolve("new");
    await vi.runAllTimersAsync();
    expect(results).toEqual(["new"]);
  });

  it("drops a response that arrives after a newer edit, even one the server finished", async () => {
    const { scheduler, results, errors } = setup();
    const { calls, task } = deferred();
    scheduler.schedule(task("old"), 0);
    scheduler.schedule(task("new"), 0);
    // The newer one answers first, then the superseded one arrives anyway.
    calls[1]!.resolve("new");
    await vi.runAllTimersAsync();
    calls[0]!.resolve("old");
    calls[0]!.reject(new Error("late"));
    await vi.runAllTimersAsync();
    expect(results).toEqual(["new"]);
    expect(errors).toEqual([]);
  });

  it("reports the failure of the current edit, never the abort of an old one", async () => {
    const { scheduler, results, errors } = setup();
    const { calls, task } = deferred();
    scheduler.schedule(task("old"), 0);
    scheduler.schedule(task("new"), 0);
    calls[0]!.reject(new DOMException("aborted", "AbortError"));
    const failure = new Error("expression_field_not_found");
    calls[1]!.reject(failure);
    await vi.runAllTimersAsync();
    expect(results).toEqual([]);
    expect(errors).toEqual([failure]);
  });

  it("cancels a waiting and a running preview without any callback", async () => {
    const { scheduler, results, errors, starts } = setup();
    const { calls, task } = deferred();
    scheduler.schedule(task("running"), 0);
    scheduler.cancel();
    expect(calls[0]!.signal.aborted).toBe(true);
    calls[0]!.resolve("running");
    scheduler.schedule(task("waiting"));
    scheduler.cancel();
    await vi.runAllTimersAsync();
    expect(calls).toHaveLength(1);
    expect(starts()).toBe(1);
    expect(results).toEqual([]);
    expect(errors).toEqual([]);
  });

  it("reports a task that throws before it returns a promise", async () => {
    const { scheduler, errors } = setup();
    const failure = new Error("sync");
    scheduler.schedule(() => {
      throw failure;
    }, 0);
    await vi.runAllTimersAsync();
    expect(errors).toEqual([failure]);
  });
});

describe("auto-preview switch", () => {
  function memory() {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      data,
    };
  }
  it("is on until this browser turns it off, and remembers the choice", () => {
    const storage = memory();
    expect(readAutoPreview(storage)).toBe(true);
    writeAutoPreview(storage, false);
    expect(storage.data.get(AUTO_PREVIEW_STORAGE_KEY)).toBe("off");
    expect(readAutoPreview(storage)).toBe(false);
    writeAutoPreview(storage, true);
    expect(readAutoPreview(storage)).toBe(true);
  });
  it("stays on when there is no storage or it throws", () => {
    const throwing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readAutoPreview(null)).toBe(true);
    expect(readAutoPreview(throwing)).toBe(true);
    expect(() => writeAutoPreview(throwing, false)).not.toThrow();
  });
});
