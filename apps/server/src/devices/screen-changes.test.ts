import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createScreenChanges,
  reconnectDelayMs,
  type ScreenChangeSource,
} from "./screen-changes.js";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

function fakeSource() {
  let handlers: Parameters<ScreenChangeSource["start"]>[0] | null = null;
  const stop = vi.fn(async () => undefined);
  const source: ScreenChangeSource = {
    start(next) {
      handlers = next;
      return stop;
    },
  };
  return {
    source,
    stop,
    up: () => handlers!.onUp(),
    down: () => handlers!.onDown(),
    notify: (payload: string) => handlers!.onChange(payload),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("screen changes", () => {
  it("is live only while the listener is connected", async () => {
    const fake = fakeSource();
    const changes = createScreenChanges(fake.source);
    expect(changes.isLive()).toBe(false);
    fake.up();
    expect(changes.isLive()).toBe(true);
    fake.down();
    expect(changes.isLive()).toBe(false);
    fake.up();
    await changes.close();
    expect(changes.isLive()).toBe(false);
    expect(fake.stop).toHaveBeenCalledOnce();
  });

  it("wakes the waiters of the changed workspace only, once its writes settle", async () => {
    vi.useFakeTimers();
    const fake = fakeSource();
    const changes = createScreenChanges(fake.source, { settleMs: 200 });
    fake.up();
    const a = changes.wait(A, changes.generation(A), 25_000);
    const b = changes.wait(B, changes.generation(B), 1_000);
    const outcomes: string[] = [];
    void a.then((outcome) => outcomes.push(`a:${outcome}`));
    void b.then((outcome) => outcomes.push(`b:${outcome}`));

    fake.notify(A);
    fake.notify(A);
    await vi.advanceTimersByTimeAsync(100);
    expect(outcomes).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(outcomes).toEqual(["a:changed"]);
    await vi.advanceTimersByTimeAsync(800);
    expect(outcomes).toEqual(["a:changed", "b:timeout"]);
    await changes.close();
  });

  it("answers at once when the workspace changed since the given generation", async () => {
    const fake = fakeSource();
    const changes = createScreenChanges(fake.source);
    fake.up();
    const since = changes.generation(A);
    // A change between taking the generation and waiting (the build).
    fake.notify(A);
    expect(changes.generation(A)).not.toBe(since);
    expect(changes.generation(B)).toBe(changes.generation(B));
    await expect(changes.wait(A, since, 25_000)).resolves.toBe("changed");
    await changes.close();
  });

  it("counts everything as changed after a reconnect", async () => {
    vi.useFakeTimers();
    const fake = fakeSource();
    const changes = createScreenChanges(fake.source);
    fake.up();
    const since = changes.generation(A);
    const waiting = changes.wait(A, since, 25_000);
    fake.down();
    // Notifications sent while down are lost; the reconnect covers them.
    fake.up();
    await expect(waiting).resolves.toBe("changed");
    expect(changes.generation(A)).not.toBe(since);
    await changes.close();
  });

  it("ignores payloads that are not a workspace id", async () => {
    vi.useFakeTimers();
    const fake = fakeSource();
    const changes = createScreenChanges(fake.source);
    fake.up();
    const before = changes.generation(A);
    fake.notify("not-a-uuid");
    fake.notify("");
    expect(changes.generation(A)).toBe(before);
    fake.notify(A.toUpperCase());
    expect(changes.generation(A)).not.toBe(before);
    await changes.close();
  });

  it("ends a wait when its client goes away or the process shuts down", async () => {
    const fake = fakeSource();
    const changes = createScreenChanges(fake.source);
    fake.up();
    const gone = new AbortController();
    const waiting = changes.wait(A, changes.generation(A), 25_000, gone.signal);
    gone.abort();
    await expect(waiting).resolves.toBe("aborted");

    const other = changes.wait(B, changes.generation(B), 25_000);
    await changes.close();
    await expect(other).resolves.toBe("aborted");
    await expect(changes.wait(A, changes.generation(A), 1000)).resolves.toBe(
      "aborted",
    );
  });

  it("backs off reconnecting up to 30 s", () => {
    expect(reconnectDelayMs(1)).toBe(1000);
    expect(reconnectDelayMs(2)).toBe(2000);
    expect(reconnectDelayMs(5)).toBe(16_000);
    expect(reconnectDelayMs(10)).toBe(30_000);
  });
});
