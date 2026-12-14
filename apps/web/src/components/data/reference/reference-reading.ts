/**
 * How a reference table cell's text becomes a stored value. The rule that
 * holds for every path: a cell never stores another number, date or
 * boolean than the one its text unambiguously says. Text that reads in
 * two ways, or in none, is kept as it is and marked (`unread`), and a
 * marked cell blocks the save.
 *
 * A cell remembers where its text came from (`stored`): the editor wrote
 * it as the stored form of a value it had read, or the server sent it as
 * a typed value. Such text is read as stored notation (1234.5, in no
 * language) whatever type its column gets. Any other text is the user's
 * and is read in the page's notation. `writeCell` is the only writer of a
 * cell and sets both marks from `readCell`'s answer, so neither mark can
 * outlive the text it describes.
 */
import {
  readText,
  validateDataValue,
  type DataField,
  type DataLiteral,
  type DataType,
  type InferredType,
  type Locale,
  type TextReading,
} from "@netrics/domain";
import {
  newDataId,
  referenceCellText,
  referenceCellValue,
} from "@/lib/data-editing";
import { literalFromInput, literalInputText } from "@/lib/literal-input";

export type ReferenceRow = {
  key: string;
  cells: string[];
  /**
   * Columns whose text does not read as the field's type (a German 1.234,
   * a 1.5 in a whole-number column): kept, marked, never saved.
   */
  unread?: readonly number[];
  /**
   * Columns whose text is a stored form: written by `readCell` when it
   * read a value, or loaded as a typed value, and not edited since.
   */
  stored?: readonly number[];
};

export const newRow = (width: number): ReferenceRow => ({
  key: newDataId(),
  cells: Array.from({ length: width }, () => ""),
});

/** Types whose text is read into another, stored form. */
const READ: readonly DataType[] = [
  "integer",
  "number",
  "decimal",
  "date",
  "boolean",
];
export const NUMERIC: readonly DataType[] = ["integer", "number", "decimal"];

/** How the page writes a type's text: its decimal separator, its date order. */
export const pageReading = (type: DataType, locale: Locale): TextReading =>
  NUMERIC.includes(type)
    ? { decimalSeparator: locale === "de" ? "," : "." }
    : { dateOrder: locale === "en" ? "mdy" : "dmy" };

/** A row as the server stored it: typed values are stored forms. */
export const loadedRow = (
  fields: readonly DataField[],
  values: Record<string, unknown>,
): ReferenceRow => {
  const cells = fields.map((field) =>
    referenceCellText(field.type, values[field.id]),
  );
  const stored = fields.flatMap((field, column) =>
    READ.includes(field.type) && cells[column] !== "" ? [column] : [],
  );
  return { key: newDataId(), cells, ...(stored.length ? { stored } : {}) };
};

/** The text a stored value shows and edits with: a decimal comma in German. */
export function cellShown(type: DataType, stored: string, locale: Locale) {
  if (!NUMERIC.includes(type) || stored === "") return stored;
  try {
    validateDataValue(type, referenceCellValue(type, stored, false), false);
  } catch {
    return stored;
  }
  return literalInputText(
    { kind: "literal", type, value: stored } as DataLiteral,
    locale,
  );
}

/**
 * Where a text comes from, which decides how it is read. Nothing set: the
 * user typed it (or pasted cells), in the page's notation.
 */
export type CellSource = {
  /** A stored form (see `ReferenceRow.stored`): read as stored notation. */
  stored?: boolean;
  /** A pasted table's text: read with its column's reading (#958). */
  reading?: TextReading;
  /**
   * With `reading`: the readings the column's values do not rule out
   * besides it; a text one of them reads as another value is not read.
   * Without (typed text): the readings in use in the cell's column other
   * than the page's (#1181); a text one of them reads as another value
   * than the page's notation does is not read either.
   */
  others?: readonly TextReading[];
  /** Data from a spreadsheet: text with a leading quote keeps it. */
  raw?: boolean;
};

/** A cell's text after reading, and the two marks `writeCell` sets. */
export type CellRead = { text: string; read: boolean; stored: boolean };

const TRUE_WORDS = new Set(["true", "wahr"]);
const FALSE_WORDS = new Set(["false", "falsch"]);

/**
 * A number's digits and power of ten without leading or trailing zeros,
 * so 1.50, 15e-1 and 1.5 compare equal; null when `plain` is no number.
 */
function exactForm(plain: string): string | null {
  const match = /^(-?)(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i.exec(plain);
  if (!match || !(match[2] || match[3])) return null;
  const fraction = match[3]!;
  let digits = (match[2]! + fraction).replace(/^0+/, "");
  let power = Number(match[4] ?? 0) - fraction.length;
  const zeros = /0+$/.exec(digits)?.[0].length ?? 0;
  digits = digits.slice(0, digits.length - zeros);
  power += zeros;
  return digits ? `${match[1]}${digits}e${power}` : "0";
}

/**
 * Whether a floating-point number holds what `plain` (stored notation)
 * says: its own shortest text is the same number. 0.1 is; a number of 20
 * digits is not (it would be saved rounded).
 */
export function exactNumber(plain: string): boolean {
  const form = exactForm(plain);
  return form !== null && form === exactForm(String(Number(plain)));
}

/** A column reading's text in stored notation (it read as a number). */
const plainNumber = (text: string, reading: TextReading) => {
  const decimal = reading.decimalSeparator ?? ".";
  return text
    .trim()
    .split(decimal === "." ? "," : ".")
    .join("")
    .replace(decimal, ".");
};

/**
 * Whether `other` reads a text as another value than `reading` did
 * (1.234 is 1234 or 1.234; 01/02/2026 is a day in February or January).
 * Numbers are compared as numbers of any kind, so a whole-number column's
 * 1.234 counts although only one reading gives a whole number.
 */
export function readsDifferently(
  type: DataType,
  text: string,
  reading: TextReading,
  other: TextReading,
): boolean {
  if (type === "string" || type === "json") return false;
  const kinds: readonly InferredType[] = NUMERIC.includes(type)
    ? ["decimal", "number"]
    : [type];
  return kinds.some((kind) => {
    const second = readText(text, kind, other);
    if (!second.ok) return false;
    const first = readText(text, kind, reading);
    return !first.ok || first.value !== second.value;
  });
}

/**
 * The one way a cell's text becomes a stored value, for every path that
 * writes a cell (typing, a block paste, "Paste a table", a type change,
 * the answer to a column's reading question).
 *
 * - A stored form is read as stored notation.
 * - Typed text is read in the page's notation through lib/literal-input
 *   (1234,5 in German is 1234.5; a thousands separator is never read),
 *   and not at all where its column's text is read another way that
 *   gives another value (`others`, #1181).
 * - A pasted table's text is read with its column's reading, and not at
 *   all when another reading still possible gives another value.
 * - true/false and WAHR/FALSCH read as booleans in any case.
 * - A number a floating-point field would round is not read.
 *
 * Text that is not read is kept (`read` false). Text, typed timestamps
 * and structured data are kept as they are; their check is the server's
 * own (`valueProblem`).
 */
export function readCell(
  type: DataType,
  text: string,
  locale: Locale,
  source: CellSource = {},
): CellRead {
  const kept = (read: boolean): CellRead => ({
    text,
    read,
    stored: !!source.stored,
  });
  const value = (stored: string): CellRead => ({
    text: stored,
    read: true,
    stored: true,
  });
  if (type === "string")
    return source.raw && text.startsWith('"')
      ? { text: JSON.stringify(text), read: true, stored: false }
      : kept(true);
  if (!text.trim()) return { text: "", read: true, stored: false };
  if (type === "json") return kept(true);
  if (type === "boolean") {
    const word = text.trim().toLowerCase();
    if (TRUE_WORDS.has(word)) return value("true");
    if (FALSE_WORDS.has(word)) return value("false");
    if (!source.reading) return kept(false);
  }
  if (source.reading) {
    const { reading } = source;
    const read = readText(text, type, reading);
    if (
      !read.ok ||
      source.others?.some((other) =>
        readsDifferently(type, text, reading, other),
      ) ||
      (type === "number" && !exactNumber(plainNumber(text, reading)))
    )
      return kept(false);
    return value(referenceCellText(type, read.value));
  }
  if (type === "timestamp") return kept(true);
  if (
    !source.stored &&
    source.others?.some((other) =>
      readsDifferently(type, text.trim(), pageReading(type, locale), other),
    )
  )
    return kept(false);
  // Stored notation is lib/literal-input's English: a decimal point, no
  // thousands separators.
  const notation: Locale = source.stored ? "en" : locale;
  const own = notation === "de" ? "," : ".";
  const trimmed = text.trim();
  const plain = own === "," ? trimmed.replace(",", ".") : trimmed;
  const literal = literalFromInput(type, text, notation);
  if (literal)
    return (type === "number" || type === "integer") && !exactNumber(plain)
      ? kept(false)
      : value(String(literal.value));
  // A decimal written in this notation but too long (places past 18, more
  // than 38 digits) is read, so its cell names the limit.
  if (
    type === "decimal" &&
    !trimmed.includes(own === "," ? "." : ",") &&
    /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(plain)
  )
    return value(plain);
  return kept(false);
}

const without = (list: readonly number[] | undefined, column: number) =>
  (list ?? []).filter((at) => at !== column);

/**
 * A row with one cell written: its text and both marks, from what
 * `readCell` answered. The only writer of a cell.
 */
export function writeCell(
  row: ReferenceRow,
  column: number,
  cell: CellRead,
): ReferenceRow {
  const unread = without(row.unread, column);
  const stored = without(row.stored, column);
  if (cell.text !== "") {
    if (!cell.read) unread.push(column);
    if (cell.stored) stored.push(column);
  }
  return {
    key: row.key,
    cells: row.cells.map((text, at) => (at === column ? cell.text : text)),
    ...(unread.length ? { unread } : {}),
    ...(stored.length ? { stored } : {}),
  };
}

/** A row without one column: its cells and marks shift. */
export const withoutColumn = (
  row: ReferenceRow,
  column: number,
): ReferenceRow => {
  const shifted = (list: readonly number[] | undefined) =>
    without(list, column).map((at) => (at > column ? at - 1 : at));
  const unread = shifted(row.unread);
  const stored = shifted(row.stored);
  return {
    key: row.key,
    cells: row.cells.filter((_, at) => at !== column),
    ...(unread.length ? { unread } : {}),
    ...(stored.length ? { stored } : {}),
  };
};

/**
 * A column given another type, each cell read again by `readCell` from
 * what it is: a cell that still holds a pasted table's text from that
 * text, with the column's reading for the new type; a stored form as
 * stored notation (1.234 stays 1.234 in every language, through Text and
 * back); any other text as typed in the page's notation, and marked where
 * the column's settled reading, against the page's, reads it otherwise.
 */
export function retypeCells(
  rows: readonly ReferenceRow[],
  column: number,
  to: DataType,
  locale: Locale,
  pasted?: ColumnTexts,
): ReferenceRow[] {
  const against = pasted && againstPage(to, pasted, locale);
  return rows.map((row) => {
    const raw = pasted?.cells.get(row.key)?.[column];
    const typed = pasted?.typed?.get(row.key)?.[column];
    return writeCell(
      row,
      column,
      typeof raw === "string"
        ? readCell(to, raw, locale, {
            reading: pasted!.reading,
            others: pasted!.others,
            raw: true,
          })
        : typeof typed === "string" && TYPED.includes(to)
          ? readTyped(to, typed, locale, pasted!)
          : readCell(to, row.cells[column] ?? "", locale, {
              stored: !!row.stored?.includes(column),
              ...(against ? { others: [against] } : {}),
            }),
    );
  });
}

/** A column's kept text and how it reads now (`retypeCells`). */
export type ColumnTexts = {
  /** Data text: it decides the column's reading. */
  cells: ReadonlyMap<string, readonly (string | null)[]>;
  /** Typed text: read again with the column, never deciding it. */
  typed?: ReadonlyMap<string, readonly (string | null)[]>;
  reading: TextReading;
  others: readonly TextReading[];
  /** `reading` is the user's answer (shown, and switchable). */
  answered?: boolean;
};

/** The types whose typed text is kept and read again (two notations). */
const TYPED: readonly DataType[] = [...NUMERIC, "date"];

/**
 * A typed text read against its column (#1181 review): with the user's
 * answer when there is one; else in the page's notation where no other
 * reading is possible in the column; else as the value every reading
 * that reads it agrees on, and marked where two readings disagree. The
 * column's data never decides typed text, only the user's answer does.
 */
export function readTyped(
  type: DataType,
  text: string,
  locale: Locale,
  column: Pick<ColumnTexts, "reading" | "others" | "answered">,
): CellRead {
  if (column.answered)
    return readCell(type, text, locale, {
      reading: column.reading,
      raw: true,
    });
  const page = pageReading(type, locale);
  const kind = (reading: TextReading) =>
    NUMERIC.includes(type) ? reading.decimalSeparator : reading.dateOrder;
  const others = [column.reading, ...column.others].filter(
    (reading) => kind(reading) && kind(reading) !== kind(page),
  );
  if (!others.length || !text.trim()) return readCell(type, text, locale);
  // Two readings that both read it (as a number of any kind) and give
  // different values: only the user's answer may decide.
  if (
    others.some(
      (other) =>
        readsDifferently(type, text.trim(), page, other) &&
        readsDifferently(type, text.trim(), other, page),
    )
  )
    return { text, read: false, stored: false };
  const reads = [page, ...others]
    .map((reading) => readCell(type, text, locale, { reading, raw: true }))
    .filter((cell) => cell.read);
  return reads.length && reads.every((cell) => cell.text === reads[0]!.text)
    ? reads[0]!
    : { text, read: false, stored: false };
}

/**
 * The reading a column's text is settled on when it is not the page's
 * notation (answered so, or chosen by the values), else undefined: the
 * reading typed text of the column must not contradict (#1181).
 */
export function againstPage(
  type: DataType,
  state: { reading: TextReading; others: readonly TextReading[] },
  locale: Locale,
): TextReading | undefined {
  const page = pageReading(type, locale);
  const { reading } = state;
  if (state.others.length || !(reading.decimalSeparator || reading.dateOrder))
    return undefined;
  const same = NUMERIC.includes(type)
    ? reading.decimalSeparator === page.decimalSeparator
    : reading.dateOrder === page.dateOrder;
  return same ? undefined : reading;
}
