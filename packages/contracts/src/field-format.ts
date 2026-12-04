import { z } from "zod";
import {
  DURATION_UNITS,
  FIELD_FORMAT_MAX_DECIMALS,
  PERCENT_BASES,
  type FieldFormat,
} from "@netrics/domain";

/**
 * A field format (#959): how a number is shown, never what it means
 * (`FieldFormat` in @netrics/domain). Not stored or sent yet; fields,
 * measures and widget options take it in a later slice.
 */
const decimals = z.number().int().min(0).max(FIELD_FORMAT_MAX_DECIMALS);

export const fieldFormatSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("number"), decimals: decimals.optional() }),
  z.strictObject({ kind: z.literal("count") }),
  z.strictObject({
    kind: z.literal("percent"),
    base: z.enum(PERCENT_BASES),
    decimals: decimals.optional(),
  }),
  z.strictObject({
    kind: z.literal("currency"),
    /** ISO 4217; absent: the cell's currency (the field's `currencyField`). */
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    decimals: decimals.optional(),
  }),
  z.strictObject({ kind: z.literal("duration"), unit: z.enum(DURATION_UNITS) }),
]) satisfies z.ZodType<FieldFormat>;
