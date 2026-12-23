import { describe, expect, it } from "vitest";

import { groupRuns } from "./group-runs";

describe("groupRuns", () => {
  it("joins consecutive entries of one group and keeps the order", () => {
    const runs = groupRuns([
      { id: 1, group: "A" },
      { id: 2, group: "A" },
      { id: 3 },
      { id: 4, group: "B" },
      { id: 5, group: "A" },
    ]);
    expect(
      runs.map((run) => [run.group, run.entries.map((e) => e.id)]),
    ).toEqual([
      ["A", [1, 2]],
      [undefined, [3]],
      ["B", [4]],
      ["A", [5]],
    ]);
  });

  it("is empty for no entries", () => {
    expect(groupRuns([])).toEqual([]);
  });
});
