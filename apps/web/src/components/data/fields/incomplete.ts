"use client";
import { createContext, useContext } from "react";
import type { DataType } from "@netrics/domain";
import type { WebTranslator } from "@/lib/i18n/catalogs";

/**
 * Set by ExpressionField once an apply found the visual rows incomplete:
 * the builders then mark each empty column picker and value at its field
 * ("Choose a column.", "Enter a value."), until it is filled in.
 */
export const ShowIncompleteContext = createContext(false);

export const useShowIncomplete = () => useContext(ShowIncompleteContext);

/**
 * What to type into a value of `type` that does not read, in plain words
 * that match the form's other fields (no type names in brackets).
 */
export function literalProblem(
  type: DataType,
  t: WebTranslator<"data">,
): string {
  switch (type) {
    case "integer":
      return t("stepForm.integerInvalid");
    case "number":
    case "decimal":
      return t("stepForm.numberInvalid");
    case "boolean":
      return t("stepForm.booleanInvalid");
    case "json":
      return t("stepForm.jsonInvalid");
    case "date":
      return t("stepForm.dateInvalid");
    case "timestamp":
      return t("stepForm.timestampInvalid");
    default:
      return t("stepForm.required");
  }
}
