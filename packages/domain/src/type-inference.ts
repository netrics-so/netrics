import type { DataType } from "./data-expression.js";
import type { Locale } from "./i18n/locale.js";

/**
 * Type inference for text columns (#958): pasted CSV/TSV, entered tables and
 * the "Detect types" preparation step. One reader serves all three, so a
 * column that was detected here also converts in a cast step with the same
 * reading.
 */

/** Types a text column can be read as; JSON is never guessed. */
export type InferredType = Exclude<DataType, "json">;
export const INFERRED_TYPES: readonly InferredType[] = [
  "boolean",
  "integer",
  "decimal",
  "number",
  "date",
  "timestamp",
  "string",
];

/**
 * How text is read as a typed value. Omitted keys take the defaults
 * (decimal point, day before month).
 */
export interface TextReading {
  /** The decimal separator; the other one of "." and "," groups thousands. */
  decimalSeparator?: "." | ",";
  /** Day and month order of dates written with "." or "/". */
  dateOrder?: "dmy" | "mdy";
}

/** What a detected type rests on beyond the data itself. */
export type InferenceAssumption =
  /** Values like 1.234 read differently with the other decimal separator. */
  | "decimal_separator"
  /** Values like 01/02/2026 read differently with the other date order. */
  | "date_order"
  /** A column of only 0 and 1 is read as yes or no, not as numbers. */
  | "boolean_digits"
  /** Times without a zone are read as UTC. */
  | "time_zone";

export interface ColumnInference {
  type: InferredType;
  /**
   * The resolved reading for `type`, in full: a cast keeps it, so values
   * beyond the sample (1,5 after only whole numbers) read the same way.
   */
  reading: TextReading;
  /** The part of `reading` the values made use of, to show (#958). */
  written: TextReading;
  /**
   * certain: only this reading fits the values. assumed: the language's
   * default (or a rule named in `assumptions`) decided. empty: no values,
   * kept as text.
   */
  confidence: "certain" | "assumed" | "empty";
  assumptions: InferenceAssumption[];
  /** Non-empty values the type was inferred from. */
  values: number;
  /**
   * Kept as text although most values read as `type`: the first value that
   * did not, by its position in the column (0-based).
   */
  nearMiss?: { type: InferredType; index: number; value: string };
  /** Kept as text because dates like 01/02/2026 fit either order (en). */
  ambiguousDates?: boolean;
}

export type ReadResult = { ok: true; value: unknown } | { ok: false };
const FAIL: ReadResult = { ok: false };
const ok = (value: unknown): ReadResult => ({ ok: true, value });

const BOOLEAN_WORDS: Readonly<Record<string, boolean>> = {
  true: true,
  false: false,
  yes: true,
  no: false,
  ja: true,
  nein: false,
  "1": true,
  "0": false,
};

interface NumberText {
  negative: boolean;
  whole: string;
  fraction: string;
  exponent?: string;
}

/**
 * A number written with `decimal` as decimal separator (D; the other of
 * "." and "," is G, which groups thousands):
 *
 *   number := "-"? whole (D digit+)? (("e" | "E") ("+" | "-")? digit{1,3})?
 *   whole  := "0" | [1-9] digit* | [1-9] digit{0,2} (G digit{3})+
 *
 * and a grouped whole part (one with G) takes no exponent: 1,234e3 is
 * 1.234e3 written with a decimal comma, never 1234 thousands. So G only
 * ever stands between groups of three digits of a plain or fractional
 * number, and both conventions read an exponent (1,5e3 and 1.5e3). A
 * whole part with a leading zero ("007") is not a number: such values are
 * identifiers. A plus sign is not read either (phone numbers).
 */
function numberText(text: string, decimal: "." | ","): NumberText | null {
  const group = decimal === "." ? "," : ".";
  const d = decimal === "." ? "\\." : ",",
    g = group === "." ? "\\." : ",";
  const match = new RegExp(
    `^(-)?(?:([1-9]\\d{0,2}(?:${g}\\d{3})+)|(0|[1-9]\\d*))(?:${d}(\\d+))?(?:[eE]([+-]?\\d{1,3}))?$`,
  ).exec(text);
  if (!match) return null;
  if (match[2] !== undefined && match[5] !== undefined) return null;
  return {
    negative: !!match[1],
    whole: (match[2] ?? match[3]!).split(group).join(""),
    fraction: match[4] ?? "",
    ...(match[5] !== undefined ? { exponent: match[5] } : {}),
  };
}

const pad = (value: number, length = 2) => String(value).padStart(length, "0");

function calendarDate(year: number, month: number, day: number) {
  if (month < 1 || month > 12 || day < 1 || year < 1) return null;
  const at = new Date(Date.UTC(2000, month - 1, day));
  at.setUTCFullYear(year);
  if (at.getUTCMonth() !== month - 1 || at.getUTCDate() !== day) return null;
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/**
 * A date: ISO 2026-02-01, or day and month with "." or "/" and a 4-digit
 * year. Dotted dates are always day first (01.02.2026 is 1 February); the
 * order applies to slashed dates, so one reading serves a column mixing
 * both.
 */
function dateText(text: string, order: "dmy" | "mdy"): string | null {
  const iso = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text);
  if (iso) return calendarDate(+iso[1]!, +iso[2]!, +iso[3]!);
  const local = /^(\d{1,2})([./])(\d{1,2})\2(\d{4})$/.exec(text);
  if (!local) return null;
  const [a, b] = [+local[1]!, +local[3]!];
  return order === "dmy" || local[2] === "."
    ? calendarDate(+local[4]!, b, a)
    : calendarDate(+local[4]!, a, b);
}

/**
 * A timestamp: a date as above, "T" or a space, hours and minutes, optional
 * seconds and fraction, and an optional zone (Z or ±hh:mm). Without a zone
 * the time is UTC. A plain date is midnight UTC.
 */
function timestampText(
  text: string,
  order: "dmy" | "mdy",
): { value: string; zoned: boolean } | null {
  const match =
    /^(\S+?)(?:[T ](\d{1,2}):(\d\d)(?::(\d\d)(?:[.,](\d{1,9}))?)?\s?(Z|[+-]\d\d:?\d\d)?)?$/.exec(
      text,
    );
  if (!match) return null;
  const date = dateText(match[1]!, order);
  if (!date) return null;
  if (match[2] === undefined)
    return { value: date + "T00:00:00Z", zoned: false };
  const [hours, minutes, seconds] = [+match[2], +match[3]!, +(match[4] ?? 0)];
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  const fraction = match[5] ? "." + match[5] : "";
  let at = Date.parse(`${date}T${pad(hours)}:${pad(minutes)}:${pad(seconds)}Z`);
  if (!Number.isFinite(at)) return null;
  const zone = match[6];
  if (zone && zone !== "Z") {
    const offset = /^([+-])(\d\d):?(\d\d)$/.exec(zone)!;
    const [h, m] = [+offset[2]!, +offset[3]!];
    if (h > 18 || m > 59) return null;
    at -= (offset[1] === "-" ? -1 : 1) * (h * 60 + m) * 60_000;
  }
  const utc = new Date(at);
  if (utc.getUTCFullYear() < 1 || utc.getUTCFullYear() > 9999) return null;
  return {
    value: utc.toISOString().slice(0, 19) + fraction + "Z",
    zoned: !!zone,
  };
}

/**
 * One text value read as `type`: the typed value the dataset stores
 * (numbers for integer and number, canonical text for decimal, date and
 * timestamp). Booleans read true/false, yes/no, ja/nein and 1/0, in any
 * case. Leading and trailing spaces are ignored; callers treat empty text
 * as no value before calling this.
 */
export function readText(
  text: string,
  type: InferredType,
  reading: TextReading = {},
): ReadResult {
  const value = text.trim();
  if (type === "string") return ok(text);
  if (!value) return FAIL;
  if (type === "boolean") {
    const word = value.toLowerCase();
    return Object.hasOwn(BOOLEAN_WORDS, word) ? ok(BOOLEAN_WORDS[word]) : FAIL;
  }
  if (type === "date") {
    const date = dateText(value, reading.dateOrder ?? "dmy");
    return date ? ok(date) : FAIL;
  }
  if (type === "timestamp") {
    const at = timestampText(value, reading.dateOrder ?? "dmy");
    return at ? ok(at.value) : FAIL;
  }
  const number = numberText(value, reading.decimalSeparator ?? ".");
  if (!number) return FAIL;
  const sign = number.negative ? "-" : "";
  if (type === "number") {
    const parsed = Number(
      `${sign}${number.whole}${number.fraction ? "." + number.fraction : ""}${
        number.exponent !== undefined ? "e" + number.exponent : ""
      }`,
    );
    // Out of range: too large, or a nonzero value that underflows to 0.
    if (
      !Number.isFinite(parsed) ||
      (parsed === 0 && /[1-9]/.test(number.whole + number.fraction))
    )
      return FAIL;
    // A whole number written out in full is exact or nothing: one beyond
    // the safe integers is never rounded to a float.
    if (
      number.exponent === undefined &&
      !number.fraction &&
      !Number.isSafeInteger(parsed)
    )
      return FAIL;
    return ok(parsed === 0 ? 0 : parsed);
  }
  if (number.exponent !== undefined) return FAIL;
  if (type === "integer") {
    if (number.fraction) return FAIL;
    const parsed = Number(sign + number.whole);
    return Number.isSafeInteger(parsed) ? ok(parsed === 0 ? 0 : parsed) : FAIL;
  }
  // Decimal: exact, within the dataset's decimal limits (38 digits, 18 after the point).
  const whole = number.whole;
  if (whole.length + number.fraction.length > 38 || number.fraction.length > 18)
    return FAIL;
  const canonical =
    sign + whole + (number.fraction ? "." + number.fraction : "");
  return ok(/^-0(?:\.0+)?$/.test(canonical) ? canonical.slice(1) : canonical);
}

/** Whether every value reads; empty text is no value and always fits. */
export function readColumn(
  values: readonly string[],
  type: InferredType,
  reading: TextReading = {},
):
  | { ok: true; values: unknown[] }
  | { ok: false; index: number; value: string; read: number } {
  const out: unknown[] = [];
  let failure: { index: number; value: string } | undefined,
    read = 0;
  values.forEach((text, index) => {
    if (!text.trim() && type !== "string") {
      out.push(null);
      return;
    }
    const result = readText(text, type, reading);
    if (result.ok) {
      read++;
      out.push(result.value);
    } else failure ??= { index, value: text };
  });
  return failure ? { ok: false, ...failure, read } : { ok: true, values: out };
}

const NUMERIC: ReadonlySet<InferredType> = new Set([
  "integer",
  "decimal",
  "number",
]);

function readingsFor(
  type: InferredType,
  locale: Locale,
  values: readonly string[],
): TextReading[] {
  if (NUMERIC.has(type)) {
    const first = locale === "de" ? "," : ".";
    return [
      { decimalSeparator: first },
      { decimalSeparator: first === "." ? "," : "." },
    ];
  }
  if (type === "date" || type === "timestamp") {
    // Dotted dates are day first everywhere; slashed ones follow the language.
    const slashed = values.some((value) =>
      /^\d{1,2}\/\d{1,2}\//.test(value.trim()),
    );
    const first = slashed && locale === "en" ? "mdy" : "dmy";
    return [
      { dateOrder: first },
      { dateOrder: first === "dmy" ? "mdy" : "dmy" },
    ];
  }
  return [{}];
}

/**
 * The reading `values` fit as `type`, the language's first. `assumed` when
 * another reading fits too and gives other values (1.234 is 1234 in German
 * and 1.234 in English; 01/02/2026 is the first of February or the second
 * of January).
 */
export function readingFor(
  values: readonly string[],
  type: InferredType,
  locale: Locale,
):
  | { ok: true; reading: TextReading; values: unknown[]; assumed: boolean }
  | {
      ok: false;
      /** The reading that read the most values (the language's on a tie). */
      reading: TextReading;
      index: number;
      value: string;
      read: number;
    } {
  let chosen:
    { reading: TextReading; values: unknown[]; assumed: boolean } | undefined;
  let best:
    | {
        ok: false;
        reading: TextReading;
        index: number;
        value: string;
        read: number;
      }
    | undefined;
  for (const reading of readingsFor(type, locale, values)) {
    const result = readColumn(values, type, reading);
    if (!result.ok) {
      if (!best || result.read > best.read) best = { ...result, reading };
      continue;
    }
    if (!chosen) chosen = { reading, values: result.values, assumed: false };
    else if (JSON.stringify(result.values) !== JSON.stringify(chosen.values))
      chosen.assumed = true;
  }
  if (chosen && !chosen.assumed && NUMERIC.has(type)) {
    // "1.234" is 1234 with a decimal comma and 1.234 with a point: the
    // other separator may read the column as another numeric type.
    const other = chosen.reading.decimalSeparator === "," ? "." : ",";
    const result = readColumn(values, "number", { decimalSeparator: other });
    chosen.assumed =
      result.ok &&
      result.values.some(
        (value, index) =>
          value !== null && value !== Number(chosen.values[index]),
      );
  }
  return chosen ? { ok: true, ...chosen } : best!;
}

/**
 * The type of a text column (#958). Every non-empty value must read; the
 * first type in this order that fits wins: boolean, integer, decimal,
 * number (exponents), date, timestamp, otherwise text. See
 * docs/data-processing.md "Type inference" for the rules.
 */
export function inferColumnType(
  values: readonly string[],
  locale: Locale,
): ColumnInference {
  const present = values.filter((value) => value.trim());
  if (!present.length)
    return {
      type: "string",
      reading: {},
      written: {},
      confidence: "empty",
      assumptions: [],
      values: 0,
    };
  let nearMiss: ColumnInference["nearMiss"] | undefined,
    nearRead = 0,
    ambiguousDates = false;
  // The separator is settled for all numeric types at once, so the
  // language's reading of 1.234 is not lost to an integer with the other.
  const numeric = readingFor(values, "number", locale);
  for (const type of INFERRED_TYPES) {
    if (type === "string") break;
    let result = readingFor(values, type, locale);
    if (NUMERIC.has(type) && numeric.ok) {
      const fixed = readColumn(values, type, numeric.reading);
      result = fixed.ok
        ? {
            ok: true,
            reading: numeric.reading,
            values: fixed.values,
            assumed: numeric.assumed,
          }
        : { ...fixed, reading: numeric.reading };
    }
    if (!result.ok) {
      // A mostly fitting type is worth naming, with the value that kept it out.
      if (result.read * 2 >= present.length && result.read > nearRead) {
        nearRead = result.read;
        nearMiss = { type, index: result.index, value: result.value };
      }
      continue;
    }
    const assumptions: InferenceAssumption[] = [];
    if (type === "boolean") {
      const words = new Set(present.map((value) => value.trim().toLowerCase()));
      if ([...words].every((word) => word === "0" || word === "1")) {
        // Only both digits make a yes/no column; 1, 1, 1 is a count.
        if (words.size < 2) continue;
        assumptions.push("boolean_digits");
      }
    }
    if (result.assumed)
      assumptions.push(
        type === "date" || type === "timestamp"
          ? "date_order"
          : "decimal_separator",
      );
    if (
      (type === "date" || type === "timestamp") &&
      result.assumed &&
      locale === "en" &&
      present.some((value) => value.includes("/"))
    ) {
      // English reads month/day only when the values say so.
      ambiguousDates = true;
      continue;
    }
    if (
      type === "timestamp" &&
      present.some(
        (value) =>
          !timestampText(value.trim(), result.reading.dateOrder ?? "dmy")
            ?.zoned,
      )
    )
      assumptions.push("time_zone");
    // What the values made use of, to show: a separator where one was
    // written, a day/month order where a local date was.
    const written: TextReading = {};
    if (
      NUMERIC.has(type) &&
      result.reading.decimalSeparator &&
      present.some((value) => /[.,]/.test(value))
    )
      written.decimalSeparator = result.reading.decimalSeparator;
    if (
      result.reading.dateOrder &&
      present.some((value) => /^\d{1,2}[./]\d{1,2}[./]/.test(value.trim()))
    )
      written.dateOrder = result.reading.dateOrder;
    return {
      type,
      reading: result.reading,
      written,
      confidence: assumptions.length ? "assumed" : "certain",
      assumptions,
      values: present.length,
    };
  }
  return {
    type: "string",
    reading: {},
    written: {},
    confidence: "certain",
    assumptions: [],
    values: present.length,
    ...(nearMiss ? { nearMiss } : {}),
    ...(ambiguousDates ? { ambiguousDates } : {}),
  };
}
