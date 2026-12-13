/**
 * A column of the reference editor as text joins and leaves it: a block
 * pasted, a cell typed, rows removed, a field given another type. The
 * rule that reads a column (`columnReading`) is in reference-import.ts.
 *
 * A column's reading rests on the text it holds now (#1181): every path
 * that takes text away (a cell typed over or cleared, a value pasted over
 * it, its row removed) reads the column again from what is left
 * (`settleColumn`), and a column that holds none forgets its reading and
 * its answer. Typing and a one-value paste go through the same rule as a
 * block (`enterOne`). Pure, beside the hook.
 */
import type { DataField, DataType, Locale, TextReading } from "@netrics/domain";
import {
  columnReading,
  forgetPasted,
  otherReading,
  TWO_WAYS,
  type Pasted,
} from "./reference-import";
import { pasteIntoRows } from "./reference-logic";
import {
  againstPage,
  readCell,
  readsDifferently,
  retypeCells,
  writeCell,
  type CellSource,
  type ReferenceRow,
} from "./reference-reading";

/** `pasted` with a field's texts kept for some rows. */
function withTexts(
  pasted: Pasted,
  texts: ReadonlyMap<string, string>,
  column: number,
): Pasted {
  const cells = new Map(pasted.cells);
  for (const [row, text] of texts) {
    const next = [...(cells.get(row) ?? [])];
    while (next.length <= column) next.push(null);
    next[column] = text;
    cells.set(row, next);
  }
  return { ...pasted, cells };
}

const held = (pasted: Pasted, row: ReferenceRow, column: number) =>
  typeof pasted.cells.get(row.key)?.[column] === "string";

/**
 * Whether the column still holds text an answer was given for: text the
 * answer and the other reading both read, as different values. Without
 * it the answer has nothing left to decide and ends (#1181).
 */
function asked(
  rows: readonly ReferenceRow[],
  column: number,
  type: DataType,
  said: TextReading,
  pasted: Pasted,
): boolean {
  const answer = columnReading([], type, "en", said).reading;
  const other = otherReading(answer);
  return rows.some((row) => {
    const raw = pasted.cells.get(row.key)?.[column];
    // Both read it, as different values: what the question asked about.
    return (
      typeof raw === "string" &&
      readsDifferently(type, raw.trim(), answer, other) &&
      readsDifferently(type, raw.trim(), other, answer)
    );
  });
}

/**
 * An answer is for the text it was given for, never for later text it
 * would decide silently. It stands for new text only while the column
 * still holds text it was given for (`asked`) and no new value
 * reads differently under the two readings (a 12 joins; a 2,000 or a
 * 1,234,567 after "the comma is decimal" does not). Else the answer
 * ends: the cells it read keep their values and stop being text to read
 * (`rows` holds them read), and the column's remaining and new text is
 * read by the column rule again, so the field asks again. A column that
 * held no text (`fresh`) starts without an answer too.
 */
function beforeTexts(
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  type: DataType,
  texts: ReadonlyMap<string, string>,
  pasted: Pasted,
): Pasted {
  const said = pasted.chosen[field.id];
  if (!said) return pasted;
  const answer = columnReading([], type, "en", said).reading;
  const other = otherReading(answer);
  const stands =
    asked(rows, column, type, said, pasted) &&
    [...texts.values()].every(
      (text) => !readsDifferently(type, text.trim(), answer, other),
    );
  if (stands) return pasted;
  const { [field.id]: _answer, ...chosen } = pasted.chosen;
  return {
    ...forgetPasted(
      pasted,
      new Map(
        rows.flatMap((row) =>
          held(pasted, row, column) && !row.unread?.includes(column)
            ? [[row.key, [column]] as const]
            : [],
        ),
      ),
    ),
    chosen,
  };
}

/** A column read again from the text it holds, as `type`. */
function readHeld(
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  type: DataType,
  locale: Locale,
  pasted: Pasted,
): { rows: ReferenceRow[]; pasted: Pasted } {
  const state = columnReading(
    rows.map((row) => pasted.cells.get(row.key)?.[column] ?? null),
    type,
    locale,
    pasted.chosen[field.id],
  );
  return {
    rows: retypeCells(rows, column, type, locale, {
      cells: pasted.cells,
      ...state,
    }),
    pasted: { ...pasted, readings: { ...pasted.readings, [field.id]: state } },
  };
}

/**
 * A column's reading derived again from the text it holds now: read
 * again by the column rule (or its answer, while text it was given for
 * is left) when it holds text; its reading and its answer forgotten when
 * it holds none, so no reading outlives the text it was settled by.
 */
function settleColumn(
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  locale: Locale,
  pasted: Pasted,
): { rows: ReferenceRow[]; pasted: Pasted } {
  const { [field.id]: _reading, ...readings } = pasted.readings;
  const { [field.id]: said, ...chosen } = pasted.chosen;
  if (!rows.some((row) => held(pasted, row, column)))
    return { rows: [...rows], pasted: { ...pasted, readings, chosen } };
  if (!TWO_WAYS.includes(field.type)) return { rows: [...rows], pasted };
  // An answer with none of its text left ends; what is left reads the
  // same either way, so no value changes.
  const kept =
    said && !asked(rows, column, field.type, said, pasted)
      ? { ...pasted, chosen }
      : pasted;
  return readHeld(rows, column, field, field.type, locale, kept);
}

/** New text joins a column's text (an answer stands or ends first). */
const readTexts = (
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  texts: ReadonlyMap<string, string>,
  locale: Locale,
  pasted: Pasted,
) =>
  readHeld(
    rows,
    column,
    field,
    field.type,
    locale,
    withTexts(
      beforeTexts(rows, column, field, field.type, texts, pasted),
      texts,
      column,
    ),
  );

/**
 * One value typed or pasted into a cell whose earlier text the column no
 * longer holds (`pasted` has forgotten it). The column is read again from
 * what is left; then the value:
 * - beside an answer, joins the column's text as a block's values do:
 *   the answer reads it, or ends for it and the field asks again;
 * - beside a reading the values chose against the page's notation, joins
 *   when the two readings agree on it, and is marked when they do not;
 * - else is read as typed, in the page's notation.
 */
function enterOne(
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  key: string,
  text: string,
  locale: Locale,
  pasted: Pasted,
  source: CellSource,
): { rows: ReferenceRow[]; pasted: Pasted } {
  const next = settleColumn(rows, column, field, locale, pasted);
  const state = next.pasted.readings[field.id];
  const against = state && againstPage(field.type, state, locale);
  const typed = readCell(field.type, text, locale, {
    ...source,
    ...(against ? { others: [against] } : {}),
  });
  next.rows = next.rows.map((row) =>
    row.key === key ? writeCell(row, column, typed) : row,
  );
  if (
    !TWO_WAYS.includes(field.type) ||
    !text.trim() ||
    !next.rows.some((row) => held(next.pasted, row, column))
  )
    return next;
  return next.pasted.chosen[field.id] ||
    (against &&
      !readsDifferently(
        field.type,
        text.trim(),
        against,
        otherReading(against),
      ))
    ? readTexts(
        next.rows,
        column,
        field,
        new Map([[key, text]]),
        locale,
        next.pasted,
      )
    : next;
}

/** A cell typed: no longer the text that came as data (`enterOne`). */
export function typeCell(
  rows: readonly ReferenceRow[],
  fields: readonly DataField[],
  at: { row: number; column: number },
  text: string,
  locale: Locale,
  pasted: Pasted,
): { rows: ReferenceRow[]; pasted: Pasted } {
  const target = rows[at.row];
  const field = fields[at.column];
  if (!target || !field) return { rows: [...rows], pasted };
  return enterOne(
    rows,
    at.column,
    field,
    target.key,
    text,
    locale,
    forgetPasted(pasted, new Map([[target.key, [at.column]]])),
    {},
  );
}

/** Rows removed, with their text: each column read again from the rest. */
export function removeRows(
  rows: readonly ReferenceRow[],
  fields: readonly DataField[],
  indexes: readonly number[],
  locale: Locale,
  pasted: Pasted,
): { rows: ReferenceRow[]; pasted: Pasted } {
  const gone = new Set(
    rows.filter((_, index) => indexes.includes(index)).map((row) => row.key),
  );
  let next: { rows: ReferenceRow[]; pasted: Pasted } = {
    rows: rows.filter((row) => !gone.has(row.key)),
    pasted: {
      ...pasted,
      cells: new Map([...pasted.cells].filter(([key]) => !gone.has(key))),
    },
  };
  fields.forEach((field, column) => {
    if (
      [...gone].some(
        (key) => typeof pasted.cells.get(key)?.[column] === "string",
      )
    )
      next = settleColumn(next.rows, column, field, locale, next.pasted);
  });
  return next;
}

/**
 * A field given another type: every cell read again (`retypeCells`).
 *
 * A Text column's own text (typed or loaded, not a stored form) that
 * becomes a number or a date is data like a pasted column's when there
 * is more than one value: it is kept as the cells' text and read by the
 * column rule, so a `2,5` settles what `1.234` is and the field asks
 * where nothing does. One value alone is read as typed, in the page's
 * notation.
 */
export function retypeColumn(
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  type: DataType,
  locale: Locale,
  pasted: Pasted,
): { rows: ReferenceRow[]; pasted: Pasted } {
  const count = (state: Pasted) =>
    rows.filter((row) => held(state, row, column)).length;
  let next = pasted;
  if (field.type === "string" && TWO_WAYS.includes(type)) {
    const texts = new Map(
      rows.flatMap((row) => {
        const text = row.cells[column] ?? "";
        return !held(pasted, row, column) &&
          !row.stored?.includes(column) &&
          text.trim() &&
          // Quoted text ("" and JSON string notation) is no data to read.
          !text.startsWith('"')
          ? [[row.key, text] as const]
          : [];
      }),
    );
    if (count(pasted) + texts.size > 1) {
      // The text an answer was given for is read with it first, as
      // `type`, and keeps that value should the answer end here.
      const read = count(pasted)
        ? readHeld(rows, column, field, type, locale, pasted)
        : { rows: [...rows], pasted };
      return readHeld(
        read.rows,
        column,
        field,
        type,
        locale,
        withTexts(
          beforeTexts(read.rows, column, field, type, texts, read.pasted),
          texts,
          column,
        ),
      );
    }
  } else if (
    !TWO_WAYS.includes(type) &&
    type !== "string" &&
    !pasted.inferences[field.id]
  )
    // Only a pasted table's column reads its text as a boolean or a
    // timestamp (#958); typed and block-pasted text is read as typed.
    next = forgetPasted(
      pasted,
      new Map(rows.map((row) => [row.key, [column]])),
    );
  return count(next)
    ? readHeld(rows, column, field, type, locale, next)
    : { rows: retypeCells(rows, column, type, locale), pasted: next };
}

/**
 * A block pasted from a cell on. A column of the block with more than
 * one value, in a number or date field, is read by the column rule over
 * all the text the column holds: a value that only one reading reads
 * settles it, and a value the two read differently is marked until the
 * field's question is answered. A single value is entered as typed
 * (`enterOne`); every other type is read as typed, in the page's
 * notation. Text the block writes over is no longer the column's.
 */
export function pasteBlock(
  rows: readonly ReferenceRow[],
  fields: readonly DataField[],
  at: { row: number; column: number },
  block: readonly (readonly string[])[],
  locale: Locale,
  pasted: Pasted,
): { rows: ReferenceRow[]; pasted: Pasted; dropped: number; unread: number } {
  const typed = pasteIntoRows(rows, fields, at, block, locale);
  const width = Math.max(0, ...block.map((values) => values.length));
  const columns = Array.from({ length: width }, (_, j) => at.column + j).filter(
    (column) => column < fields.length,
  );
  const keyAt = (offset: number) => typed.rows[at.row + offset]!.key;
  let next = {
    rows: typed.rows,
    pasted: forgetPasted(
      pasted,
      new Map(block.map((_, offset) => [keyAt(offset), columns])),
    ),
  };
  for (const column of columns) {
    const field = fields[column]!;
    const texts = new Map(
      block.flatMap((values, offset) => {
        const value = values[column - at.column];
        return value?.trim() ? [[keyAt(offset), value] as const] : [];
      }),
    );
    const [one] = texts;
    next =
      texts.size > 1 && TWO_WAYS.includes(field.type)
        ? readTexts(next.rows, column, field, texts, locale, next.pasted)
        : texts.size === 1
          ? enterOne(
              next.rows,
              column,
              field,
              one![0],
              one![1],
              locale,
              next.pasted,
              {
                raw: true,
              },
            )
          : settleColumn(next.rows, column, field, locale, next.pasted);
  }
  const unread = block.reduce(
    (sum, _, offset) =>
      sum +
      columns.filter((column) =>
        next.rows[at.row + offset]!.unread?.includes(column),
      ).length,
    0,
  );
  return { ...next, dropped: typed.dropped, unread };
}
