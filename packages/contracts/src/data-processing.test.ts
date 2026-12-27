import { describe, expect, it } from "vitest";
import {
  DATASET_FIELD_ROLES,
  type DatasetFieldRole,
} from "@netrics/connector-sdk";
import type { DataFieldRole } from "@netrics/domain";
import {
  dataErrorResponseSchema,
  dataFieldViewSchema,
  isBlankKeyValue,
  MANUAL_KEY_ERROR_CODES,
  dataImpactQuerySchema,
  modelMeasureCellSchema,
  preparationNodeSchema,
  semanticModelDefinitionSchema,
} from "./data-processing.js";

describe("cast readings (#958)", () => {
  const cast = (read: unknown) => ({
    id: "c",
    type: "cast",
    input: "src",
    fieldId: "amount",
    to: "decimal",
    onError: "reject",
    ...(read === undefined ? {} : { read }),
  });
  it("accepts a cast with and without a reading", () => {
    expect(preparationNodeSchema.safeParse(cast(undefined)).success).toBe(true);
    expect(
      preparationNodeSchema.safeParse(
        cast({ decimalSeparator: ",", dateOrder: "mdy" }),
      ).success,
    ).toBe(true);
  });
  it("refuses unknown separators, orders and keys", () => {
    for (const read of [
      { decimalSeparator: " " },
      { dateOrder: "ymd" },
      { locale: "de" },
    ])
      expect(preparationNodeSchema.safeParse(cast(read)).success).toBe(false);
  });
});

const model = (measure: Record<string, unknown>) => ({
  version: 1,
  datasets: ["sales"],
  relationships: [],
  dimensions: [
    {
      id: "day",
      name: "Day",
      datasetId: "sales",
      fieldId: "date",
      timeAlignment: "reporting_date",
    },
  ],
  measures: [
    {
      id: "revenue",
      name: "Revenue",
      kind: "aggregate",
      datasetId: "sales",
      aggregate: { id: "revenue", name: "Revenue", op: "sum", fieldId: "x" },
    },
    { id: "windowed", name: "Windowed", ...measure },
  ],
});
const rolling = (unit: string, length: number) => ({
  kind: "rolling",
  baseMeasureId: "revenue",
  timeDimensionId: "day",
  window: { unit, length },
});
const offset = (unit: string, length: number, output = "value") => ({
  kind: "period_offset",
  baseMeasureId: "revenue",
  timeDimensionId: "day",
  offset: { unit, length },
  output,
});
const valid = (measure: Record<string, unknown>) =>
  semanticModelDefinitionSchema.safeParse(model(measure)).success;

describe("windowed measure contracts", () => {
  it("accepts rolling windows within each unit's bounds", () => {
    expect(valid(rolling("day", 1))).toBe(true);
    expect(valid(rolling("day", 366))).toBe(true);
    expect(valid(rolling("week", 53))).toBe(true);
    expect(valid(rolling("month", 12))).toBe(true);
  });

  it("rejects rolling lengths and units outside the bounds", () => {
    expect(valid(rolling("day", 0))).toBe(false);
    expect(valid(rolling("day", 367))).toBe(false);
    expect(valid(rolling("week", 54))).toBe(false);
    expect(valid(rolling("month", 13))).toBe(false);
    expect(valid(rolling("day", 1.5))).toBe(false);
    expect(valid(rolling("year", 1))).toBe(false);
    expect(valid(rolling("range", 1))).toBe(false);
  });

  it("accepts period offsets with every output and the year/range units", () => {
    for (const output of ["value", "change", "percent_change"])
      expect(valid(offset("month", 1, output))).toBe(true);
    expect(valid(offset("year", 1))).toBe(true);
    expect(valid(offset("range", 1))).toBe(true);
    expect(valid(offset("week", 53))).toBe(true);
  });

  it("rejects period offsets outside the bounds or with unknown outputs", () => {
    expect(valid(offset("year", 2))).toBe(false);
    expect(valid(offset("range", 2))).toBe(false);
    expect(valid(offset("day", 367))).toBe(false);
    expect(valid(offset("month", 1, "ratio"))).toBe(false);
    expect(
      valid({ ...offset("month", 1), window: { unit: "day", length: 7 } }),
    ).toBe(false);
  });

  it("carries the compared interval on measure cells", () => {
    const cell = {
      value: "5",
      type: "decimal",
      status: "ok",
      comparedTo: { from: "2026-09-01", to: "2026-09-30" },
    };
    expect(modelMeasureCellSchema.parse(cell)).toEqual(cell);
    expect(
      modelMeasureCellSchema.safeParse({
        ...cell,
        comparedTo: { from: "2026-09-01T00:00:00Z", to: "2026-09-30" },
      }).success,
    ).toBe(false);
  });
});

describe("dataImpactQuerySchema", () => {
  it("coerces a single measure id to a list", () => {
    expect(dataImpactQuerySchema.parse({ measureId: "revenue" })).toEqual({
      measureId: ["revenue"],
    });
    expect(
      dataImpactQuerySchema.parse({ measureId: ["revenue", "orders"] }),
    ).toEqual({ measureId: ["revenue", "orders"] });
    expect(dataImpactQuerySchema.parse({})).toEqual({});
  });
  it("rejects invalid measure ids", () => {
    expect(() => dataImpactQuerySchema.parse({ measureId: "1bad" })).toThrow();
    expect(() => dataImpactQuerySchema.parse({ other: "x" })).toThrow();
  });
});

describe("data field roles (dataset contract v1, ADR 0026)", () => {
  it("names the same roles as the SDK and the domain", () => {
    expect(dataFieldViewSchema.shape.role.unwrap().options).toEqual([
      ...DATASET_FIELD_ROLES,
    ]);
    // Compile-time: the domain type and the SDK type are the same union.
    const fromSdk: DataFieldRole[] = [...DATASET_FIELD_ROLES];
    const fromDomain: DatasetFieldRole[] = fromSdk;
    expect(fromDomain).toEqual(["image"]);
  });
});

describe("manual table key errors (#1170)", () => {
  it("names both codes", () => {
    expect(MANUAL_KEY_ERROR_CODES).toEqual({
      invalid: "data_key_invalid",
      notUnique: "data_key_not_unique",
    });
  });
  it("carries the key field, and the shared value", () => {
    expect(
      dataErrorResponseSchema.parse({
        error: "data_key_invalid",
        fieldId: "id",
      }),
    ).toEqual({ error: "data_key_invalid", fieldId: "id" });
    expect(
      dataErrorResponseSchema.parse({
        error: "data_key_not_unique",
        fieldId: "id",
        value: "a",
      }),
    ).toEqual({ error: "data_key_not_unique", fieldId: "id", value: "a" });
  });
  it("still reads an error without a value, and an old reader drops it", () => {
    expect(dataErrorResponseSchema.parse({ error: "x" })).toEqual({
      error: "x",
    });
    // The previous web app's schema had no `value`: it reads the new body.
    const previous = dataErrorResponseSchema.omit({ value: true });
    expect(
      previous.parse({
        error: "data_key_not_unique",
        fieldId: "id",
        value: "a",
      }),
    ).toEqual({ error: "data_key_not_unique", fieldId: "id" });
  });
  it("refuses a value past the key limit", () => {
    expect(
      dataErrorResponseSchema.safeParse({
        error: "data_key_not_unique",
        value: "x".repeat(1025),
      }).success,
    ).toBe(false);
  });
});

describe("a blank key value (#1170)", () => {
  it("is nothing but white space and invisible format characters", () => {
    for (const blank of ["", "  ", "​", " ", "﻿", "⁠\t"])
      expect(isBlankKeyValue(blank), JSON.stringify(blank)).toBe(true);
    for (const key of ["a", " a ", "a​b", "0"])
      expect(isBlankKeyValue(key), key).toBe(false);
  });
});
