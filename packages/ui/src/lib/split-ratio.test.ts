import { describe, expect, it } from "vitest";

import {
  SPLIT_MAX,
  SPLIT_MIN,
  SPLIT_STEP,
  WIDTH_STEP,
  clampRatio,
  clampWidth,
  ratioAfterKey,
  widthAfterKey,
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

const LIMITS = [304, 480] as const;

describe("clampWidth", () => {
  it("keeps a width inside its limits, in whole px", () => {
    expect(clampWidth(352, LIMITS)).toBe(352);
    expect(clampWidth(100, LIMITS)).toBe(304);
    expect(clampWidth(900, LIMITS)).toBe(480);
    expect(clampWidth(-Infinity, LIMITS)).toBe(304);
    expect(clampWidth(Infinity, LIMITS)).toBe(480);
    expect(clampWidth(351.6, LIMITS)).toBe(352);
  });

  it("falls back to the minimum for NaN", () => {
    expect(clampWidth(Number.NaN, LIMITS)).toBe(304);
  });
});

describe("widthAfterKey", () => {
  it("follows the arrow by 16 px: ArrowLeft widens a pane at the end, ArrowRight narrows it", () => {
    expect(WIDTH_STEP).toBe(16);
    expect(widthAfterKey(352, "ArrowLeft", LIMITS)).toBe(368);
    expect(widthAfterKey(352, "ArrowRight", LIMITS)).toBe(336);
  });

  it("takes another step", () => {
    expect(widthAfterKey(352, "ArrowLeft", LIMITS, 8)).toBe(360);
  });

  it("jumps to the limits with Home and End, and stops there", () => {
    expect(widthAfterKey(352, "Home", LIMITS)).toBe(304);
    expect(widthAfterKey(352, "End", LIMITS)).toBe(480);
    expect(widthAfterKey(472, "ArrowLeft", LIMITS)).toBe(480);
    expect(widthAfterKey(480, "ArrowLeft", LIMITS)).toBe(480);
    expect(widthAfterKey(310, "ArrowRight", LIMITS)).toBe(304);
    expect(widthAfterKey(304, "ArrowRight", LIMITS)).toBe(304);
  });

  it("leaves the width alone for any other key", () => {
    expect(widthAfterKey(352, "ArrowUp", LIMITS)).toBe(352);
    expect(widthAfterKey(352, "Enter", LIMITS)).toBe(352);
  });
});
