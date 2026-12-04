import { datasetFieldFormatSchema } from "@netrics/connector-sdk";
import { z } from "zod";
import type { FieldFormat } from "@netrics/domain";

/**
 * A field format (#959, ADR 0032 §8): how a number is shown, never what it
 * means (`FieldFormat` in @netrics/domain). The SDK's dataset field member
 * (SDK 0.2.27), reused by data fields, preparation format steps, model
 * measures and widget overrides (`options.formats`).
 */
export const fieldFormatSchema = datasetFieldFormatSchema.meta({
  id: "FieldFormat",
}) satisfies z.ZodType<FieldFormat>;
