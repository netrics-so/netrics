import {
  DataProcessingError,
  parseDataFormula,
  type DataField,
} from "@netrics/domain";
import { enteredValue } from "@/lib/data-editing";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import type { StepFormState } from "./steps/step-state";

/** The message of a value its column's type cannot read. */
function valueProblem(
  failure: unknown,
  t: WebTranslator<"data">,
): string | null {
  if (!(failure instanceof DataProcessingError)) return null;
  if (failure.code === "data_number_invalid")
    return t("stepForm.numberInvalid");
  if (failure.code === "data_boolean_invalid")
    return t("stepForm.booleanInvalid");
  if (failure.code === "data_json_invalid") return t("stepForm.jsonInvalid");
  return null;
}

/**
 * What the form cannot apply yet, by field key, in words that say how to
 * fix it: an empty name, no column or input chosen, a value its column's
 * type does not read, an aggregate filter that is not a formula. Checked
 * before the step is built, so each message sits at its field (Field's
 * error, aria-invalid) and the typed text stays as it is.
 */
export function stepFieldErrors(
  state: StepFormState,
  fields: DataField[],
  t: WebTranslator<"data">,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const column = t("stepForm.chooseColumn");
  const { operation } = state;
  if (operation === "source" && !state.sourceId)
    errors.source = t("stepForm.chooseDataset");
  if (operation === "select" && !state.keys.length)
    errors.keys = t("stepForm.chooseColumns");
  if ((operation === "cast" || operation === "replace") && !state.fieldId)
    errors.field = column;
  if (operation === "rename")
    state.renames.forEach((rename, index) => {
      if (!rename.fieldId) errors[`renameField:${index}`] = column;
      if (!rename.name.trim())
        errors[`rename:${index}`] = t("stepForm.required");
    });
  if (operation === "replace") {
    const type = fields.find((field) => field.id === state.fieldId)?.type;
    for (const [key, text, empty] of [
      ["from", state.from, state.fromNull],
      ["to", state.to, state.toNull],
    ] as const) {
      if (empty || !type) continue;
      try {
        enteredValue(type, text, false);
      } catch (failure) {
        const message = valueProblem(failure, t);
        if (message) errors[key] = message;
      }
    }
  }
  if (operation === "append")
    state.appendInputs.forEach((choice, index) => {
      if (!choice) errors[`input:${index}`] = t("stepForm.chooseInput");
    });
  if (operation === "join") {
    if (!state.other) errors.other = t("stepForm.chooseInput");
    state.joinKeys.forEach((pair, index) => {
      if (!pair.left) errors[`left:${index}`] = column;
      if (state.other && !pair.right) errors[`right:${index}`] = column;
    });
  }
  if (operation === "group")
    for (const aggregate of state.aggregates) {
      const text = state.aggregateFilters[aggregate.id]?.trim();
      if (!text) continue;
      try {
        parseDataFormula(text, fields);
      } catch {
        errors[`filter:${aggregate.id}`] = t("errors.formula");
      }
    }
  return errors;
}
