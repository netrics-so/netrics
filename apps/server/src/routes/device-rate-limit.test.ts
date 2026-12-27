import { describe, expect, it } from "vitest";

import { createDeviceRateLimiter } from "./device-rate-limit.js";

describe("createDeviceRateLimiter", () => {
  it("refuses past the bucket and refills by the clock", () => {
    let now = 1_000_000;
    const take = createDeviceRateLimiter(
      { capacity: 2, refillPerSecond: 1 },
      { clock: () => now },
    );
    expect(take("a")).toEqual({ ok: true });
    expect(take("a")).toEqual({ ok: true });
    expect(take("a")).toEqual({ ok: false, retryAfterSeconds: 1 });
    expect(take("b")).toEqual({ ok: true });
    now += 1_000;
    expect(take("a")).toEqual({ ok: true });
  });

  it("a clock that goes back takes no tokens away", () => {
    let now = 1_000_000;
    const take = createDeviceRateLimiter(
      { capacity: 2, refillPerSecond: 1 },
      { clock: () => now },
    );
    // A day ahead (a test's faked clock, a wrong system clock), then back.
    now += 24 * 60 * 60 * 1000;
    expect(take("a")).toEqual({ ok: true });
    now -= 24 * 60 * 60 * 1000;
    expect(take("a")).toEqual({ ok: true });
    expect(take("a").ok).toBe(false);
  });
});
