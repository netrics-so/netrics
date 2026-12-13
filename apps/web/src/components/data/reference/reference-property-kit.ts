/**
 * For the reference editor's property tests: a seeded generator of
 * numbers as people write them, and the tests' own reading of a text (the
 * oracle), which shares no code with the editor's reader.
 */
export type Notation = "de" | "en";
export type Want = { negative: boolean; whole: string; fraction: string };
/** How a value is written. */
export type Shape =
  | "plain"
  /** 1.234,5: thousands separators. */
  | "grouped"
  /** 1,2345E+03: scientific notation, as a spreadsheet writes it. */
  | "exponent"
  /** 007,5 */
  | "zeros"
  /** 1 234,5 or 1'234,5: separators no reading takes. */
  | "spaced";

/** A small seeded generator (mulberry32): the same values on every run. */
export function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const want = (text: string): Want => {
  const [whole, fraction = ""] = text.replace("-", "").split(".");
  return { negative: text.startsWith("-"), whole: whole!, fraction };
};

/** The values of the reviews: each reads in two ways when written alone. */
export const NAMED: Want[] = [
  "1.234",
  "1.000",
  "1.085",
  "-2.250",
  "0.5",
  "1234.5",
].map(want);

/**
 * Numbers of 1 to 7 digits with 0 to 4 decimals, a quarter negative; one
 * in eight has 16 to 20 digits (past what a float or a safe integer holds).
 */
export function generated(next: () => number, count: number): Want[] {
  return Array.from({ length: count }, () => {
    const digits =
      next() < 0.125 ? 16 + Math.floor(next() * 5) : 1 + Math.floor(next() * 7);
    const whole =
      String(1 + Math.floor(next() * 9)) +
      Array.from({ length: digits - 1 }, () => Math.floor(next() * 10)).join(
        "",
      );
    const fraction = Array.from({ length: Math.floor(next() * 5) }, () =>
      Math.floor(next() * 10),
    ).join("");
    return {
      negative: next() < 0.25,
      whole: next() < 0.1 ? "0" : whole,
      fraction,
    };
  });
}

export function shape(next: () => number): Shape {
  const at = next();
  return at < 0.45
    ? "plain"
    : at < 0.7
      ? "grouped"
      : at < 0.88
        ? "exponent"
        : at < 0.94
          ? "zeros"
          : "spaced";
}

/** The value in stored notation: -1234.50. */
export const stored = (value: Want) =>
  (value.negative ? "-" : "") +
  value.whole +
  (value.fraction ? "." + value.fraction : "");

/** As a person or a spreadsheet writes it in a notation. */
export function written(value: Want, notation: Notation, how: Shape): string {
  const [decimal, group] = notation === "de" ? [",", "."] : [".", ","];
  const sign = value.negative ? "-" : "";
  const fraction = value.fraction ? decimal + value.fraction : "";
  if (how === "exponent" && value.whole !== "0") {
    const rest = value.whole.slice(1) + value.fraction;
    const power = value.whole.length - 1;
    return (
      sign +
      value.whole[0] +
      (rest ? decimal + rest : "") +
      (power % 2 ? `E+${String(power).padStart(2, "0")}` : `e${power}`)
    );
  }
  const separated = (by: string) => value.whole.replace(/\B(?=(\d{3})+$)/g, by);
  const whole =
    how === "grouped"
      ? separated(group)
      : how === "spaced"
        ? separated(value.whole.length % 2 ? " " : "'")
        : how === "zeros"
          ? "00" + value.whole
          : value.whole;
  return sign + whole + fraction;
}

/** A plain decimal without leading and trailing zeros: 1.50 is 1.5. */
export function canonical(text: string): string | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return null;
  const whole = match[2]!.replace(/^0+(?=\d)/, "");
  const fraction = (match[3] ?? "").replace(/0+$/, "");
  const zero = /^0*$/.test(whole + fraction);
  return (
    (match[1] && !zero ? "-" : "") + whole + (fraction ? "." + fraction : "")
  );
}

/**
 * The oracle: the number a text is in a notation, as a canonical decimal,
 * or null when it is none there. Written from the rule, by hand: a whole
 * part, plain or in groups of three (the first of one to three digits, no
 * leading zero), an optional decimal part, an optional exponent of up to
 * three digits, and never groups together with an exponent.
 */
export function meant(text: string, notation: Notation): string | null {
  const [decimal, group] = notation === "de" ? [",", "."] : [".", ","];
  let rest = text.trim();
  const negative = rest.startsWith("-");
  if (negative) rest = rest.slice(1);
  let power = 0;
  const at = rest.search(/e/i);
  if (at >= 0) {
    const exponent = rest.slice(at + 1);
    if (!/^[+-]?\d{1,3}$/.test(exponent)) return null;
    power = Number(exponent);
    rest = rest.slice(0, at);
  }
  const parts = rest.split(decimal);
  if (parts.length > 2) return null;
  let whole = parts[0]!;
  const fraction = parts[1] ?? "";
  if (parts.length === 2 && !/^\d+$/.test(fraction)) return null;
  if (whole.includes(group)) {
    if (at >= 0) return null;
    const groups = whole.split(group);
    if (!/^[1-9]\d{0,2}$/.test(groups[0]!)) return null;
    if (groups.slice(1).some((digits) => !/^\d{3}$/.test(digits))) return null;
    whole = groups.join("");
  } else if (!/^(0|[1-9]\d*)$/.test(whole)) return null;
  // The exponent moves the point through the digits.
  const digits = whole + fraction;
  const point = whole.length + power;
  const shifted =
    point <= 0
      ? "0." + "0".repeat(-point) + digits
      : point >= digits.length
        ? digits + "0".repeat(point - digits.length)
        : digits.slice(0, point) + "." + digits.slice(point);
  return canonical((negative ? "-" : "") + shifted);
}

/** What a saved value is, whatever its type holds it as (1e+21, "1.50"). */
export const savedNumber = (value: unknown) =>
  typeof value === "number" || typeof value === "string"
    ? meant(String(value), "en")
    : null;

/**
 * The oracle for dates: the day a text is with day or month first, as
 * 2026-02-01, or null. ISO and dotted dates read one way.
 */
export function meantDate(text: string, order: "dmy" | "mdy"): string | null {
  const day = (y: number, m: number, d: number) => {
    const at = new Date(Date.UTC(y, m - 1, d));
    return m >= 1 &&
      m <= 12 &&
      at.getUTCMonth() === m - 1 &&
      at.getUTCDate() === d
      ? at.toISOString().slice(0, 10)
      : null;
  };
  const iso = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text);
  if (iso) return day(+iso[1]!, +iso[2]!, +iso[3]!);
  const local = /^(\d{1,2})([./])(\d{1,2})[./](\d{4})$/.exec(text);
  if (!local) return null;
  return local[2] === "." || order === "dmy"
    ? day(+local[4]!, +local[3]!, +local[1]!)
    : day(+local[4]!, +local[1]!, +local[3]!);
}
