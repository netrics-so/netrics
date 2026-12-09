import { describe, expect, it } from "vitest";

import {
  SPLIT_MAX,
  SPLIT_MIN,
  SPLIT_STEP,
  clampRatio,
  ratioAfterKey,
} from "./split-ratio";

describe("clampRatio", () => {
  it("keeps the start pane between a quarter and three quarters", () => {
    expect(clampRatio(0)).toBe(SPLIT_MIN);
    expect(clampRatio(1)).toBe(SPLIT_MAX);
    expect(clampRatio(0.4)).toBe(0.4);
    expect(clampRatio(-Infinity)).toBe(SPLIT_MIN);
    expect(clampRatio(Infinity)).toBe(SPLIT_MAX);
  });

  it("falls back to an even split for NaN", () => {
    expect(clampRatio(Number.NaN)).toBe(0.5);
  });

  it("rounds away floating point noise", () => {
    expect(clampRatio(0.1 + 0.2 + 0.24)).toBe(0.54);
  });
});

describe("ratioAfterKey", () => {
  it("moves by a step with the arrow keys", () => {
    expect(SPLIT_STEP).toBe(0.02);
    expect(ratioAfterKey(0.5, "ArrowRight")).toBe(0.52);
    expect(ratioAfterKey(0.5, "ArrowLeft")).toBe(0.48);
  });

  it("jumps to the limits with Home and End", () => {
    expect(ratioAfterKey(0.5, "Home")).toBe(SPLIT_MIN);
    expect(ratioAfterKey(0.5, "End")).toBe(SPLIT_MAX);
  });

  it("stops at the limits", () => {
    expect(ratioAfterKey(SPLIT_MAX, "ArrowRight")).toBe(SPLIT_MAX);
    expect(ratioAfterKey(SPLIT_MIN, "ArrowLeft")).toBe(SPLIT_MIN);
    expect(ratioAfterKey(SPLIT_MAX, "End")).toBe(SPLIT_MAX);
    expect(ratioAfterKey(SPLIT_MIN, "Home")).toBe(SPLIT_MIN);
    expect(ratioAfterKey(0.74, "ArrowRight")).toBe(SPLIT_MAX);
    expect(ratioAfterKey(0.26, "ArrowLeft")).toBe(SPLIT_MIN);
  });

  it("leaves the ratio alone for any other key", () => {
    expect(ratioAfterKey(0.6, "ArrowUp")).toBe(0.6);
    expect(ratioAfterKey(0.6, "Enter")).toBe(0.6);
    expect(ratioAfterKey(0.6, "a")).toBe(0.6);
  });
});
