import { describe, expect, it } from "vitest";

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
