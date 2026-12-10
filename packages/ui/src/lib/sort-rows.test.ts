import { describe, expect, it } from "vitest";

import { sortRows } from "./sort-rows";

type Item = { id: string; name: string; count: number | null };

const name = (item: Item) => item.name;
const count = (item: Item) => item.count;
const ids = (items: Item[]) => items.map((item) => item.id);

describe("sortRows", () => {
  it("keeps the order of equal keys, in both directions", () => {
    const items: Item[] = [
      { id: "a", name: "x", count: 2 },
      { id: "b", name: "y", count: 1 },
      { id: "c", name: "z", count: 2 },
      { id: "d", name: "w", count: 1 },
    ];
    expect(ids(sortRows(items, count, "asc"))).toEqual(["b", "d", "a", "c"]);
    expect(ids(sortRows(items, count, "desc"))).toEqual(["a", "c", "b", "d"]);
  });

  it("sorts numbers numerically and leaves the input alone", () => {
    const items: Item[] = [
      { id: "a", name: "", count: 10 },
      { id: "b", name: "", count: 9 },
      { id: "c", name: "", count: 100 },
    ];
    expect(ids(sortRows(items, count, "asc"))).toEqual(["b", "a", "c"]);
    expect(ids(items)).toEqual(["a", "b", "c"]);
  });

  it('puts "item 10" after "item 9"', () => {
    const items: Item[] = [
      { id: "10", name: "item 10", count: 0 },
      { id: "9", name: "item 9", count: 0 },
      { id: "1", name: "Item 1", count: 0 },
    ];
    expect(ids(sortRows(items, name, "asc"))).toEqual(["1", "9", "10"]);
    expect(ids(sortRows(items, name, "desc"))).toEqual(["10", "9", "1"]);
  });

  it("sorts German umlauts with their letter with locale de", () => {
    const items: Item[] = ["Zucker", "Öl", "Apfel", "Ost", "Äpfel"].map(
      (word) => ({ id: word, name: word, count: 0 }),
    );
    expect(ids(sortRows(items, name, "asc", "de"))).toEqual([
      "Apfel",
      "Äpfel",
      "Öl",
      "Ost",
      "Zucker",
    ]);
  });

  it("puts null last in both directions", () => {
    const items: Item[] = [
      { id: "none", name: "", count: null },
      { id: "two", name: "", count: 2 },
      { id: "one", name: "", count: 1 },
    ];
    expect(ids(sortRows(items, count, "asc"))).toEqual(["one", "two", "none"]);
    expect(ids(sortRows(items, count, "desc"))).toEqual(["two", "one", "none"]);
  });

  it("puts numbers before strings in both directions", () => {
    const mixed = [
      { id: "b", key: "b" },
      { id: "2", key: 2 },
      { id: "a", key: "a" },
      { id: "1", key: 1 },
    ];
    const key = (item: { key: string | number }) => item.key;
    const order = (rows: { id: string }[]) => rows.map((row) => row.id);
    expect(order(sortRows(mixed, key, "asc"))).toEqual(["1", "2", "a", "b"]);
    expect(order(sortRows(mixed, key, "desc"))).toEqual(["2", "1", "b", "a"]);
  });
});
