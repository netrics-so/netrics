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
import { amountCurrency, currencyExponent } from "./currency.js";
import {
  formatDataDate,
  MEASURE_UNIT_FRACTION_DIGITS,
  MEASURE_VALUE_FRACTION_DIGITS,
  measureUnitSuffix,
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
 * implies (unit "percent": percent in points; a currency: that currency).
 * Null: the type default, which is how unformatted cells read (units with
 * their precision and words). An implied format reads exactly as the cell
 * without one.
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
  if (input.currency) return { kind: "currency" };
  if (input.unit === "percent") return { kind: "percent", base: "points" };
  return null;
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
 * The money in a unit (#959), as compare widgets read it
 * (`operandOf`, apps/server/src/dashboards/compare-measure.ts):
 * - `minor`: the currency whose minor units the value is in
 *   ("currency_minor": the cell's, "EUR_minor": EUR), also as the numerator
 *   of an amount per unit ("EUR_minor/count", spend per item);
 * - `perAmount`: an amount per amount ("EUR_minor/EUR_minor",
 *   "currency/currency_minor"), a plain number once `shift` (the powers of
 *   ten between the numerator's scale and the denominator's) is applied:
 *   1 EUR per 100 cents is 0.01 and reads 1. A unit per amount ("clicks/currency")
 *   is no money and keeps its unit.
 */
export function unitAmount(
  unit: string | undefined,
  currency: string | undefined,
): { minor: string | null; perAmount: boolean; shift: number } {
  const [base = "", per] = unit?.split("/") ?? [];
  const isAmount = (part: string) =>
    part.startsWith("currency") || amountCurrency(part) !== null;
  if (per !== undefined && isAmount(per)) {
    if (!isAmount(base)) return { minor: null, perAmount: false, shift: 0 };
    // Major units ("currency") of the cell's currency are 10^exponent minor ones.
    const scale = (part: string) =>
      part === "currency" && currency ? currencyExponent(currency) : 0;
    return { minor: null, perAmount: true, shift: scale(base) - scale(per) };
  }
  return {
    minor: base === "currency_minor" ? currency || null : amountCurrency(base),
    perAmount: false,
    shift: 0,
  };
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
  // The amount's currency: the cell's, a single-currency unit's
  // ("EUR_minor", "EUR_minor/count"), else a fixed one; an amount per amount
  // has none.
  const fixed = format.kind === "currency" ? format.currency : undefined;
  const amount = unitAmount(unit, cell.currency || fixed);
  const currency = amount.perAmount
    ? undefined
    : cell.currency || amount.minor || fixed || undefined;
  // Minor units in major ones, and an amount per amount in the same scale
  // above and below, on the digits: only the display rounds.
  const minor = amount.minor;
  const raw = minor
    ? trimDecimalText(shiftDecimalText(text, -currencyExponent(minor)))
    : amount.shift
      ? trimDecimalText(shiftDecimalText(text, amount.shift))
      : text;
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
      // other units keep theirs ("clicks/currency").
      return {
        number: decimalText(raw, locale, decimals, loose),
        suffix:
          amount.minor || amount.perAmount
            ? ""
            : measureUnitSuffix(unit, locale),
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
      if (!currency)
        return {
          number: decimalText(raw, locale, decimals, loose),
          suffix: "",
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
 * on a "percent" unit, its own currency without decimals, where reading it
 * without a format scales the amount as the format does (only plain
 * "currency_minor" is shifted there; "EUR_minor" and "EUR_minor/count" are
 * not, and an amount per amount is no money).
 */
function impliedByCell(format: FieldFormat, cell: FormatCell): boolean {
  if (format.kind === "percent")
    return (
      format.base === "points" &&
      format.decimals === undefined &&
      cell.unit === "percent" &&
      !cell.currency
    );
  if (format.kind === "currency") {
    const amount = unitAmount(cell.unit, cell.currency);
    if (amount.perAmount || (amount.minor && cell.unit !== "currency_minor"))
      return false;
  }
  if (format.kind === "currency")
    return (
      format.decimals === undefined &&
      !!cell.currency &&
      (format.currency === undefined || format.currency === cell.currency)
    );
  return false;
}

/** A cell without a format (#619, #835): as its unit or currency implies. */
function unformattedCell(
  cell: FormatCell,
  locale: string,
  options: FormatCellOptions,
  single: boolean,
): CellParts {
  const { type, unit, currency } = cell;
  const value = majorAmount(cell.value, unit, currency);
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
    (type === "decimal" || currency) &&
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
  // Its currency, or its unit's word (#835): "%", "★", "downloads", "°C".
  const suffix = currency ? ` ${currency}` : measureUnitSuffix(unit, locale);
  // Other text keeps them too, as before formats existed; it has no sign.
  if (text === undefined) return { text: String(value), suffix };
  return { number: text, suffix };
}

/**
 * A "currency_minor" amount in its currency's major unit (`displayMeasureAmount`),
 * on the digits: never rounded, trailing zeros dropped ("150" EUR → "1.5").
 * Other values as they are.
 */
function majorAmount(
  value: unknown,
  unit: string | undefined,
  currency: string | undefined,
): unknown {
  if (unit !== "currency_minor" || !currency) return value;
  const text =
    typeof value === "number"
      ? plainDecimalText(value)
      : typeof value === "string" && PLAIN_DECIMAL.test(value)
        ? value
        : null;
  if (text === null) return value;
  return trimDecimalText(shiftDecimalText(text, -currencyExponent(currency)));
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
