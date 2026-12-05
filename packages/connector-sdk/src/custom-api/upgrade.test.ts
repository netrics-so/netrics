import { readFileSync, readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  assertCustomApiDocumentFits,
  CUSTOM_API_LIMITS,
  CUSTOM_API_SCHEMA_VERSION,
  CUSTOM_API_UPGRADES,
  CustomApiDefinitionError,
  customApiDefinitionSchema,
  readStoredCustomApiDefinition,
  upgradeCustomApiDefinition,
} from "./definition.js";

const fixturesDir = new URL("./fixtures/", import.meta.url);
const fixture = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`${name}.json`, fixturesDir), "utf8"));
const fixturesFor = (version: number) =>
  readdirSync(fixturesDir)
    .filter((file) => file.startsWith(`v${version}-`) && file.endsWith(".json"))
    .map((file) => file.replace(/\.json$/, ""));

describe("upgradeCustomApiDefinition", () => {
  it("returns a current document unchanged except defaults", () =>
    expect(upgradeCustomApiDefinition(fixture("v3-shop"))).toEqual(
      customApiDefinitionSchema.parse(fixture("v3-shop")),
    ));

  it("refuses a newer schema version", () =>
    expect(() =>
      upgradeCustomApiDefinition({
        ...fixture("v1-shop"),
        schemaVersion: CUSTOM_API_SCHEMA_VERSION + 1,
      }),
    ).toThrow(expect.objectContaining({ code: "unsupported_schema_version" })));

  it("upgrades version 1 by changing only the version (ADR 0030 §5)", () => {
    for (const name of fixturesFor(1)) {
      const raw = fixture(name);
      const upgraded = CUSTOM_API_UPGRADES[1]!(raw);
      expect(upgraded).toEqual({ ...raw, schemaVersion: 2 });
      // No method or any other default is written into a stream.
      const parsed = upgradeCustomApiDefinition(raw);
      for (const stream of parsed.streams) {
        expect(stream.request).not.toHaveProperty("method");
        expect(stream.request).not.toHaveProperty("body");
      }
    }
  });

  it("upgrades version 2 by filling in the unit of amounts with a currency field (#1024)", () => {
    const amount = (doc: { streams: { fields: { id: string }[] }[] }) =>
      doc.streams[0]!.fields.find((field) => field.id === "revenue");
    const raw = fixture("v2-shop") as never;
    expect(amount(raw)).not.toHaveProperty("unit");
    const upgraded = CUSTOM_API_UPGRADES[2]!(raw);
    expect(upgraded).toEqual(fixture("v3-shop"));
    expect(amount(upgradeCustomApiDefinition(raw) as never)).toMatchObject({
      unit: "currency",
      currencyField: "currency",
    });
    // A unit given stays; the step reads any shape without throwing.
    const minor = structuredClone(fixture("v2-shop")) as {
      streams: { fields: Record<string, unknown>[] }[];
    };
    minor.streams[0]!.fields[2]!.unit = "currency_minor";
    expect(
      amount(CUSTOM_API_UPGRADES[2]!(minor) as never) as unknown,
    ).toMatchObject({ unit: "currency_minor" });
    for (const odd of [{ streams: 3 }, { streams: [1, { fields: "x" }] }])
      expect(CUSTOM_API_UPGRADES[2]!({ schemaVersion: 2, ...odd })).toEqual({
        schemaVersion: 3,
        ...odd,
      });
    // Since version 3 an amount names its unit.
    expect(() =>
      upgradeCustomApiDefinition({ ...fixture("v2-shop"), schemaVersion: 3 }),
    ).toThrow(
      expect.objectContaining({
        issues: expect.arrayContaining([
          expect.objectContaining({ code: "money_unit" }),
        ]),
      }),
    );
  });

  it("reads a boundary-sized version 1 document after the upgrade", () => {
    const raw = fixture("v1-boundary");
    const bytes = (value: unknown) =>
      Buffer.byteLength(JSON.stringify(value), "utf8");
    expect(bytes(raw)).toBe(CUSTOM_API_LIMITS.documentBytes);
    // The units filled in (#1024) make it larger than the limit; it was
    // stored within it, so it still reads.
    const upgraded = upgradeCustomApiDefinition(raw);
    expect(upgraded.schemaVersion).toBe(CUSTOM_API_SCHEMA_VERSION);
    expect(bytes(upgraded)).toBeGreaterThan(CUSTOM_API_LIMITS.documentBytes);
    expect(readStoredCustomApiDefinition(raw)).toEqual(upgraded);
    // Saving it as it is now would not fit.
    expect(() => assertCustomApiDocumentFits(upgraded)).toThrow(
      expect.objectContaining({
        issues: [expect.objectContaining({ code: "document_too_large" })],
      }),
    );
    // One byte more is over the limit as stored.
    const over = structuredClone(raw);
    over.name = `${String(over.name)}x`;
    expect(() => upgradeCustomApiDefinition(over)).toThrow(
      expect.objectContaining({ code: "invalid" }),
    );
  });

  it.each<[unknown, string, string]>([
    [null, "not_an_object", ""],
    [[], "not_an_object", ""],
    ["x", "not_an_object", ""],
    [{ schemaVersion: "1" }, "unsupported_schema_version", "schemaVersion"],
    [{ schemaVersion: 0 }, "unsupported_schema_version", "schemaVersion"],
    [{ schemaVersion: 1.5 }, "unsupported_schema_version", "schemaVersion"],
    [{}, "unsupported_schema_version", "schemaVersion"],
  ])("refuses %j with one issue to mark", (raw, code, path) => {
    try {
      upgradeCustomApiDefinition(raw);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(CustomApiDefinitionError);
      const e = error as CustomApiDefinitionError;
      expect(e.code).toBe(code);
      expect(e.issues).toEqual([{ path, code: "invalid", message: e.message }]);
    }
  });

  it("refuses an oversized document before parsing it", () => {
    const raw = {
      ...fixture("v1-shop"),
      // Unknown and over the size limit, with a __proto__ key: only the
      // size is reported, so neither the key walk nor the parse ran.
      ...JSON.parse('{"__proto__":{"x":1}}'),
      padding: "x".repeat(300_000),
    };
    try {
      upgradeCustomApiDefinition(raw);
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({
        code: "invalid",
        issues: [{ path: "", code: "document_too_large" }],
      });
    }
  });

  it("reports issues of an invalid current document", () => {
    try {
      upgradeCustomApiDefinition({ ...fixture("v1-shop"), environments: [] });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(CustomApiDefinitionError);
      const { code, issues } = error as CustomApiDefinitionError;
      expect(code).toBe("invalid");
      expect(issues).toContainEqual(
        expect.objectContaining({ path: "environments", code: "invalid" }),
      );
    }
  });

  it("has a fixture for every older version", () => {
    // Every key n of CUSTOM_API_UPGRADES needs fixtures/v<n>-*.json that upgrade to a valid current document.
    for (const version of Object.keys(CUSTOM_API_UPGRADES).map(Number)) {
      expect(version).toBeLessThan(CUSTOM_API_SCHEMA_VERSION);
      expect(fixturesFor(version).length).toBeGreaterThan(0);
      for (const name of fixturesFor(version))
        expect(upgradeCustomApiDefinition(fixture(name)).schemaVersion).toBe(
          CUSTOM_API_SCHEMA_VERSION,
        );
    }
    expect(fixturesFor(CUSTOM_API_SCHEMA_VERSION).length).toBeGreaterThan(0);
  });

  it("does not modify its input", () => {
    const raw = fixture("v1-all-auth");
    const before = JSON.stringify(raw);
    upgradeCustomApiDefinition(raw);
    expect(JSON.stringify(raw)).toBe(before);
  });
});

describe("readStoredCustomApiDefinition", () => {
  it("reads a stored document a later rule rejects", () => {
    // Saved before secret variables could not be named like a credential.
    const stored = {
      ...fixture("v1-shop"),
      variables: [{ id: "token", label: "Token", secret: true }],
    };
    expect(() => upgradeCustomApiDefinition(stored)).toThrow(
      CustomApiDefinitionError,
    );
    const read = readStoredCustomApiDefinition(stored);
    expect(read.variables).toEqual([
      { id: "token", label: "Token", secret: true },
    ]);
    expect(read.defaults.timeZone).toBe("UTC");
  });

  it("still refuses a document without the shape", () => {
    expect(() =>
      readStoredCustomApiDefinition({ ...fixture("v1-shop"), streams: 3 }),
    ).toThrow(CustomApiDefinitionError);
    expect(() => readStoredCustomApiDefinition({ schemaVersion: 9 })).toThrow(
      expect.objectContaining({ code: "unsupported_schema_version" }),
    );
  });
});
