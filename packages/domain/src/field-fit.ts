/**
 * Which fields a picker offers for a slot, and how a value is aggregated
 * by default (#959, ADR 0032 §8): pickers filter by type and suggest by
 * format.
 */
import type { DataField } from "./data-expression.js";

/**
 * A slot a field is picked for: a value to aggregate (a number), a time
 * axis (a day or a time), or the currency of an amount (a text column of
 * ISO codes).
 */
export type FieldSlot = "value" | "time" | "currency";

const SLOT_TYPES: Readonly<Record<FieldSlot, ReadonlySet<string>>> = {
  value: new Set(["integer", "number", "decimal"]),
  time: new Set(["date", "timestamp"]),
  currency: new Set(["string"]),
};

/** Whether `field` fits `slot`: numbers for values, days and times for a time axis, text for a currency. */
export function fieldFits(
  slot: FieldSlot,
  field: Pick<DataField, "type">,
): boolean {
  return SLOT_TYPES[slot].has(field.type);
}

/**
 * The aggregation a value of `field` starts with: the average of a
 * percentage (shares do not add up), the sum of money, counts and other
 * numbers, and a count of the values of anything else.
 */
export function suggestedAggregation(
  field: Pick<DataField, "type" | "format">,
): "sum" | "avg" | "count" {
  if (!fieldFits("value", field)) return "count";
  return field.format?.kind === "percent" ? "avg" : "sum";
}
