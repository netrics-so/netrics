import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { dataErrorResponseSchema } from "@netrics/contracts";
import { sourceDatasetSchema } from "@netrics/contracts";

import { createItemsFixture, type ItemsFixture } from "../test-items.js";
import { manualKeyProblem } from "./manual-keys.js";

// A manual table's keys (#1170): an empty or blank key value is refused
// with 400 data_key_invalid, a key value two rows share with 409
// data_key_not_unique naming the key field and the value, on every route
// that saves one: the whole table, and the pages of a staged save.

const definition = (keyFields: string[] = ["id"]) => ({
  key: "keys_" + randomUUID().slice(0, 8),
  name: "Keys",
  version: 1,
  mode: "snapshot" as const,
  grain: "one row",
  keyFields,
  fields: [
    {
      id: "id",
      name: "ID",
      type: "string" as const,
      nullable: false,
      classification: "internal" as const,
    },
    {
      id: "note",
      name: "Note",
      type: "string" as const,
      // A key field allows no missing value.
      nullable: !keyFields.includes("note"),
      classification: "internal" as const,
    },
  ],
});
const rows = (...entries: [string, string | null][]) =>
  entries.map(([id, note]) => ({ values: { id, note } }));

describe("manualKeyProblem", () => {
  const parsed = sourceDatasetSchema.parse(definition());
  it("finds a blank key and a shared one, and nothing in distinct keys", () => {
    expect(manualKeyProblem(parsed, rows(["a", null], ["b", null]))).toBe(null);
    expect(manualKeyProblem(parsed, rows(["a", null], ["  ", null]))).toEqual({
      code: "data_key_invalid",
      fieldId: "id",
    });
    expect(
      manualKeyProblem(parsed, rows(["a", "one"], ["a", "secret note"])),
    ).toEqual({ code: "data_key_not_unique", fieldId: "id", value: "a" });
  });
  it("counts an identical row twice, and leaves removal markers out", () => {
    expect(manualKeyProblem(parsed, rows(["a", "x"], ["a", "x"]))).toEqual({
      code: "data_key_not_unique",
      fieldId: "id",
      value: "a",
    });
    expect(
      manualKeyProblem(parsed, [
        { values: { id: "a", note: null }, deleted: true },
        { values: { id: "a", note: null } },
      ]),
    ).toBe(null);
  });
  it("counts a key of only zero-width or non-breaking spaces as blank", () => {
    for (const blank of ["\u200b", "\u00a0", "\ufeff", " \u200b\u00a0\ufeff "])
      expect(manualKeyProblem(parsed, rows([blank, null])), blank).toEqual({
        code: "data_key_invalid",
        fieldId: "id",
      });
    // A real key with such a character in it is a key.
    expect(manualKeyProblem(parsed, rows(["a\u00a0b", null]))).toBe(null);
  });
  it("shortens a long shared value to the error body's limit, visibly", () => {
    const long = "k".repeat(2000);
    const problem = manualKeyProblem(parsed, rows([long, null], [long, null]));
    expect(problem).toMatchObject({
      code: "data_key_not_unique",
      fieldId: "id",
    });
    const value = (problem as { value: string }).value;
    expect(value).toHaveLength(1024);
    expect(value.endsWith("…")).toBe(true);
    expect(long.startsWith(value.slice(0, -1))).toBe(true);
  });
  it("never cuts a surrogate pair at the limit and stays within it", () => {
    // 1,022 units, then a pair that would straddle unit 1,023.
    const long = "k".repeat(1022) + "😀" + "tail";
    const problem = manualKeyProblem(parsed, rows([long, null], [long, null]));
    const value = (problem as { value: string }).value;
    expect(value.length).toBeLessThanOrEqual(1024);
    expect(value).toBe("k".repeat(1022) + "…");
    // A pair that fits whole is kept whole.
    const fits = "k".repeat(1021) + "😀" + "tail";
    const kept = (
      manualKeyProblem(parsed, rows([fits, null], [fits, null])) as {
        value: string;
      }
    ).value;
    expect(kept).toBe("k".repeat(1021) + "😀…");
    expect(kept.length).toBe(1024);
  });
  it("names a key two rows both leave out, and never throws on a malformed cell", () => {
    expect(
      manualKeyProblem(parsed, [
        { values: { note: "x" } },
        { values: { note: "y" } },
      ]),
    ).toEqual({ code: "data_key_not_unique", fieldId: "id", value: "null" });
    for (const cell of [null, 7, true, { a: 1 }, [1, 2], undefined])
      expect(() =>
        manualKeyProblem(parsed, [
          { values: { id: cell } },
          { values: { id: cell } },
        ]),
      ).not.toThrow();
  });
  it("carries the keys of earlier pages", () => {
    const seen = new Set<string>();
    expect(manualKeyProblem(parsed, rows(["a", null]), seen)).toBe(null);
    expect(manualKeyProblem(parsed, rows(["a", null]), seen)).toMatchObject({
      code: "data_key_not_unique",
    });
  });
});

describe("manual table keys over HTTP", () => {
  let f: ItemsFixture;
  beforeAll(async () => {
    f = await createItemsFixture("manual-keys");
  }, 120_000);
  afterAll(async () => {
    await f?.close();
  });

  const save = (records: unknown, keyFields?: string[]) =>
    f.call("POST", "/data/manual", {
      definition: definition(keyFields),
      records,
    });
  const page = (
    input: { definition: unknown; refreshId: string; datasetId?: string },
    index: number,
    complete: boolean,
    records: unknown,
  ) =>
    f.call("POST", "/data/manual/pages", {
      ...input,
      generationId: null,
      page: index,
      complete,
      records,
    });

  it("a blank key is refused with data_key_invalid", async () => {
    for (const blank of ["", "   ", "\u200b", "\u00a0\ufeff"]) {
      const response = await save(rows(["a", null], [blank, null]));
      expect(response.statusCode, response.body).toBe(400);
      expect(dataErrorResponseSchema.parse(response.json())).toEqual({
        error: "data_key_invalid",
        fieldId: "id",
      });
    }
    const staged = await page(
      { definition: definition(), refreshId: randomUUID() },
      0,
      true,
      rows(["", null]),
    );
    expect(staged.statusCode, staged.body).toBe(400);
    expect(staged.json()).toEqual({ error: "data_key_invalid", fieldId: "id" });
    // Nothing was stored.
    const [stored] = await f.admin<{ n: number }[]>`
      select count(*)::int as n from data_datasets
      where workspace_id = ${f.workspaceId} and key like 'keys_%'`;
    expect(stored!.n).toBe(0);
  });

  it("a malformed key cell is answered 400 or 409 with the key field, never 500", async () => {
    // Rows without the key field, and every other JSON value in it.
    for (const cell of [undefined, null, 7, true, { a: 1 }, [1, 2]]) {
      const values = cell === undefined ? { note: "x" } : { id: cell };
      const response = await save([{ values }, { values }]);
      expect([400, 409], `${JSON.stringify(cell)}: ${response.body}`).toContain(
        response.statusCode,
      );
      const body = dataErrorResponseSchema.parse(response.json());
      if (body.error === "data_key_not_unique") expect(body.fieldId).toBe("id");
    }
    const missing = await save([
      { values: { note: "x" } },
      { values: { note: "y" } },
    ]);
    expect(missing.statusCode, missing.body).not.toBe(500);
  });

  it("a duplicate key names the key and value", async () => {
    const response = await save(
      rows(["a", "first"], ["b", null], ["a", "private note"]),
    );
    expect(response.statusCode, response.body).toBe(409);
    expect(dataErrorResponseSchema.parse(response.json())).toEqual({
      error: "data_key_not_unique",
      fieldId: "id",
      value: "a",
    });
    // The row's other cells stay out of the answer.
    expect(response.body).not.toContain("private note");
    // A value past the body's limit is shortened, the key field still named.
    const long = "k".repeat(2000);
    const shortened = await save(rows([long, null], [long, null]));
    expect(shortened.statusCode, shortened.body).toBe(409);
    expect(dataErrorResponseSchema.parse(shortened.json())).toEqual({
      error: "data_key_not_unique",
      fieldId: "id",
      value: "k".repeat(1023) + "…",
    });
    // A key of two fields is named by its first.
    const pair = await save(
      [{ values: { id: "a", note: "x" } }, { values: { id: "a", note: "x" } }],
      ["id", "note"],
    );
    expect(pair.statusCode, pair.body).toBe(409);
    expect(pair.json()).toEqual({
      error: "data_key_not_unique",
      fieldId: "id",
      value: "a",
    });
  });

  it("a duplicate key across the pages of one save names the key and value", async () => {
    const input = { definition: definition(), refreshId: randomUUID() };
    const first = await page(input, 0, false, rows(["a", null], ["b", null]));
    expect(first.statusCode, first.body).toBe(200);
    const datasetId = first.json().datasetId as string;
    const last = await page({ ...input, datasetId }, 1, true, rows(["b", "x"]));
    expect(last.statusCode, last.body).toBe(409);
    expect(last.json()).toEqual({
      error: "data_key_not_unique",
      fieldId: "id",
      value: "b",
    });
    // Distinct keys over two pages publish, and the last page sent again
    // is answered as before, not as a duplicate of itself.
    const fresh = { definition: definition(), refreshId: randomUUID() };
    const one = await page(fresh, 0, false, rows(["a", null]));
    const id = one.json().datasetId as string;
    const two = await page(
      { ...fresh, datasetId: id },
      1,
      true,
      rows(["b", null]),
    );
    expect(two.statusCode, two.body).toBe(200);
    const again = await page(
      { ...fresh, datasetId: id },
      1,
      true,
      rows(["b", null]),
    );
    expect(again.statusCode, again.body).toBe(200);
    expect(again.json()).toEqual(two.json());
  });
});
