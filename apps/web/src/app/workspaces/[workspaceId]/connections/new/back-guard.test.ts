import { describe, expect, it } from "vitest";

import { backGuard } from "./back-guard";

// The wizard's browser-Back guard (plan Task 19, fix round 2): whether
// Back from the entry the page stands on must ask, and which entry the
// guard stands for (a new key re-arms it there).
const base = {
  created: false,
  stepDirty: false,
  draftDirty: false,
  atFirstEntry: false,
  entry: "connect|vercel|",
};

describe("backGuard", () => {
  it.each([
    ["nothing typed", {}, false],
    [
      "a draft typed, on a later step: Back only walks a step",
      { draftDirty: true },
      false,
    ],
    [
      "a draft typed, on the wizard's first entry: Back leaves",
      { draftDirty: true, atFirstEntry: true },
      true,
    ],
    ["the step's own form typed, on a later step", { stepDirty: true }, true],
    [
      "the step's own form typed, on the first entry",
      { stepDirty: true, atFirstEntry: true },
      true,
    ],
    ["both typed", { stepDirty: true, draftDirty: true }, true],
    [
      "the source was created: nothing is left to lose",
      { created: true, stepDirty: true, draftDirty: true, atFirstEntry: true },
      false,
    ],
  ])("%s", (_, change, guarded) => {
    const result = backGuard({ ...base, ...change });
    expect(result.guarded).toBe(guarded);
    expect(result.entryKey === null).toBe(!guarded);
  });

  it("stands for the entry the page is on: another step or entry is another key", () => {
    const here = backGuard({ ...base, stepDirty: true });
    expect(
      backGuard({ ...base, stepDirty: true, entry: "connect|apple-ads|" })
        .entryKey,
    ).not.toBe(here.entryKey);
    // The same step on the first entry is another entry than on a later one.
    expect(
      backGuard({ ...base, stepDirty: true, atFirstEntry: true }).entryKey,
    ).not.toBe(here.entryKey);
    // Typing a draft as well does not move it.
    expect(
      backGuard({ ...base, stepDirty: true, draftDirty: true }).entryKey,
    ).toBe(here.entryKey);
  });
});
