/**
 * The question a field asks about text that came as data (a pasted table
 * or block, a Text column given a type) while cells of it read in two
 * ways, and the answer, which can be changed afterwards.
 */
import {
  readText,
  type DataField,
  type DataType,
  type Locale,
  type TextReading,
} from "@netrics/domain";
import { columnReading, otherReading, type Pasted } from "./reference-import";
import {
  againstPage,
  cellShown,
  NUMERIC,
  retypeCells,
  type ReferenceRow,
} from "./reference-reading";

/** What a text is under a reading, as the page shows values. */
function meaning(
  type: DataType,
  raw: string,
  reading: TextReading,
  locale: Locale,
): string | null {
  if (!NUMERIC.includes(type)) {
    const read =
      type === "date" || type === "timestamp"
        ? readText(raw, type, reading)
        : { ok: false as const };
    return read.ok ? String(read.value) : null;
  }
  const exact = readText(raw, "decimal", reading);
  if (exact.ok) return cellShown("decimal", String(exact.value), locale);
  const float = readText(raw, "number", reading);
  return float.ok ? cellShown("number", String(float.value), locale) : null;
}

export type ReadingQuestion = {
  /** How many cells the two readings read differently, and their rows. */
  count: number;
  rows: ReadonlySet<string>;
  /** The first of them, and what it is under each reading. */
  value: string;
  /** The reading in use first, then the other one. */
  answers: [
    { reading: TextReading; meaning: string },
    { reading: TextReading; meaning: string },
  ];
  /**
   * False: the question is open, its cells are marked and Save waits.
   * True: `answers[0]` is in use and can be switched.
   */
  answered: boolean;
  /**
   * In use because the column's own values say so (a 12,5 beside 1,234),
   * against the page's notation, not because the user answered.
   */
  byValues: boolean;
};

/**
 * A field's question: null when no cell of it holds text the two
 * readings read differently, or the values themselves settled it the
 * way the page writes numbers and dates. Settled the other way, the
 * field says which reading is in use and offers the switch.
 */
export function readingQuestion(
  field: DataField,
  column: number,
  rows: readonly ReferenceRow[],
  pasted: Pasted,
  locale: Locale,
): ReadingQuestion | null {
  const state = pasted.readings[field.id];
  if (!state || !(state.reading.decimalSeparator || state.reading.dateOrder))
    return null;
  const chosen = pasted.chosen[field.id];
  const answered =
    !state.others.length &&
    !!(NUMERIC.includes(field.type)
      ? chosen?.decimalSeparator
      : chosen?.dateOrder);
  const page = !againstPage(field.type, state, locale);
  const byValues = !state.others.length && !answered && !page;
  if (!state.others.length && !answered && !byValues) return null;
  const other = otherReading(state.reading);
  const found = new Set<string>();
  let first: { value: string; meanings: [string, string] } | undefined;
  for (const row of rows) {
    // Data text, and typed text the answer will read too.
    const raw =
      pasted.cells.get(row.key)?.[column] ??
      pasted.typed.get(row.key)?.[column];
    if (typeof raw !== "string") continue;
    const here = meaning(field.type, raw, state.reading, locale);
    const there = meaning(field.type, raw, other, locale);
    if (here === null || there === null || here === there) continue;
    found.add(row.key);
    first ??= { value: raw.trim(), meanings: [here, there] };
  }
  return first
    ? {
        count: found.size,
        rows: found,
        value: first.value,
        answers: [
          { reading: state.reading, meaning: first.meanings[0] },
          { reading: other, meaning: first.meanings[1] },
        ],
        answered: answered || byValues,
        byValues,
      }
    : null;
}

/**
 * The user's answer to a field's question, or a changed answer: the
 * text the column holds is read with that reading from now on, whatever
 * numeric (or date) type it gets. Every cell goes through `readCell`.
 */
export function answerReading(
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  reading: TextReading,
  locale: Locale,
  pasted: Pasted,
): { rows: ReferenceRow[]; pasted: Pasted } {
  const chosen = { ...pasted.chosen[field.id], ...reading };
  const state = columnReading([], field.type, locale, chosen);
  return {
    rows: retypeCells(rows, column, field.type, locale, {
      cells: pasted.cells,
      typed: pasted.typed,
      ...state,
      answered: true,
    }),
    pasted: {
      ...pasted,
      chosen: { ...pasted.chosen, [field.id]: chosen },
      readings: { ...pasted.readings, [field.id]: state },
    },
  };
}
