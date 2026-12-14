/**
 * A column of the reference editor as text joins and leaves it: a block
 * pasted, a cell typed, rows removed, a field given another type. The
 * rule that reads a column (`columnReading`) is in reference-import.ts.
 *
 * The model (#1181 and its review), for number and date fields:
 * - Kept per cell: the text it came from, as data (`Pasted.cells`: a
 *   pasted table, a block of more than one value in the column, a Text
 *   column given a type) or as typed text (`Pasted.typed`: one value
 *   typed or pasted alone). Data decides the column's reading; typed
 *   text never does.
 * - What settles a cell: data by the column rule (a value only one
 *   reading reads) or the user's answer; typed text by the answer, or in
 *   the page's notation while no other reading is possible in the column,
 *   or by a value every possible reading agrees on. Anything else is
 *   marked and asked about.
 * - What unsettles a column: text joining or leaving it (typed over,
 *   cleared, pasted over, its row removed: `settleColumn`), an answer
 *   given, switched or ended. Each re-reads every kept text of the
 *   column, and a mark goes only when a reading the user sees reads the
 *   cell.
 * - No value changes silently (R1): only the user's own act on a field's
 *   reading (an answer, the switch, a type change) may give a cell it did
 *   not write another value. Any other re-reading that would (evidence
 *   added, removed, replaced or contradicted) asks instead: the field's
 *   question opens, such cells are marked, and the answer decides (R3,
 *   `readHeld`).
 * - A mark is state (R5): once a cell is marked, it stays marked, and its
 *   field asks, until the user answers, flips the switch, edits that
 *   cell, changes the field's type or removes the field. No edit
 *   elsewhere and no evidence added or removed lifts it (`readHeld`). An
 *   answer or the switch gives it the value they visibly give; an edit is
 *   read fresh.
 * - When an answer ends (new text it would decide, or none of its text
 *   left), every cell it read, data or typed, keeps the value it gave as
 *   a stored one until that cell is edited (R2, `settled`): the user saw
 *   them settled.
 * - So one value pasted alone (`1,234`) is typed text and stays marked
 *   until answered, while a block (`1,234` and `8`) is data, read by the
 *   column rule, with the reading it settles shown on the field.
 */
import type { DataField, DataType, Locale, TextReading } from "@netrics/domain";
import {
  columnReading,
  dropPastedColumn,
  forgetPasted,
  otherReading,
  TWO_WAYS,
  type ColumnReading,
  type Pasted,
} from "./reference-import";
import { pasteIntoRows } from "./reference-logic";
import {
  pageReading,
  readCell,
  readsDifferently,
  readTyped,
  retypeCells,
  writeCell,
  type CellRead,
  type CellSource,
  type ReferenceRow,
  withoutColumn,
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

/** `pasted` with one cell's typed text kept. */
function keepTyped(
  pasted: Pasted,
  key: string,
  column: number,
  text: string,
): Pasted {
  const typed = new Map(pasted.typed);
  const next = [...(typed.get(key) ?? [])];
  while (next.length <= column) next.push(null);
  next[column] = text;
  typed.set(key, next);
  return { ...pasted, typed };
}

/** Whether a field's answer is for its type's kind (separator or order). */
const answerFor = (type: DataType, said: TextReading | undefined) =>
  TWO_WAYS.includes(type) &&
  !!(type === "date" ? said?.dateOrder : said?.decimalSeparator);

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
    const raw =
      pasted.cells.get(row.key)?.[column] ??
      pasted.typed.get(row.key)?.[column];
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
  return { ...settled(rows, column, pasted, "all"), chosen };
}

/**
 * An answer ends: the cells it read keep the values it gave them (#1181
 * re-review, R2), as stored values, until they are edited. `which`: its
 * data and typed text, or its typed text only (data that is left reads
 * the same either way and stays the column's evidence).
 */
function settled(
  rows: readonly ReferenceRow[],
  column: number,
  pasted: Pasted,
  which: "all" | "typed",
): Pasted {
  const typed = (row: ReferenceRow) =>
    typeof pasted.typed.get(row.key)?.[column] === "string";
  return forgetPasted(
    pasted,
    new Map(
      rows.flatMap((row) =>
        !row.unread?.includes(column) &&
        (typed(row) || (which === "all" && held(pasted, row, column)))
          ? [[row.key, [column]] as const]
          : [],
      ),
    ),
  );
}

/**
 * Cells a re-read gives another value than before, unmarked, other than
 * those the step wrote (`fresh`): a value must never change silently.
 */
function flipped(
  before: readonly ReferenceRow[],
  after: readonly ReferenceRow[],
  column: number,
  fresh: ReadonlySet<string> | "all",
): boolean {
  if (fresh === "all") return false;
  const old = new Map(before.map((row) => [row.key, row]));
  return after.some((row) => {
    const was = old.get(row.key);
    if (!was || fresh.has(row.key)) return false;
    const text = was.cells[column] ?? "";
    return (
      text !== "" &&
      !was.unread?.includes(column) &&
      !row.unread?.includes(column) &&
      (row.cells[column] ?? "") !== text
    );
  });
}

/**
 * A column read again from the text it holds, as `type` (with no data:
 * its typed text, in the page's notation). Unless the user's answer
 * reads it, a reading that would give a cell the step did not write
 * (`fresh`) another value than it had, or lift a mark the user has not
 * acted on, is not taken silently (#1181 re-reviews, R1, R3 and R5): the
 * column is asked about instead, such cells stay or become marked, and
 * the answer decides them.
 */
function readHeld(
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  type: DataType,
  locale: Locale,
  pasted: Pasted,
  fresh: ReadonlySet<string> | "all",
): { rows: ReferenceRow[]; pasted: Pasted } {
  const data = rows.some((row) => held(pasted, row, column));
  const answered = answerFor(type, pasted.chosen[field.id]);
  const read = (state: ColumnReading) =>
    retypeCells(rows, column, type, locale, {
      cells: pasted.cells,
      typed: pasted.typed,
      ...state,
      answered,
    });
  let state: ColumnReading = data
    ? columnReading(
        rows.map((row) => pasted.cells.get(row.key)?.[column] ?? null),
        type,
        locale,
        pasted.chosen[field.id],
      )
    : { reading: {}, others: [] };
  // Marks the user has not acted on yet (R5): cells marked before this
  // step that it did not write. Only the user's answer or switch, an edit
  // of the cell, a type change or the field's removal lifts them.
  const stuck = new Set(
    answered || fresh === "all"
      ? []
      : rows
          .filter((row) => row.unread?.includes(column) && !fresh.has(row.key))
          .map((row) => row.key),
  );
  const lifted = (after: readonly ReferenceRow[]) =>
    after.some((row) => stuck.has(row.key) && !row.unread?.includes(column));
  let next = read(state);
  if (!answered && (flipped(rows, next, column, fresh) || lifted(next))) {
    const shown =
      state.reading.decimalSeparator || state.reading.dateOrder
        ? state.reading
        : pageReading(type, locale);
    state = { reading: shown, others: [otherReading(shown)] };
    next = read(state);
  }
  if (lifted(next)) {
    // Text every reading now reads one way stays marked too: it is the
    // user's to settle, by an answer, the switch or an edit.
    const before = new Map(rows.map((row) => [row.key, row]));
    next = next.map((row) =>
      stuck.has(row.key) && !row.unread?.includes(column)
        ? writeCell(row, column, {
            text: before.get(row.key)!.cells[column] ?? "",
            read: false,
            stored: false,
          })
        : row,
    );
  }
  const { [field.id]: _none, ...readings } = pasted.readings;
  return {
    rows: next,
    pasted: {
      ...pasted,
      readings:
        data || state.others.length
          ? { ...pasted.readings, [field.id]: state }
          : readings,
    },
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
  fresh: ReadonlySet<string> | "all" = new Set(),
): { rows: ReferenceRow[]; pasted: Pasted } {
  const { [field.id]: _reading, ...readings } = pasted.readings;
  const { [field.id]: said, ...chosen } = pasted.chosen;
  const data = rows.some((row) => held(pasted, row, column));
  if (!TWO_WAYS.includes(field.type))
    return {
      rows: [...rows],
      pasted: data ? pasted : { ...pasted, readings, chosen },
    };
  // An answer with none of its text left ends (with no data left, it
  // ends too): the typed text it read keeps the values it gave (R2).
  const ends =
    !!said && (!data || !asked(rows, column, field.type, said, pasted));
  const kept = ends
    ? { ...settled(rows, column, pasted, "typed"), chosen }
    : pasted;
  // No data left: no reading; typed text in the page's notation again,
  // never flipped silently (`readHeld`).
  return readHeld(
    rows,
    column,
    field,
    field.type,
    locale,
    data ? kept : { ...kept, readings },
    fresh,
  );
}

/** New text joins a column's text (an answer stands or ends first). */
const readTexts = (
  rows: readonly ReferenceRow[],
  column: number,
  field: DataField,
  texts: ReadonlyMap<string, string>,
  locale: Locale,
  pasted: Pasted,
  fresh: ReadonlySet<string> = new Set(texts.keys()),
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
    fresh,
  );

/**
 * One value typed or pasted into a cell whose earlier text the column no
 * longer holds (`pasted` has forgotten it). The column is read again from
 * what is left; then the value:
 * - beside an answer, joins the column's data as a block's values do: the
 *   answer reads it, or ends for it and the field asks again;
 * - else, in a number or date field, is kept as typed text
 *   (`Pasted.typed`), read now and on every later change of the column's
 *   reading by `readTyped`: in the page's notation while no other reading
 *   is possible, never decided by the data;
 * - in any other field, is read as typed, in the page's notation.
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
  const next = settleColumn(
    rows,
    column,
    field,
    locale,
    pasted,
    new Set([key]),
  );
  const write = (cell: CellRead) =>
    next.rows.map((row) =>
      row.key === key ? writeCell(row, column, cell) : row,
    );
  const holds = next.rows.some((row) => held(next.pasted, row, column));
  if (!TWO_WAYS.includes(field.type) || !text.trim())
    return {
      rows: write(readCell(field.type, text, locale, source)),
      pasted: next.pasted,
    };
  if (holds && answerFor(field.type, next.pasted.chosen[field.id]))
    return readTexts(
      next.rows,
      column,
      field,
      new Map([[key, text]]),
      locale,
      next.pasted,
    );
  const state = next.pasted.readings[field.id] ?? { reading: {}, others: [] };
  return {
    rows: write(readTyped(field.type, text, locale, state)),
    pasted: keepTyped(next.pasted, key, column, text),
  };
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
      typed: new Map([...pasted.typed].filter(([key]) => !gone.has(key))),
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
        ? readHeld(rows, column, field, type, locale, pasted, "all")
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
        "all",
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
    ? readHeld(rows, column, field, type, locale, next, "all")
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
  // The cells the block writes: theirs is new text, the rest may not
  // change silently.
  const written = new Set(block.map((_, offset) => keyAt(offset)));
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
        ? readTexts(
            next.rows,
            column,
            field,
            texts,
            locale,
            next.pasted,
            written,
          )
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
          : settleColumn(
              next.rows,
              column,
              field,
              locale,
              next.pasted,
              written,
            );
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

/**
 * A field removed (#1206): the field at `column`, its cells and its kept
 * text, all by position in one step, so fields and cells cannot fall out
 * of step even beside a field that shares its id. It leaves the key
 * unless another field still has its id.
 */
export function removeColumn(
  table: {
    fields: readonly DataField[];
    rows: readonly ReferenceRow[];
    pasted: Pasted;
    keyFields: readonly string[];
  },
  column: number,
): {
  fields: DataField[];
  rows: ReferenceRow[];
  pasted: Pasted;
  keyFields: string[];
} {
  const id = table.fields[column]?.id;
  const fields = table.fields.filter((_, at) => at !== column);
  return {
    fields,
    rows: table.rows.map((row) => withoutColumn(row, column)),
    pasted: dropPastedColumn(table.pasted, column),
    keyFields: table.keyFields.filter(
      (key) => key !== id || fields.some((field) => field.id === key),
    ),
  };
}
