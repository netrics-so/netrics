import { describe, expect, it } from "vitest";

import { backGuard } from "./back-guard";

// The wizard's browser-Back guard (plan Task 19): whether Back from
// where the page stands must ask, and which step the guard stands for (a
// new key re-arms it on the entry the page stands on).
const base = {
  created: false,
  stepDirty: false,
  draftDirty: false,
  backLeaves: false,
  entry: "connect|vercel|",
};

describe("backGuard", () => {
  it.each([
    ["nothing typed", {}, false],
    [
      "a draft typed, a wizard entry below: Back only walks a step",
      { draftDirty: true },
      false,
    ],
    [
      "a draft typed, no wizard entry below: Back leaves",
      { draftDirty: true, backLeaves: true },
      true,
    ],
    [
      "the step's own form typed, a wizard entry below",
      { stepDirty: true },
      true,
    ],
    [
      "the step's own form typed, no wizard entry below",
      { stepDirty: true, backLeaves: true },
      true,
    ],
    ["both typed", { stepDirty: true, draftDirty: true }, true],
    [
      "the source was created: nothing is left to lose",
      { created: true, stepDirty: true, draftDirty: true, backLeaves: true },
      false,
    ],
  ])("%s", (_, change, guarded) => {
    const result = backGuard({ ...base, ...change });
    expect(result.guarded).toBe(guarded);
    expect(result.entryKey === null).toBe(!guarded);
  });

  it("stands for the step the page shows: another step is another key", () => {
    const here = backGuard({ ...base, stepDirty: true });
    expect(
      backGuard({ ...base, stepDirty: true, entry: "connect|apple-ads|" })
        .entryKey,
    ).not.toBe(here.entryKey);
    // The same step keeps its key whatever else is typed and wherever it
    // stands: a guarded step whose place in the history is read anew
    // (Back landed, the router has not shown the step yet) is not armed
    // a second time.
    expect(
      backGuard({ ...base, stepDirty: true, draftDirty: true }).entryKey,
    ).toBe(here.entryKey);
    expect(
      backGuard({ ...base, stepDirty: true, backLeaves: true }).entryKey,
    ).toBe(here.entryKey);
  });
});
