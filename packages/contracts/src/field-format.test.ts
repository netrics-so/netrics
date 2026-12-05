import { describe, expect, it } from "vitest";

import { DATASET_FIELD_FORMAT_MAX_DECIMALS } from "@netrics/connector-sdk";
import {
  DURATION_UNITS,
  FIELD_FORMAT_KINDS,
  FIELD_FORMAT_MAX_DECIMALS,
  PERCENT_BASES,
} from "@netrics/domain";

import { fieldFormatSchema } from "./field-format.js";

describe("fieldFormatSchema (#959)", () => {
  it.each([
    { kind: "number" },
    { kind: "number", decimals: 0 },
    { kind: "count" },
    { kind: "percent", base: "ratio" },
    { kind: "percent", base: "points", decimals: 6 },
    { kind: "currency" },
    { kind: "currency", currency: "EUR", decimals: 2 },
    { kind: "duration", unit: "min" },
  ])("accepts %j", (format) => {
    expect(fieldFormatSchema.parse(format)).toEqual(format);
  });
  it.each([
    { kind: "number", decimals: 7 },
    { kind: "number", decimals: 1.5 },
    { kind: "number", decimals: -1 },
    { kind: "count", decimals: 2 },
    { kind: "percent" },
    { kind: "percent", base: "fraction" },
    { kind: "currency", currency: "eur" },
    { kind: "currency", currency: "EURO" },
    { kind: "duration" },
    { kind: "duration", unit: "week" },
    { kind: "date" },
  ])("refuses %j", (format) => {
    expect(fieldFormatSchema.safeParse(format).success).toBe(false);
  });
});

describe("fieldFormatSchema and the domain (#959)", () => {
  it("allows the domain's decimals, bases and units", () => {
    expect(DATASET_FIELD_FORMAT_MAX_DECIMALS).toBe(FIELD_FORMAT_MAX_DECIMALS);
    for (const base of PERCENT_BASES)
      expect(
        fieldFormatSchema.safeParse({ kind: "percent", base }).success,
      ).toBe(true);
    for (const unit of DURATION_UNITS)
      expect(
        fieldFormatSchema.safeParse({ kind: "duration", unit }).success,
      ).toBe(true);
    for (const kind of FIELD_FORMAT_KINDS)
      expect(
        fieldFormatSchema.options.map((o) => o.shape.kind.value),
      ).toContain(kind);
  });
});
