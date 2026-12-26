import type { FieldFormat } from "@netrics/domain";

/*
 * The pure helpers of a number format's list and currency box (#959,
 * review of #1019), moved unchanged from the legacy FormatEditor
 * (components/data/format-editor.tsx) when it was deleted (web UI
 * redesign, stage 5, Task 16). `FormatField` and the Studio's format
 * fields read them from here.
 */

/** The choices of the format list; percent is split by its base. */
type Choice =
  | ""
  | "number"
  | "count"
  | "percentRatio"
  | "percentPoints"
  | "currency"
  | "duration";

/** The format list's choice for a format ("percentRatio"), "" for none. */
export function formatChoice(format: FieldFormat | null | undefined): Choice {
  if (!format) return "";
  if (format.kind === "percent")
    return format.base === "ratio" ? "percentRatio" : "percentPoints";
  return format.kind;
}

/**
 * What the currency box shows (review of #1019): the text typed, and the
 * code it last gave the format (none while it is no whole ISO code).
 */
export interface CurrencyDraft {
  text: string;
  given: string | undefined;
}

/** The draft for the format's code, as first shown. */
export function currencyDraft(code: string | undefined): CurrencyDraft {
  return { text: code ?? "", given: code };
}

/**
 * The draft after the format's code changed from outside (another field
 * edited, the code reset): the new code. A code the box itself gave, or
 * none while a partial code is typed, keeps the text as typed.
 */
export function syncCurrencyDraft(
  draft: CurrencyDraft,
  code: string | undefined,
): CurrencyDraft {
  return code === draft.given ? draft : currencyDraft(code);
}

/** Whether the box holds a partial code: text that is no whole ISO code. */
export function currencyDraftInvalid(draft: CurrencyDraft): boolean {
  return draft.text !== "" && draft.given === undefined;
}

/** The draft after typing `input`: three letters give a code, else none. */
export function typeCurrencyDraft(input: string): CurrencyDraft {
  const text = input.toUpperCase().slice(0, 3);
  return { text, given: /^[A-Z]{3}$/.test(text) ? text : undefined };
}
