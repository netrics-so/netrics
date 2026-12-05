import { describe, expect, it } from "vitest";
import {
  datasetRecordKey,
  datasetRetentionDays,
  sourceDatasetAuthoringSchema,
  sourceDatasetSchema,
  validateDatasetPage,
  type DatasetPage,
} from "./datasets.js";

const definitionInput = {
  key: "orders",
  name: "Orders",
  version: 1,
  keyFields: ["id"],
  grain: "one order",
  mode: "upsert",
  reportingField: "day",
  fields: [
    {
      id: "id",
      name: "ID",
      type: "string",
      nullable: false,
      classification: "internal",
    },
    {
      id: "amount",
      name: "Amount",
      type: "decimal",
      nullable: false,
      classification: "internal",
    },
    {
      id: "paid",
      name: "Paid",
      type: "boolean",
      nullable: false,
      classification: "internal",
    },
    {
      id: "day",
      name: "Day",
      type: "date",
      nullable: false,
      classification: "internal",
    },
    {
      id: "extra",
      name: "Extra",
      type: "json",
      nullable: true,
      classification: "internal",
    },
  ],
};
const definition = sourceDatasetSchema.parse(definitionInput);
const stringField = {
  id: "label",
  name: "Label",
  type: "string",
  nullable: true,
  classification: "internal",
};
function withField(field: Record<string, unknown>) {
  return { ...definitionInput, fields: [...definitionInput.fields, field] };
}
const values = {
  id: "one",
  amount: "12345678901234567890.12",
  paid: true,
  day: "2026-11-05",
  extra: { items: [1, null] },
};
function page(overrides: Partial<DatasetPage> = {}): DatasetPage {
  return {
    datasetKey: "orders",
    schemaVersion: 1,
    refreshKey: "r1",
    pageKey: "p1",
    previousPageKey: null,
    complete: true,
    records: [{ values }],
    ...overrides,
  };
}

describe("typed source datasets", () => {
  it("accepts the image role on a string field (SDK 0.2.17)", () => {
    const parsed = sourceDatasetSchema.parse(
      withField({
        id: "image_url",
        name: "Image",
        type: "string",
        nullable: true,
        classification: "public",
        role: "image",
      }),
    );
    expect(parsed.fields.at(-1)?.role).toBe("image");
  });
  it("refuses the image role on a non-string field and unknown roles", () => {
    expect(
      sourceDatasetSchema.safeParse(
        withField({ ...stringField, type: "integer", role: "image" }),
      ).success,
    ).toBe(false);
    expect(
      sourceDatasetSchema.safeParse(
        withField({ ...stringField, role: "video" }),
      ).success,
    ).toBe(false);
  });
  it("leaves fields without a role unchanged", () => {
    expect(
      "role" in sourceDatasetSchema.parse(definitionInput).fields[0]!,
    ).toBe(false);
  });
  it("requires a complete staged-page provenance reference", () => {
    const stagingId = "00000000-0000-4000-8000-000000000000";
    expect(() =>
      validateDatasetPage(definition, page({ stagingId })),
    ).toThrow();
    expect(() =>
      validateDatasetPage(definition, page({ stagingPageKey: "0" })),
    ).toThrow();
    expect(
      validateDatasetPage(definition, page({ stagingId, stagingPageKey: "0" }))
        .stagingId,
    ).toBe(stagingId);
  });
  it("preserves exact decimals and booleans without numeric coercion", () => {
    expect(validateDatasetPage(definition, page()).records[0]?.values).toEqual(
      values,
    );
    expect(datasetRetentionDays(definition)).toBe(30);
  });
  it.each([
    { amount: 1.2 },
    { amount: "1e4" },
    { amount: "NaN" },
    { amount: "1.1234567890123456789" },
    { paid: "true" },
    { day: "2026-02-30" },
    { extra: undefined },
    { unknown: "x" },
  ])("rejects incorrectly typed or undeclared source fields", (override) => {
    expect(() =>
      validateDatasetPage(
        definition,
        page({ records: [{ values: { ...values, ...override } }] }),
      ),
    ).toThrow();
  });
  it("requires every declared field, even when nullable", () => {
    const { extra: _extra, ...missing } = values;
    expect(() =>
      validateDatasetPage(definition, page({ records: [{ values: missing }] })),
    ).toThrow();
  });
  it("requires unique stable IDs and scalar non-null keys", () => {
    expect(
      sourceDatasetSchema.safeParse({
        ...definition,
        fields: [...definition.fields, definition.fields[0]],
      }).success,
    ).toBe(false);
    expect(
      sourceDatasetSchema.safeParse({ ...definition, keyFields: ["extra"] })
        .success,
    ).toBe(false);
    expect(
      sourceDatasetSchema.safeParse({ ...definition, keyFields: ["missing"] })
        .success,
    ).toBe(false);
  });
  it("requires an explicit bounded personal-data retention policy", () => {
    const personal = { ...definition.fields[0]!, classification: "personal" };
    expect(
      sourceDatasetSchema.safeParse({
        ...definition,
        fields: [personal, ...definition.fields.slice(1)],
      }).success,
    ).toBe(false);
    const valid = sourceDatasetSchema.parse({
      ...definition,
      fields: [
        { ...personal, retentionDays: 7 },
        ...definition.fields.slice(1),
      ],
    });
    expect(datasetRetentionDays(valid)).toBe(7);
  });
  it("checks authoritative replacement scope before accepting records", () => {
    const schema = sourceDatasetSchema.parse({
      ...definition,
      mode: "replace_window",
    });
    const scoped = page({
      window: {
        from: "2026-11-01",
        toExclusive: "2026-12-01",
        partition: { paid: true },
      },
    });
    expect(validateDatasetPage(schema, scoped).records).toHaveLength(1);
    expect(() =>
      validateDatasetPage(schema, {
        ...scoped,
        window: { ...scoped.window, partition: { paid: false } },
      }),
    ).toThrow();
    expect(() =>
      validateDatasetPage(schema, {
        ...scoped,
        window: { ...scoped.window, toExclusive: "2026-11-05" },
      }),
    ).toThrow();
    expect(() => validateDatasetPage(schema, page())).toThrow();
  });
  it("accepts tombstone keys only for upserts", () => {
    const deletion = page({
      records: [{ values: { id: "one" }, deleted: true }],
    });
    expect(validateDatasetPage(definition, deletion).records).toHaveLength(1);
    expect(() =>
      validateDatasetPage({ ...definition, mode: "append" }, deletion),
    ).toThrow();
  });
  it("bounds JSON depth, bytes, and record count without exposing content", () => {
    let nested: unknown = "private-customer-text";
    for (let i = 0; i < 10; i++) nested = { nested };
    expect(() =>
      validateDatasetPage(
        definition,
        page({ records: [{ values: { ...values, extra: nested } }] }),
      ),
    ).toThrow("Invalid dataset page structure");
    expect(() =>
      validateDatasetPage(
        definition,
        page({
          records: [
            { values: { ...values, id: "private-customer-text".repeat(5000) } },
          ],
        }),
      ),
    ).toThrow(/byte limit/);
    expect(() =>
      validateDatasetPage(
        definition,
        page({ records: Array.from({ length: 1001 }, () => ({ values })) }),
      ),
    ).toThrow("Invalid dataset page structure");
  });
  it("canonicalizes decimal keys and ignores editable display labels", () => {
    const keyed = { ...definition, keyFields: ["amount"] };
    expect(datasetRecordKey(keyed, { amount: "1.000" })).toBe(
      datasetRecordKey(keyed, { amount: "1" }),
    );
    expect(datasetRecordKey(keyed, { amount: "-0.0" })).toBe(
      datasetRecordKey(keyed, { amount: "0" }),
    );
    expect(datasetRecordKey({ ...definition, name: "Changed" }, values)).toBe(
      datasetRecordKey(definition, values),
    );
  });
});

it("compares timestamp windows by instant even when fractional precision differs", () => {
  const schema = sourceDatasetSchema.parse({
    ...definition,
    mode: "replace_window",
    reportingField: "day",
    fields: definition.fields.map((f) =>
      f.id === "day" ? { ...f, type: "timestamp" } : f,
    ),
  });
  const p = page({
    window: {
      from: "2026-11-05T00:00:00Z",
      toExclusive: "2026-11-05T00:00:01Z",
      partition: {},
    },
    records: [{ values: { ...values, day: "2026-11-05T00:00:00.500Z" } }],
  });
  expect(validateDatasetPage(schema, p).records).toHaveLength(1);
});

it("declares exact money and rejects fractional precision/currency mismatches", () => {
  const money = sourceDatasetSchema.parse({
    ...definition,
    fields: [
      ...definition.fields.map((f) =>
        f.id === "amount"
          ? { ...f, unit: "currency", scale: 2, currencyField: "currency" }
          : f,
      ),
      {
        id: "currency",
        name: "Currency",
        type: "string",
        nullable: false,
        classification: "internal",
      },
    ],
  });
  const p = page({ records: [{ values: { ...values, currency: "EUR" } }] });
  expect(validateDatasetPage(money, p).records).toHaveLength(1);
  expect(() =>
    validateDatasetPage(
      money,
      page({ records: [{ values: { ...values, currency: "eur" } }] }),
    ),
  ).toThrow("Invalid currency field");
  expect(() =>
    validateDatasetPage(
      money,
      page({
        records: [{ values: { ...values, currency: "EUR", amount: "1.001" } }],
      }),
    ),
  ).toThrow("Invalid dataset field type: amount");
  expect(
    sourceDatasetSchema.safeParse({
      ...money,
      fields: money.fields.map((f) =>
        f.id === "amount" ? { ...f, type: "number" } : f,
      ),
    }).success,
  ).toBe(false);
});

it("reads a currency field without a unit as currency, and refuses authoring one (#1024)", () => {
  const money = (unit?: string) => ({
    ...definition,
    fields: [
      ...definition.fields.map((f) =>
        f.id === "amount"
          ? {
              ...f,
              scale: 2,
              currencyField: "currency",
              ...(unit ? { unit } : {}),
            }
          : f,
      ),
      {
        id: "currency",
        name: "Currency",
        type: "string",
        nullable: false,
        classification: "internal",
      },
    ],
  });
  const amount = (parsed: { fields: { id: string; unit?: string }[] }) =>
    parsed.fields.find((f) => f.id === "amount")?.unit;
  // Contract v1 readers fill the unit in; a unit given stays.
  expect(amount(sourceDatasetSchema.parse(money()))).toBe("currency");
  for (const unit of ["currency", "currency_minor", "EUR_minor"]) {
    expect(amount(sourceDatasetSchema.parse(money(unit)))).toBe(unit);
    expect(amount(sourceDatasetAuthoringSchema.parse(money(unit)))).toBe(unit);
  }
  // A person authoring a table names it.
  const refused = sourceDatasetAuthoringSchema.safeParse(money());
  expect(refused.success).toBe(false);
  expect(refused.error?.issues.map((issue) => issue.message)).toContain(
    "A field with a currency field requires a unit",
  );
  // Both still check money: a float amount is refused either way.
  for (const schema of [sourceDatasetSchema, sourceDatasetAuthoringSchema])
    expect(
      schema.safeParse({
        ...money("currency"),
        fields: money("currency").fields.map((f) =>
          f.id === "amount" ? { ...f, type: "number" } : f,
        ),
      }).success,
    ).toBe(false);
});

it("preserves sub-millisecond timestamp identity and replacement boundaries", () => {
  const schema = sourceDatasetSchema.parse({
    ...definition,
    keyFields: ["day"],
    mode: "replace_window",
    fields: definition.fields.map((f) =>
      f.id === "day" ? { ...f, type: "timestamp" } : f,
    ),
  });
  const a = { ...values, day: "2026-11-05T00:00:00.000001Z" };
  const b = { ...values, day: "2026-11-05T00:00:00.000002Z" };
  expect(datasetRecordKey(schema, a)).not.toBe(datasetRecordKey(schema, b));
  expect(datasetRecordKey(schema, a)).toBe(
    datasetRecordKey(schema, { ...a, day: "2026-11-05T00:00:00.000001000Z" }),
  );
  const p = page({
    window: {
      from: "2026-11-05T00:00:00.000001Z",
      toExclusive: "2026-11-05T00:00:00.000002Z",
      partition: {},
    },
    records: [{ values: a }],
  });
  expect(validateDatasetPage(schema, p).records).toHaveLength(1);
  expect(() =>
    validateDatasetPage(schema, { ...p, records: [{ values: b }] }),
  ).toThrow("Record outside replacement window");
});

it("allows explicit indefinite retention or a customer-defined period without a fixed day ceiling", () => {
  const unlimited = sourceDatasetSchema.parse({
    ...definition,
    retentionDays: null,
  });
  expect(datasetRetentionDays(unlimited)).toBeNull();
  const long = sourceDatasetSchema.parse({
    ...definition,
    retentionDays: 10000,
  });
  expect(datasetRetentionDays(long)).toBe(10000);
  expect(
    datasetRetentionDays({
      ...unlimited,
      fields: unlimited.fields.map((f) =>
        f.id === "id"
          ? { ...f, classification: "personal", retentionDays: 730 }
          : f,
      ),
    }),
  ).toBe(730);
});
