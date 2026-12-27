// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { deferred, renderHook } from "../test-hook";
import { OptionListProvider, useOptionList } from "./use-option-list";

/*
 * One way to load a list the Studio offers (#1470): read once per key for
 * the session, a failure with its error and a retry, and an answer that
 * belongs to its key and to callers still mounted.
 */

let views: { unmount(): Promise<void> }[] = [];
afterEach(async () => {
  for (const view of views) await view.unmount();
  views = [];
});

/** One session: the Studio's provider around the caller. */
const session = (node: ReactNode) => (
  <OptionListProvider>{node}</OptionListProvider>
);

describe("useOptionList", () => {
  it("loads, then ready", async () => {
    const answer = deferred<string[]>();
    const load = vi.fn(() => answer.promise);
    const hook = await renderHook(() => useOptionList("goals", load), null);
    views.push(hook);
    expect(hook.current()).toMatchObject({
      options: [],
      status: "loading",
      error: null,
    });
    await hook.run(() => answer.resolve(["a", "b"]));
    expect(hook.current()).toMatchObject({
      options: ["a", "b"],
      status: "ready",
      error: null,
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("a failure gives failed and the error", async () => {
    const hook = await renderHook(
      () =>
        useOptionList("goals", () =>
          Promise.reject(new TypeError("Failed to fetch")),
        ),
      null,
    );
    views.push(hook);
    await hook.flush();
    expect(hook.current().status).toBe("failed");
    expect(hook.current().options).toEqual([]);
    expect(hook.current().error).toEqual(expect.any(String));
    expect(hook.current().error).not.toBe("");
  });

  it("retry loads again", async () => {
    const load = vi
      .fn<() => Promise<string[]>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(["a"]);
    const hook = await renderHook(() => useOptionList("goals", load), null);
    views.push(hook);
    await hook.flush();
    expect(hook.current().status).toBe("failed");
    await hook.run(() => hook.current().retry());
    expect(hook.current()).toMatchObject({ options: ["a"], status: "ready" });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("a second caller with the same key reads the cache", async () => {
    const load = vi.fn(async () => ["a"]);
    let second: string[] | null = null;
    function Later() {
      second = useOptionList("goals", load).options;
      return null;
    }
    // The first caller reads the list; a caller that comes later in the
    // session (another widget's field) reads it from the cache.
    const hook = await renderHook(
      (later: boolean) => {
        const list = useOptionList("goals", load);
        return { list, later };
      },
      false as boolean,
      { wrap: session, show: ({ later }) => (later ? <Later /> : null) },
    );
    views.push(hook);
    await hook.flush();
    expect(hook.current().list.options).toEqual(["a"]);
    await hook.rerender(true);
    await hook.flush();
    expect(second).toEqual(["a"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("an unmounted caller's answer is dropped", async () => {
    const late = deferred<string[]>();
    const signals: AbortSignal[] = [];
    const load = vi
      .fn<(signal: AbortSignal) => Promise<string[]>>()
      .mockImplementationOnce((signal) => {
        signals.push(signal);
        return late.promise;
      })
      .mockResolvedValueOnce(["fresh"]);
    let seen: string[] | null = null;
    function Caller() {
      seen = useOptionList("goals", load).options;
      return null;
    }
    // One session; the caller comes and goes inside it.
    const hook = await renderHook((shown: boolean) => shown, true as boolean, {
      wrap: session,
      show: (shown) => (shown ? <Caller /> : null),
    });
    views.push(hook);
    await hook.rerender(false);
    // Nobody waits for the read: it is aborted, and its late answer is
    // not kept for the session.
    expect(signals[0]!.aborted).toBe(true);
    await hook.run(() => late.resolve(["late"]));
    await hook.rerender(true);
    await hook.flush();
    expect(seen).toEqual(["fresh"]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("two callers mounting together share one read", async () => {
    const load = vi.fn(async () => ["a"]);
    let second: string[] | null = null;
    function Other() {
      second = useOptionList("goals", load).options;
      return null;
    }
    const hook = await renderHook(() => useOptionList("goals", load), null, {
      wrap: session,
      show: () => <Other />,
    });
    views.push(hook);
    await hook.flush();
    expect(hook.current().options).toEqual(["a"]);
    expect(second).toEqual(["a"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("one caller's retry reaches every caller of the key", async () => {
    const load = vi
      .fn<() => Promise<string[]>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(["a"]);
    let other: string | null = null;
    function Other() {
      other = useOptionList("goals", load).status;
      return null;
    }
    const hook = await renderHook(() => useOptionList("goals", load), null, {
      wrap: session,
      show: () => <Other />,
    });
    views.push(hook);
    await hook.flush();
    expect(other).toBe("failed");
    await hook.run(() => hook.current().retry());
    expect(other).toBe("ready");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("a failed refresh keeps the last good list", async () => {
    const load = vi
      .fn<() => Promise<string[]>>()
      .mockResolvedValueOnce(["a", "b"])
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const hook = await renderHook(() => useOptionList("models", load), null);
    views.push(hook);
    await hook.flush();
    await hook.run(() => hook.current().retry());
    expect(hook.current()).toMatchObject({
      status: "failed",
      options: ["a", "b"],
    });
  });

  it("an aborted read is not a failure: the next caller reads afresh", async () => {
    const first = deferred<string[]>();
    const load = vi
      .fn<(signal: AbortSignal) => Promise<string[]>>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(["b"]);
    const shown = await renderHook(
      (on: boolean) => useOptionList(on ? "goals" : "", load),
      true as boolean,
      { wrap: session },
    );
    views.push(shown);
    await shown.rerender(false);
    await shown.run(() => first.reject(new DOMException("", "AbortError")));
    await shown.rerender(true);
    await shown.flush();
    expect(shown.current()).toMatchObject({ options: ["b"], status: "ready" });
  });

  it("a slow answer for an earlier key never shows", async () => {
    const first = deferred<string[]>();
    const second = deferred<string[]>();
    const hook = await renderHook(
      (key: string) =>
        useOptionList(key, () =>
          key === "one" ? first.promise : second.promise,
        ),
      "one" as string,
    );
    views.push(hook);
    await hook.rerender("two");
    await hook.run(() => first.resolve(["old"]));
    expect(hook.current()).toMatchObject({ options: [], status: "loading" });
    await hook.run(() => second.resolve(["new"]));
    expect(hook.current()).toMatchObject({ options: ["new"], status: "ready" });
  });

  it('"" reads nothing', async () => {
    const load = vi.fn(async () => ["a"]);
    const hook = await renderHook(() => useOptionList("", load), null);
    views.push(hook);
    expect(hook.current()).toMatchObject({ options: [], status: "ready" });
    expect(load).not.toHaveBeenCalled();
  });
});
