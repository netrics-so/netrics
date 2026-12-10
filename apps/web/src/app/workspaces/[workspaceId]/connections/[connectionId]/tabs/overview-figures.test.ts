import { describe, expect, it } from "vitest";

import { rowsFigure } from "./overview-figures";

const run = (status: string, written: number) => ({
  status: status as "running" | "succeeded" | "failed" | "continued",
  observationsWritten: written,
});

describe("rowsFigure", () => {
  it("adds up the datasets' rows that are known", () => {
    expect(
      rowsFigure(
        [{ rowCount: 120 }, { rowCount: null }, { rowCount: 30 }],
        [run("succeeded", 5)],
      ),
    ).toEqual({ kind: "datasets", total: 150, datasets: 2 });
  });

  it("without datasets, takes the newest successful run, never a failed or running one", () => {
    expect(
      rowsFigure(
        [],
        [
          run("running", 0),
          run("failed", 0),
          run("failed", 0),
          run("succeeded", 42),
          run("succeeded", 7),
        ],
      ),
    ).toEqual({ kind: "lastRun", written: 42 });
    // A run that continued after a provider limit wrote rows too.
    expect(rowsFigure([], [run("failed", 0), run("continued", 9)])).toEqual({
      kind: "lastRun",
      written: 9,
    });
  });

  it("has no figure before a run succeeded", () => {
    expect(rowsFigure([], [run("failed", 0)])).toEqual({
      kind: "lastRun",
      written: null,
    });
    expect(rowsFigure([{ rowCount: null }], [])).toEqual({
      kind: "lastRun",
      written: null,
    });
  });
});
