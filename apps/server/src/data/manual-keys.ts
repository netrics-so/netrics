import { MANUAL_KEY_ERROR_CODES } from "@netrics/contracts";
import {
  datasetRecordKey,
  type SourceDatasetDefinition,
} from "@netrics/connector-sdk";

/**
 * A key a manual table must not hold (#1170): an empty or blank key value
 * (`data_key_invalid`) or one two rows share (`data_key_not_unique`).
 * `fieldId` names the key field (the first of a key of several); `value`
 * the shared value: the sender's own cell, nothing else of its row.
 */
export type ManualKeyProblem =
  | { code: typeof MANUAL_KEY_ERROR_CODES.invalid; fieldId: string }
  | {
      code: typeof MANUAL_KEY_ERROR_CODES.notUnique;
      fieldId: string;
      value: string;
    };

type ManualRecord = { values: Record<string, unknown>; deleted?: boolean };

/** The longest `value` an error body carries (dataErrorResponseSchema). */
const VALUE_LIMIT = 1024;

/**
 * The shared value as the error body names it: past the body's limit it is
 * shortened with an ellipsis, so the answer still names the key field.
 */
function shown(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (text.length <= VALUE_LIMIT) return text;
  // By whole characters, within the limit's UTF-16 length.
  let kept = "";
  for (const char of text) {
    if (kept.length + char.length > VALUE_LIMIT - 1) break;
    kept += char;
  }
  return kept + "…";
}

/**
 * Blank: nothing but white space and invisible format characters (zero-
 * width and non-breaking spaces, the byte order mark). Storage keeps keys
 * as they are; this only decides what counts as entered.
 */
const blank = (value: string) => value.replace(/[\s\p{Cf}]/gu, "") === "";

/**
 * The first key problem among a manual table's rows (removal markers
 * aside), or null. `seen` carries the keys of the earlier pages of one
 * save and gains this page's. A missing (null) key value is left to the
 * page check, which refuses it.
 */
export function manualKeyProblem(
  definition: SourceDatasetDefinition,
  records: readonly ManualRecord[],
  seen: Set<string> = new Set(),
): ManualKeyProblem | null {
  const [first] = definition.keyFields;
  if (first === undefined) return null;
  for (const record of records) {
    if (record.deleted) continue;
    for (const field of definition.keyFields) {
      const value = record.values[field];
      if (typeof value === "string" && blank(value))
        return { code: MANUAL_KEY_ERROR_CODES.invalid, fieldId: field };
    }
    const key = datasetRecordKey(definition, record.values);
    if (seen.has(key))
      return {
        code: MANUAL_KEY_ERROR_CODES.notUnique,
        fieldId: first,
        value: shown(record.values[first]),
      };
    seen.add(key);
  }
  return null;
}
