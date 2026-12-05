/**
 * Field formats (#959): how a number is shown, kept apart from what it means
 * (ADR 0022 section 4). A format is presentation only; values are never
 * rewritten. `formatMeasureCell` is the one cell formatter of the web; NetricsKit
 * ports it (`MeasureCell.text`), and `test-vectors/field-formats.json` and
 * `test-vectors/measure-cells.json` keep both identical.
 *
 * Without a format a cell reads as before formats existed: its currency code,
 * or its unit's precision and words (#619, #835).
 */
import {
  amountCurrency,
  currencyExponent,
  CURRENCY_MINOR_UNIT,
  isCurrencyCode,
} from "./currency.js";
import {
  formatDataDate,
  MEASURE_UNIT_FRACTION_DIGITS,
  MEASURE_VALUE_FRACTION_DIGITS,
  measureUnitSuffix,
  measureUnitWords,
  roundDecimalText,
} from "./dashboard-data.js";

export const FIELD_FORMAT_KINDS = [
  "number",
  "count",
  "percent",
  "currency",
  "duration",
] as const;
export type FieldFormatKind = (typeof FIELD_FORMAT_KINDS)[number];
export const PERCENT_BASES = ["ratio", "points"] as const;
export type PercentBase = (typeof PERCENT_BASES)[number];
export const DURATION_UNITS = ["ms", "s", "min", "h", "d"] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number];
/** Fixed fraction digits a format may ask for. */
export const FIELD_FORMAT_MAX_DECIMALS = 6;

/**
 * How a numeric value is shown. `decimals`, where given, is exact: rounded
 * half away from zero and padded ("4.20"); without it, the precision rules
 * of unformatted cells apply (a single value at most two digits, tables
 * every digit; money its currency's minor digits).
 *
 * - `number`: the number and its unit's words ("1,284 downloads").
 * - `count`: a whole number, no unit words.
 * - `percent`: `ratio` values (0.25) times 100, `points` (25) as they are,
 *   then "%".
 * - `currency`: the amount and its code: a fixed `currency`, else the cell's
 *   (the field's `currencyField`); with neither, the bare amount.
 * - `duration`: a value in `unit`, shown in the two largest parts
 *   ("1 h 30 min", "2 d 3 h", "250 ms").
 */
export type FieldFormat =
  | { kind: "number"; decimals?: number }
  | { kind: "count" }
  | { kind: "percent"; base: PercentBase; decimals?: number }
  | { kind: "currency"; currency?: string; decimals?: number }
  | { kind: "duration"; unit: DurationUnit };

/**
 * The format a value is shown with, highest precedence first: the widget's
 * override, the measure's, the field's, then what the unit or currency
 * implies (unit "percent": percent in points; an amount of money: its
 * currency). Null: the type default, which is how unformatted cells read
 * (units with their precision and words). An implied format reads exactly
 * as the cell without one and never scales a value differently (#1008): a
 * rate or a ratio of amounts implies none.
 */
export function effectiveFormat(input: {
  override?: FieldFormat | null;
  measure?: FieldFormat | null;
  field?: FieldFormat | null;
  unit?: string | null;
  currency?: string | null;
}): FieldFormat | null {
  const explicit = input.override ?? input.measure ?? input.field;
  if (explicit) return explicit;
  const reading = unitReading(
    input.unit ?? undefined,
    input.currency ?? undefined,
  );
  if (reading.kind === "money" && reading.currency) return { kind: "currency" };
  if (input.unit === "percent" && !input.currency)
    return { kind: "percent", base: "points" };
  return null;
}

/**
 * A measure cell as widgets and screens receive it (#959, ADR 0032 §8):
 * with its format, and, for clients that do not read formats (TV builds
 * before it), the legacy fields that say the same where they can: a fixed
 * currency as the cell's currency, percent in points as the unit
 * "percent", a count as the unit "count". Values are never rewritten, and
 * a unit or currency the cell has is kept (it says how to read the value).
 */
export function withCellFormat<
  C extends {
    type: string;
    unit?: string | undefined;
    currency?: string | undefined;
  },
>(
  cell: C,
  format: FieldFormat | null | undefined,
): C & { format?: FieldFormat } {
  if (!format || !NUMERIC_TYPES.has(cell.type)) return cell;
  const next: C & { format?: FieldFormat } = { ...cell, format };
  if (format.kind === "currency" && format.currency && !cell.currency) {
    // Only where the unit names no money of its own, nor several parts.
    const reading = unitReading(cell.unit, undefined);
    if (
      !/[/*]/.test(cell.unit ?? "") &&
      (reading.kind === "plain" ||
        (reading.kind === "money" && reading.currency === null))
    )
      next.currency = format.currency;
  } else if (!cell.unit && !cell.currency) {
    if (format.kind === "percent" && format.base === "points")
      next.unit = "percent";
    else if (format.kind === "count") next.unit = "count";
  }
  return next;
}

/** A measure cell as model queries return it. */
export interface FormatCell {
  value: unknown;
  /** Its data type ("decimal", "integer", "date", …). */
  type: string;
  unit?: string | undefined;
  currency?: string | undefined;
}

export interface FormatCellOptions {
  locale: string;
  /** Booleans, in the viewer's language. */
  yes: string;
  no: string;
  /** The viewer's zone (#749), for timestamps; days are never converted. */
  timeZone: string;
  /**
   * A single value (the value view, its total and split lines): at most
   * MEASURE_VALUE_FRACTION_DIGITS where the unit sets no precision and it
   * is no amount of money (#835). Tables and charts keep every digit.
   */
  single?: boolean;
  /** The effective format (`effectiveFormat`); none: as the unit implies. */
  format?: FieldFormat | null;
  /**
   * A change (a percent-change measure with a format): "+" before a value
   * above zero, "−" for one below, "±" for one that reads as zero.
   */
  signed?: boolean;
}

const PLAIN_DECIMAL = /^-?\d+(?:\.\d+)?$/;
const NOT_FINITE = /^[+-]?(?:NaN|Infinity)$/;

/** Cell types whose values formats apply to (decimals may be strings). */
const NUMERIC_TYPES: ReadonlySet<string> = new Set([
  "integer",
  "number",
  "decimal",
]);

/**
 * How a cell's unit and currency read (#959, #1006, #1008), with a format
 * or without, as compare widgets read amounts (`operandOf`,
 * apps/server/src/dashboards/compare-measure.ts). `shift` is the power of
 * ten that brings the value to major units ("EUR_minor": -2).
 *
 * - `money`: an amount ("currency_minor" in the cell's currency,
 *   "EUR_minor", "currency", or no unit with a currency), also per anything
 *   else ("EUR_minor/count", spend per item): shown with its code.
 *   `currency` null: not known; a minor amount then stays unscaled.
 * - `ratio`: an amount per an amount of the same currency
 *   ("EUR_minor/EUR_minor", "currency/currency_minor"): a plain number, both
 *   sides in major units (1 EUR per 100 cents is 0.01 and reads 1).
 * - `rate`: a unit per amount ("clicks/EUR_minor": clicks per EUR), or an
 *   amount per an amount of another currency ("JPY_minor/EUR_minor": JPY
 *   per EUR), shown as `words`/`per` in major units.
 * - `plain`: anything else, with its unit's words. A unit of several
 *   operators ("a/b/c", "a*b") is ambiguous, since a formula's unit names no
 *   brackets: it is never scaled and names no currency.
 */
export type UnitReading =
  | { kind: "plain" }
  | { kind: "money"; currency: string | null; shift: number; minor: boolean }
  | { kind: "ratio"; shift: number }
  | { kind: "rate"; shift: number; words: string; per: string };

interface UnitMoney {
  currency: string | null;
  /** To major units; null when the currency is not known. */
  shift: number | null;
  minor: boolean;
}

export function unitReading(
  unit: string | undefined,
  currency: string | undefined,
): UnitReading {
  const known = currency && isCurrencyCode(currency) ? currency : null;
  const money = (part: string): UnitMoney | null => {
    if (part === "currency") return { currency: known, shift: 0, minor: false };
    if (part === CURRENCY_MINOR_UNIT)
      return {
        currency: known,
        shift: known ? -currencyExponent(known) : null,
        minor: true,
      };
    const code = amountCurrency(part);
    return code
      ? { currency: code, shift: -currencyExponent(code), minor: true }
      : null;
  };
  const amount = (part: UnitMoney): UnitReading => ({
    kind: "money",
    currency: part.currency,
    shift: part.shift ?? 0,
    minor: part.minor && part.shift !== null,
  });
  // An amount whose currency comes from its field (`currencyField`).
  const byCurrency: UnitReading = known
    ? { kind: "money", currency: known, shift: 0, minor: false }
    : { kind: "plain" };
  if (!unit) return byCurrency;
  const parts = unit.split("/");
  if (unit.includes("*") || parts.length > 2) return { kind: "plain" };
  const [top = "", bottom] = parts;
  const above = money(top);
  const below = bottom === undefined ? null : money(bottom);
  if (!below) return above ? amount(above) : byCurrency;
  if (!above)
    return below.shift === null
      ? { kind: "plain" }
      : {
          kind: "rate",
          shift: -below.shift,
          words: top,
          per: below.currency ?? bottom!,
        };
  if (
    above.shift === null ||
    below.shift === null ||
    above.currency === null ||
    below.currency === null
  )
    return top === bottom ? { kind: "ratio", shift: 0 } : { kind: "plain" };
  if (above.currency !== below.currency)
    return {
      kind: "rate",
      shift: above.shift - below.shift,
      words: above.currency,
      per: below.currency,
    };
  return { kind: "ratio", shift: above.shift - below.shift };
}

/** What follows a number for its unit, a currency code aside. */
function readingSuffix(
  reading: UnitReading,
  unit: string | undefined,
  locale: string,
): string {
  if (reading.kind === "rate")
    return ` ${measureUnitWords(reading.words, locale)}/${reading.per}`;
  // An ambiguous unit over amounts names no money it cannot scale.
  if (
    reading.kind === "plain" &&
    !unit
      ?.split(/[/*]/)
      .some((part) => part.startsWith("currency") || amountCurrency(part))
  )
    return measureUnitSuffix(unit, locale);
  return "";
}

/**
 * A plain decimal in major units, on its digits (never rounded, trailing
 * zeros dropped: "150" EUR cents → "1.5"); as it is where nothing shifts.
 */
function readingDigits(text: string, reading: UnitReading): string {
  if (reading.kind === "plain" || !readingShifts(reading)) return text;
  return trimDecimalText(shiftDecimalText(text, reading.shift));
}

/** Whether a reading shifts a value's digits (to major units). */
function readingShifts(reading: UnitReading): boolean {
  return !(
    reading.kind === "plain" ||
    (reading.kind === "money" && !reading.minor && reading.shift === 0)
  );
}

/**
 * A cell as shown: a number and what follows it ("12.5" and "%"), or text
 * (a day, yes or no, a label, "—").
 */
type CellParts =
  { number: string; suffix: string } | { text: string; suffix?: string };

/** A measure cell as shown. */
export function formatMeasureCell(
  cell: FormatCell,
  options: FormatCellOptions,
): string {
  const parts = cellParts(cell, options);
  if ("text" in parts) return parts.text + (parts.suffix ?? "");
  return (
    (options.signed && NUMERIC_TYPES.has(cell.type)
      ? signedNumber(parts.number)
      : parts.number) + parts.suffix
  );
}

/**
 * A change's sign, taken from the number as shown: "+" above zero, "−"
 * below, "±" where it reads as zero ("-0.00" reads ±0.00).
 */
function signedNumber(number: string): string {
  if (!/[1-9]/.test(number)) return `±${number.replace(/^-/, "")}`;
  return number.startsWith("-") ? `−${number.slice(1)}` : `+${number}`;
}

function cellParts(cell: FormatCell, options: FormatCellOptions): CellParts {
  const { type, unit, value } = cell;
  if (value === null || value === undefined) return { text: "—" };
  // A NaN or infinity is no value to show, with a format or without.
  if (
    typeof value === "number"
      ? !Number.isFinite(value)
      : typeof value === "string" &&
        NUMERIC_TYPES.has(type) &&
        NOT_FINITE.test(value)
  )
    return { text: "—" };
  const format = options.format ?? null;
  const single = options.single ?? false;
  // Formats are for numbers: yes/no, days, times and text (a label that
  // looks like a number, "01234") read as without one.
  if (
    format === null ||
    !NUMERIC_TYPES.has(type) ||
    impliedByCell(format, cell)
  )
    return unformattedCell(cell, options.locale, options, single);
  let text: string;
  if (typeof value === "number") text = plainDecimalText(value);
  else if (typeof value === "string" && PLAIN_DECIMAL.test(value))
    text = shiftDecimalText(value, 0);
  else return { text: String(value) };
  // The amount's currency: a single-currency unit's ("EUR_minor",
  // "EUR_minor/count"), the cell's, else a fixed one; a ratio or rate of
  // amounts has none.
  const fixed = format.kind === "currency" ? format.currency : undefined;
  const reading = unitReading(unit, cell.currency || fixed);
  const currency =
    reading.kind === "money" ? (reading.currency ?? fixed) : undefined;
  // Minor units in major ones, and both sides of a ratio or rate in major
  // units, on the digits: only the display rounds.
  const raw = readingDigits(text, reading);
  const decimals = clampDecimals(
    format.kind === "count" || format.kind === "duration"
      ? undefined
      : format.decimals,
  );
  const locale = options.locale;
  // Without fixed decimals: a unit's precision, else at most two digits for
  // a single value.
  const loose =
    (unit ? MEASURE_UNIT_FRACTION_DIGITS[unit] : undefined) ??
    (single ? MEASURE_VALUE_FRACTION_DIGITS : undefined);
  switch (format.kind) {
    case "number":
      // Money and money per money name no unit words ("EUR_minor/count");
      // rates and other units keep theirs ("clicks/EUR").
      return {
        number: decimalText(raw, locale, decimals, loose),
        suffix: readingSuffix(reading, unit, locale),
      };
    case "count":
      return { number: decimalText(raw, locale, 0, undefined), suffix: "" };
    case "percent": {
      const points = format.base === "ratio" ? shiftDecimalText(raw, 2) : raw;
      return {
        number: decimalText(points, locale, decimals, loose),
        suffix: "%",
      };
    }
    case "currency": {
      // A ratio is a bare number; a rate keeps its words.
      if (!currency)
        return {
          number: decimalText(raw, locale, decimals, loose),
          suffix:
            reading.kind === "rate" ? readingSuffix(reading, unit, locale) : "",
        };
      // Money keeps its minor digits unless decimals are fixed.
      const amount =
        decimals === undefined
          ? groupedDecimalText(raw, locale, currencyExponent(currency))
          : decimalText(raw, locale, decimals, undefined);
      return { number: amount, suffix: ` ${currency}` };
    }
    case "duration":
      return { number: durationText(raw, format.unit, locale), suffix: "" };
  }
}

/**
 * Whether a format says what the cell's unit or currency already says, so
 * the cell reads exactly as without it: percent in points without decimals
 * on a "percent" unit, an amount's own currency without decimals (both
 * paths scale amounts alike, #1006).
 */
function impliedByCell(format: FieldFormat, cell: FormatCell): boolean {
  if (format.kind === "percent")
    return (
      format.base === "points" &&
      format.decimals === undefined &&
      cell.unit === "percent" &&
      !cell.currency
    );
  if (format.kind !== "currency" || format.decimals !== undefined) return false;
  const reading = unitReading(cell.unit, cell.currency);
  return (
    reading.kind === "money" &&
    reading.currency !== null &&
    (format.currency === undefined || format.currency === reading.currency)
  );
}

/**
 * A cell without a format (#619, #835): as its unit or currency implies,
 * amounts in major units with their code, a ratio of amounts as a plain
 * number, a rate with its words (#1006).
 */
function unformattedCell(
  cell: FormatCell,
  locale: string,
  options: FormatCellOptions,
  single: boolean,
): CellParts {
  const { type, unit } = cell;
  // Money is read for numbers only: text that looks like digits ("00150"
  // in "EUR_minor") keeps its value, with its cell's currency or its unit's
  // words as before formats (review of #1019).
  const numeric = NUMERIC_TYPES.has(type);
  const reading: UnitReading = numeric
    ? unitReading(unit, cell.currency)
    : { kind: "plain" };
  const currency = numeric
    ? reading.kind === "money"
      ? (reading.currency ?? undefined)
      : undefined
    : cell.currency || undefined;
  // A number is read on its digits, as a format reads it, so both share one
  // precision rule (1e-20 is no 0, 1.5 EUR reads "1.50 EUR").
  const shifted = numeric
    ? (shiftedValue(cell.value, reading) ??
      (typeof cell.value === "number" && Number.isFinite(cell.value)
        ? plainDecimalText(cell.value)
        : null))
    : null;
  const value = shifted ?? cell.value;
  if (value === null || value === undefined) return { text: "—" };
  if (type === "boolean") return { text: value ? options.yes : options.no };
  // Days and timestamps as people read them; the viewer's time zone for times.
  const date = formatDataDate(value, type, locale, options.timeZone);
  if (date !== null) return { text: date };
  // A unit with a display precision (ratings) is rounded, and so is a single
  // value without one; the value stays exact.
  const fractionDigits =
    (unit ? MEASURE_UNIT_FRACTION_DIGITS[unit] : undefined) ??
    (single && !currency ? MEASURE_VALUE_FRACTION_DIGITS : undefined);
  // Decimal strings must never pass through Number, including beyond IEEE-754 precision.
  let text: string | undefined;
  if (
    (typeof value === "string" ||
      (typeof value === "number" && Number.isSafeInteger(value))) &&
    (type === "decimal" || currency || shifted !== null) &&
    PLAIN_DECIMAL.test(String(value))
  ) {
    const raw =
      fractionDigits === undefined
        ? String(value)
        : roundDecimalText(String(value), fractionDigits);
    text = groupedDecimalText(
      raw,
      locale,
      currency ? currencyExponent(currency) : 0,
    );
  } else if (typeof value === "number")
    text = new Intl.NumberFormat(locale, {
      maximumFractionDigits: fractionDigits ?? 18,
    }).format(value);
  // Its currency, or its unit's word (#835): "%", "★", "downloads", "°C",
  // "clicks/EUR".
  const suffix = currency
    ? ` ${currency}`
    : numeric
      ? readingSuffix(reading, unit, locale)
      : measureUnitSuffix(unit, locale);
  // Other text keeps them too, as before formats existed; it has no sign.
  if (text === undefined) return { text: String(value), suffix };
  return { number: text, suffix };
}

/**
 * A value in major units as its reading says (`readingDigits`), as plain
 * decimal text; null where nothing shifts or it is no plain number.
 */
function shiftedValue(value: unknown, reading: UnitReading): string | null {
  const text =
    typeof value === "number"
      ? Number.isFinite(value)
        ? plainDecimalText(value)
        : null
      : typeof value === "string" && PLAIN_DECIMAL.test(value)
        ? value
        : null;
  if (text === null || !readingShifts(reading)) return null;
  return readingDigits(text, reading);
}

/** Fixed decimals within 0…FIELD_FORMAT_MAX_DECIMALS; none stays none. */
function clampDecimals(decimals: number | undefined): number | undefined {
  if (decimals === undefined || !Number.isFinite(decimals)) return undefined;
  return Math.min(FIELD_FORMAT_MAX_DECIMALS, Math.max(0, Math.trunc(decimals)));
}

/**
 * A plain decimal rounded: to exactly `fixed` digits where given, else to
 * at most `loose` digits (none: every digit), then grouped.
 */
function decimalText(
  raw: string,
  locale: string,
  fixed: number | undefined,
  loose: number | undefined,
): string {
  if (fixed !== undefined)
    return groupedDecimalText(roundDecimalText(raw, fixed), locale, fixed);
  return groupedDecimalText(
    loose === undefined ? raw : roundDecimalText(raw, loose),
    locale,
    0,
  );
}

/**
 * A plain decimal string with the locale's grouping and decimal separator,
 * at least `minimumFraction` fraction digits; never through a float.
 */
function groupedDecimalText(
  raw: string,
  locale: string,
  minimumFraction: number,
): string {
  const negative = raw.startsWith("-");
  const [whole = "0", fraction = ""] = (negative ? raw.slice(1) : raw).split(
    ".",
  );
  const digits = fraction.padEnd(minimumFraction, "0");
  const grouped = new Intl.NumberFormat(locale).format(BigInt(whole));
  const separator =
    new Intl.NumberFormat(locale)
      .formatToParts(1.1)
      .find((part) => part.type === "decimal")?.value ?? ".";
  return `${negative ? "-" : ""}${grouped}${digits ? separator + digits : ""}`;
}

/**
 * A finite number's shortest round-trip text without an exponent, as
 * NetricsKit's `MeasureCell.plainDecimal`: 1e21 → "1000000000000000000000",
 * 1.5e-7 → "0.00000015", -0 → "0".
 */
export function plainDecimalText(value: number): string {
  if (value === 0) return "0";
  const text = String(Math.abs(value));
  const [mantissa = "0", exponentText] = text.split("e");
  const [integer = "0", given = ""] = mantissa.split(".");
  let whole = integer;
  let fraction = given;
  const exponent = exponentText === undefined ? 0 : Number(exponentText);
  if (exponent > 0) {
    fraction = fraction.padEnd(exponent, "0");
    whole += fraction.slice(0, exponent);
    fraction = fraction.slice(exponent);
  } else if (exponent < 0) {
    whole = whole.padStart(-exponent + 1, "0");
    fraction = whole.slice(whole.length + exponent) + fraction;
    whole = whole.slice(0, whole.length + exponent);
  }
  fraction = fraction.replace(/0+$/, "");
  whole = whole.replace(/^0+(?=\d)/, "");
  return `${value < 0 ? "-" : ""}${whole || "0"}${fraction ? `.${fraction}` : ""}`;
}

/**
 * A plain decimal times 10^places, on its digits ("0.255", 2 → "25.5";
 * "150", -2 → "1.50"), leading zeros dropped; trailing zeros are kept.
 */
function shiftDecimalText(raw: string, places: number): string {
  const negative = raw.startsWith("-");
  const [whole = "0", fraction = ""] = (negative ? raw.slice(1) : raw).split(
    ".",
  );
  let integer: string;
  let rest: string;
  if (places >= 0) {
    const padded = fraction.padEnd(places, "0");
    integer = whole + padded.slice(0, places);
    rest = padded.slice(places);
  } else {
    const padded = whole.padStart(-places + 1, "0");
    integer = padded.slice(0, padded.length + places);
    rest = padded.slice(padded.length + places) + fraction;
  }
  integer = integer.replace(/^0+(?=\d)/, "");
  return `${negative ? "-" : ""}${integer}${rest ? `.${rest}` : ""}`;
}

/** A plain decimal without trailing fraction zeros or a negative zero. */
function trimDecimalText(raw: string): string {
  const text = raw.includes(".") ? raw.replace(/\.?0+$/, "") : raw;
  return /^-?0$/.test(text) ? "0" : text;
}

/** Milliseconds per duration unit. */
const DURATION_MS: Readonly<Record<DurationUnit, bigint>> = {
  ms: 1n,
  s: 1_000n,
  min: 60_000n,
  h: 3_600_000n,
  d: 86_400_000n,
};
/** The parts a duration is shown in, largest first, in seconds. */
const DURATION_PARTS: ReadonlyArray<[DurationUnit, bigint]> = [
  ["d", 86_400n],
  ["h", 3_600n],
  ["min", 60n],
  ["s", 1n],
];
/** Beyond this many milliseconds a duration reads as its plain value. */
const DURATION_MAX_MS = BigInt(Number.MAX_SAFE_INTEGER);

/**
 * A duration as people read it, the same units in every language: below one
 * second in whole milliseconds ("250 ms"), below a minute in seconds to a
 * tenth ("1.5 s", "59.4 s"); else rounded to whole seconds and shown in its
 * largest part and the next one when that is not zero ("1 h 30 min", "2 d",
 * "1 min 5 s"); smaller parts are left out. Zero reads
 * "0" and the format's unit; a value too large for that, as a number with
 * its unit.
 */
function durationText(raw: string, unit: DurationUnit, locale: string): string {
  const negative = raw.startsWith("-");
  const [whole = "0", fraction = ""] = (negative ? raw.slice(1) : raw).split(
    ".",
  );
  // The exact magnitude in milliseconds is scaled / 10^fraction.length;
  // each display unit rounds it once, half away from zero.
  const scaled = BigInt(whole + fraction) * DURATION_MS[unit];
  const roundAt = (places: number) => {
    const divisor = 10n ** BigInt(fraction.length + places);
    return (scaled * 2n + divisor) / (divisor * 2n);
  };
  const ms = roundAt(0);
  if (ms > DURATION_MAX_MS)
    return `${groupedDecimalText(raw, locale, 0)} ${unit}`;
  if (ms === 0n) return `0 ${unit}`;
  const sign = negative ? "-" : "";
  if (ms < 1_000n) return `${sign}${ms} ms`;
  // Below a minute: seconds to a tenth ("1.5 s", "59.4 s").
  const tenths = roundAt(2);
  if (tenths < 600n) {
    const text = roundDecimalText(`${tenths / 10n}.${tenths % 10n}`, 1);
    return `${sign}${groupedDecimalText(text, locale, 0)} s`;
  }
  let seconds = roundAt(3);
  const counts = DURATION_PARTS.map(([name, size]) => {
    const count = seconds / size;
    seconds %= size;
    return { name, count };
  });
  // The largest part, and the one after it when that is not zero.
  const first = counts.findIndex((part) => part.count > 0n);
  return (
    sign +
    counts
      .slice(first, first + 2)
      .filter((part) => part.count > 0n)
      .map(
        (part) =>
          `${groupedDecimalText(part.count.toString(), locale, 0)} ${part.name}`,
      )
      .join(" ")
  );
}
