import {
  metricWidgetOptionsSchema,
  type Goal,
  type WorkspaceMetric,
} from "@netrics/contracts";
import {
  CURRENCY_DIMENSION,
  GOAL_LIMITS,
  amountCurrency,
  currencyExponent,
  isGoalAggregation,
  type Locale,
} from "@netrics/domain";

import { webTranslator } from "./i18n/catalogs";
import type { DataWidget } from "./studio-widgets";

// The Goals page (ADR 0019 section 4, #335): which metrics can be a goal,
// and the target in display units (major units, percent) as the form shows
// it, against the payload units the API stores.

/** Metrics a goal can follow: higher is better, with a sum or last. */
export function goalMetrics(
  metrics: readonly WorkspaceMetric[],
): WorkspaceMetric[] {
  return metrics.filter(
    (metric) =>
      metric.better !== "lower" && metric.aggregations.some(isGoalAggregation),
  );
}

/** How a target is entered: an amount, a percentage or a plain number. */
export type TargetUnit =
  | { kind: "currency"; currency: string }
  | { kind: "currency_missing" }
  | { kind: "percent" }
  | { kind: "number" };

/** The unit a goal's target is entered in, from its metric and binding. */
export function targetUnit(
  unit: string,
  binding: {
    dimensions: Readonly<Record<string, string>>;
    displayCurrency: string | null;
  },
): TargetUnit {
  const currency = amountCurrency(
    unit,
    binding.dimensions[CURRENCY_DIMENSION] ?? binding.displayCurrency,
  );
  if (currency) return { kind: "currency", currency };
  if (unit === "currency_minor") return { kind: "currency_missing" };
  if (unit === "ratio") return { kind: "percent" };
  return { kind: "number" };
}

/** Payload units (minor units, 0–1) to what the form shows. */
export function targetToDisplay(target: number, unit: TargetUnit): number {
  switch (unit.kind) {
    case "currency":
      return target / 10 ** currencyExponent(unit.currency);
    case "percent":
      return Math.round(target * 100 * 1e6) / 1e6;
    default:
      return target;
  }
}

/**
 * A target as typed, read in the reader's language (#1257 review, I1):
 * the locale's grouping mark (and a space) between groups of three digits
 * is accepted and ignored, its decimal mark is the decimal, and anything
 * else is refused, never reinterpreted:
 *
 * - `format`: not a number in this language ("1,5" in English, "1.5" in
 *   German: a grouping mark before other than three digits), or ambiguous
 *   (one to three digits, the decimal mark and exactly three digits, such
 *   as "1.000" in English or "1,000" in German: another language's
 *   thousand);
 * - `precision`: more decimals than the unit has (EUR 2, JPY 0, a percent
 *   or a number 4);
 * - `range`: zero or less, also after rounding to the unit;
 * - `tooLarge`: above GOAL_LIMITS.maxTarget, or a share above 100 %.
 */
export type TargetInput =
  | { ok: true; value: number }
  | {
      ok: false;
      problem: "required" | "format" | "precision" | "range" | "tooLarge";
    }
  | {
      ok: false;
      /** "1.000" in English: one, or another language's thousand. */
      problem: "ambiguous";
      whole: string;
      fraction: string;
    };

/** Why a typed target is refused (TargetInput's problem). */
export type TargetProblem = Extract<TargetInput, { ok: false }>;

/** Decimals a target can have in its unit as typed. */
export function targetDecimals(unit: TargetUnit): number {
  return unit.kind === "currency" ? currencyExponent(unit.currency) : 4;
}

function marks(locale: Locale): { group: string; decimal: string } {
  const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
  return {
    group: parts.find((part) => part.type === "group")?.value ?? ",",
    decimal: parts.find((part) => part.type === "decimal")?.value ?? ".",
  };
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function parseTargetInput(
  input: string,
  unit: TargetUnit,
  locale: Locale,
): TargetInput {
  // Every kind of space alike (a no-break space pasted from a formatted
  // number is a grouping mark in German and French).
  let text = input.replace(/[\s\u00a0\u202f]+/g, " ").trim();
  if (text === "") return { ok: false, problem: "required" };
  const negative = /^[-\u2212]/.test(text);
  if (negative) text = text.slice(1).trim();
  const { group, decimal } = marks(locale);
  const grouped = (mark: string) => `[1-9]\\d{0,2}(?:${escape(mark)}\\d{3})+`;
  const match = new RegExp(
    `^(\\d+|${grouped(group)}|${grouped(" ")})(?:${escape(decimal)}(\\d+))?$`,
  ).exec(text);
  if (!match) return { ok: false, problem: "format" };
  const whole = match[1]!.replace(/\D/g, "");
  const fraction = match[2] ?? "";
  // "1.000" in English, "1,000" in German: another language's thousand.
  if (
    fraction.length === 3 &&
    match[1] === whole &&
    /^[1-9]\d{0,2}$/.test(whole)
  )
    return { ok: false, problem: "ambiguous", whole, fraction };
  if (fraction.length > targetDecimals(unit))
    return { ok: false, problem: "precision" };
  if (negative) return { ok: false, problem: "range" };
  const value = Number(fraction ? `${whole}.${fraction}` : whole);
  const target =
    unit.kind === "currency"
      ? Math.round(value * 10 ** currencyExponent(unit.currency))
      : unit.kind === "percent"
        ? Math.round(value * 1e4) / 1e6
        : value;
  if (!(target > 0)) return { ok: false, problem: "range" };
  if (target > GOAL_LIMITS.maxTarget || (unit.kind === "percent" && target > 1))
    return { ok: false, problem: "tooLarge" };
  return { ok: true, value: target };
}

/** What the form shows to payload units; null when it is not a target. */
export function targetFromDisplay(
  input: string,
  unit: TargetUnit,
  locale: Locale = "en",
): number | null {
  const parsed = parseTargetInput(input, unit, locale);
  return parsed.ok ? parsed.value : null;
}

/**
 * A stored target as its field shows it: display units, the reader's
 * decimal mark, no grouping, so parseTargetInput reads it back. Three
 * decimals after one to three digits get a fourth (a zero): "1.125" would
 * read as another language's thousand.
 */
export function targetInputText(
  target: number,
  unit: TargetUnit,
  locale: Locale,
): string {
  const shown = targetToDisplay(target, unit);
  // Digits and a point first (toFixed: no grouping, no exponent below
  // 1e21), then the reader's decimal mark.
  let text = String(Number(shown.toFixed(targetDecimals(unit))));
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(text)) text += "0";
  return text.replace(".", marks(locale).decimal);
}

/**
 * Percent of the target, rounded down: never "100 %" before the goal is
 * reached (ADR 0019 §5).
 */
export function progressPercent(progress: number): number {
  // Guard against 0.29 * 100 = 28.999…
  return Math.floor(progress * 100 + 1e-9);
}

/** A goal's number in full ("15,000", "€1,234.50", "12.5%"), never compacted. */
export function formatGoalNumber(
  value: number | null,
  unit: TargetUnit,
  locale: Locale,
): string {
  if (value === null) return "—";
  const shown = targetToDisplay(value, unit);
  switch (unit.kind) {
    case "currency": {
      const digits = currencyExponent(unit.currency);
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency: unit.currency,
        minimumFractionDigits: Number.isInteger(shown) ? 0 : digits,
        maximumFractionDigits: digits,
      }).format(shown);
    }
    case "percent":
      return new Intl.NumberFormat(locale, {
        style: "percent",
        maximumFractionDigits: 1,
      }).format(value);
    default:
      return new Intl.NumberFormat(locale, {
        maximumFractionDigits: Math.abs(shown) >= 100 ? 0 : 2,
      }).format(shown);
  }
}

/** Value and target of a goal as text, in the unit it was read in. */
export function goalNumbers(
  goal: Pick<Goal, "current" | "target" | "dimensions" | "displayCurrency">,
  metricUnit: string,
  locale: Locale,
): { value: string; target: string } {
  const unit = targetUnit(
    metricUnit,
    goal.current?.currency
      ? {
          dimensions: { [CURRENCY_DIMENSION]: goal.current.currency },
          displayCurrency: null,
        }
      : goal,
  );
  return {
    value: formatGoalNumber(goal.current?.value ?? null, unit, locale),
    target: formatGoalNumber(goal.target, unit, locale),
  };
}

/**
 * A goal's metric binding as the Studio inspector's pure patches
 * (lib/studio-inspector) edit it: a metric widget.
 */
export type GoalBinding = Extract<DataWidget, { type: "metric" }>;

const BINDING_BASE = {
  id: "00000000-0000-4000-8000-000000000000",
  type: "metric",
  x: 0,
  y: 0,
  w: 3,
  h: 2,
  title: null,
  options: metricWidgetOptionsSchema.parse({}),
} as const;

/** A goal's binding, or a first one for a new goal; null without metrics. */
export function initialBinding(
  goal: Goal | null,
  metrics: readonly WorkspaceMetric[],
): GoalBinding | null {
  if (goal) {
    return {
      ...BINDING_BASE,
      connectionId: goal.connectionId,
      metricKey: goal.metricKey,
      aggregation: goal.aggregation,
      period: goal.period,
      dimensions: goal.dimensions,
      displayCurrency: goal.displayCurrency,
      resourceName: goal.resourceName,
      allResourcesName: goal.allResourcesName,
    };
  }
  const first = goalMetrics(metrics)[0];
  const aggregation = first?.aggregations.find(isGoalAggregation);
  if (!first || !aggregation) return null;
  return {
    ...BINDING_BASE,
    connectionId: first.connectionId,
    metricKey: first.key,
    aggregation,
    period: "this_month",
    dimensions: {},
    displayCurrency: null,
    resourceName: null,
    allResourcesName: null,
  };
}

/**
 * Why a typed target is refused, in the reader's language, with an
 * example that fits the unit ("12.5" for a percent, "1,234.50" for EUR):
 * the Goals page's flyout and the Studio's goal form say it alike.
 */
export function targetProblemText(
  problem: TargetProblem,
  unit: TargetUnit,
  locale: Locale,
): string {
  const t = webTranslator(locale, "goals.flyout.errors");
  const decimals = targetDecimals(unit);
  const format = (value: number, digits: number) =>
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value);
  switch (problem.problem) {
    case "required":
      return t("targetRequired");
    case "format": {
      const example =
        unit.kind === "percent"
          ? format(12.5, 1)
          : unit.kind === "currency"
            ? format(decimals > 0 ? 1234.5 : 1234, decimals)
            : format(1234.5, 1);
      return t("targetFormat", { example });
    }
    case "ambiguous": {
      const small = Number(`${problem.whole}.${problem.fraction}`);
      const large = Number(problem.whole + problem.fraction);
      const values = {
        text: `${problem.whole}${marks(locale).decimal}${problem.fraction}`,
        small: format(small, /^0+$/.test(problem.fraction) ? 0 : 3),
        large: format(large, 0),
      };
      // The smaller value written so it cannot be read as a thousand:
      // without its zeros, or with a fourth decimal where the unit has one.
      if (/^0+$/.test(problem.fraction))
        return t("targetAmbiguous", { ...values, smallText: problem.whole });
      if (decimals >= 4)
        return t("targetAmbiguous", {
          ...values,
          smallText: `${problem.whole}${marks(locale).decimal}${problem.fraction}0`,
        });
      return t("targetAmbiguousLarge", values);
    }
    case "precision":
      return t("targetPrecision", { count: decimals });
    case "tooLarge":
      return unit.kind === "percent"
        ? t("targetRangePercent")
        : t("targetTooLarge");
    case "range":
      return unit.kind === "percent"
        ? t("targetRangePercent")
        : t("targetRange");
  }
}
