import { describe, expect, it } from "vitest";

import { backGuard, onFirstEntry } from "./back-guard";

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

describe("onFirstEntry", () => {
  const first = { index: 4, href: "/w/new" };

  it("is the wizard's first entry, by the history's index", () => {
    expect(
      onFirstEntry({
        first,
        here: { index: 4, href: "/w/new" },
        guardBase: null,
      }),
    ).toBe(true);
    expect(
      onFirstEntry({
        first,
        here: { index: 5, href: "/w/new?connector=vercel&step=connect" },
        guardBase: null,
      }),
    ).toBe(false);
  });

  it("counts the Back guard's extra entry above the first entry as the first entry", () => {
    // Armed on the first entry, the page stands one above it; a search
    // typed there changes its URL, not what it is.
    expect(
      onFirstEntry({
        first,
        here: { index: 5, href: "/w/new?q=vercel" },
        guardBase: { index: 4 },
      }),
    ).toBe(true);
    // The extra entry of a later step's guard is that step's.
    expect(
      onFirstEntry({
        first,
        here: { index: 7, href: "/w/new?connector=apple-ads" },
        guardBase: { index: 6 },
      }),
    ).toBe(false);
  });

  it("is the first entry before it is noted (the first render)", () => {
    expect(
      onFirstEntry({
        first: null,
        here: { index: 9, href: "/x" },
        guardBase: null,
      }),
    ).toBe(true);
  });

  it("without the Navigation API, compares the URL", () => {
    const noIndex = { index: null, href: "/w/new" };
    expect(
      onFirstEntry({
        first: noIndex,
        here: { index: null, href: "/w/new" },
        guardBase: null,
      }),
    ).toBe(true);
    expect(
      onFirstEntry({
        first: noIndex,
        here: { index: null, href: "/w/new?connector=vercel" },
        guardBase: null,
      }),
    ).toBe(false);
    // On the guard's extra entry, its base decides: a typed search moves
    // only the extra entry's URL.
    expect(
      onFirstEntry({
        first: noIndex,
        here: { index: null, href: "/w/new?q=x" },
        guardBase: { index: null, href: "/w/new" },
      }),
    ).toBe(true);
  });
});
