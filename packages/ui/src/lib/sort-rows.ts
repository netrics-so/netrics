export type SortDirection = "asc" | "desc";

/**
 * The rows ordered by `value`, as a new array (the input stays as it is).
 * Stable: rows with equal keys keep their order in both directions.
 * Numbers compare numerically, strings with Intl.Collator in `locale`
 * with numeric collation ("item 9" before "item 10", "Äpfel" beside
 * "Apfel" in German), numbers before strings in both directions. null
 * sorts last in both directions: a row without a value is never the
 * "biggest" or "smallest".
 */
export function sortRows<Row>(
  rows: readonly Row[],
  value: (row: Row) => string | number | null,
  direction: SortDirection,
  locale?: string,
): Row[] {
  const collator = new Intl.Collator(locale, { numeric: true });
  const sign = direction === "asc" ? 1 : -1;
  const keyed = rows.map((row, index) => ({ row, index, key: value(row) }));
  keyed.sort((a, b) => {
    if (a.key === null || b.key === null) {
      if (a.key === b.key) return a.index - b.index;
      return a.key === null ? 1 : -1;
    }
    let order: number;
    // Numbers before strings in both directions, as null is last.
    if (typeof a.key === "number" && typeof b.key !== "number") return -1;
    if (typeof b.key === "number" && typeof a.key !== "number") return 1;
    if (typeof a.key === "number" && typeof b.key === "number")
      order = a.key - b.key;
    else order = collator.compare(a.key as string, b.key as string);
    return order === 0 || Number.isNaN(order)
      ? a.index - b.index
      : order * sign;
  });
  return keyed.map((entry) => entry.row);
}
