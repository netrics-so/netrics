import { afterEach, describe, expect, it, vi } from "vitest";

import { randomUuid } from "./uuid";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("random UUIDs (#879)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("makes version 4 UUIDs without crypto.randomUUID (plain HTTP)", () => {
    const { getRandomValues } = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: getRandomValues.bind(globalThis.crypto),
    });
    const made = new Set(Array.from({ length: 100 }, () => randomUuid()));
    expect(made.size).toBe(100);
    for (const id of made) expect(id).toMatch(UUID);
  });

  it("uses crypto.randomUUID where there is one", () => {
    expect(randomUuid()).toMatch(UUID);
  });
});
