import { describe, expect, it } from "vitest";

import { nextSheet } from "./use-sheet-follow";

// The tablet's inspector sheet follows the selection (spec "Tablet"; web UI
// redesign, stage 5, Task 8): every row of the rule.

describe("nextSheet", () => {
  it("opens peeking", () => {
    for (const current of ["peek", "half", "full"] as const)
      for (const collapsed of [false, true])
        expect(nextSheet(current, "open", collapsed)).toBe("peek");
  });

  it("a selection moves a peeking sheet to half", () => {
    expect(nextSheet("peek", "select", false)).toBe("half");
  });

  it("not when the person collapsed it to peek within the last selection", () => {
    expect(nextSheet("peek", "select", true)).toBe("peek");
  });

  it("never moves a sheet at half or full", () => {
    for (const collapsed of [false, true]) {
      expect(nextSheet("half", "select", collapsed)).toBe("half");
      expect(nextSheet("full", "select", collapsed)).toBe("full");
    }
  });

  it("deselecting leaves it where it is", () => {
    for (const current of ["peek", "half", "full"] as const)
      for (const collapsed of [false, true])
        expect(nextSheet(current, "deselect", collapsed)).toBe(current);
  });
});
