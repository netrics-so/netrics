import { describe, expect, it } from "vitest";

import type { Goal, WorkspaceMetric } from "@netrics/contracts";

import {
  formatGoalNumber,
  goalMetrics,
  goalNumbers,
  initialBinding,
  parseTargetInput,
  targetProblemText,
  progressPercent,
  targetFromDisplay,
  targetInputText,
  targetToDisplay,
  targetUnit,
} from "./goals";

function metric(overrides: Partial<WorkspaceMetric>): WorkspaceMetric {
  return {
    connectionId: "00000000-0000-4000-8000-000000000001",
    connectionName: "Demo",
    connectorId: "demo",
    key: "demo.signups",
    name: "Signups",
    description: "",
    kind: "delta",
    unit: "signups",
    granularity: "day",
    dimensions: ["resource"],
    aggregations: ["sum", "avg"],
    better: "higher",
    role: "primary",
    ...overrides,
  } as WorkspaceMetric;
}

const none = { dimensions: {}, displayCurrency: null };

describe("goal metrics (#335)", () => {
  it("offers metrics where higher is better and a sum or last fits", () => {
    const keys = goalMetrics([
      metric({ key: "a" }),
      metric({ key: "b", kind: "gauge", aggregations: ["last", "avg"] }),
      metric({ key: "c", better: "lower", aggregations: ["last"] }),
      metric({ key: "d", aggregations: ["avg"] }),
    ]).map((m) => m.key);
    expect(keys).toEqual(["a", "b"]);
  });
});

describe("targets in display units", () => {
  it("knows the unit from the metric and the currency choice", () => {
    expect(targetUnit("signups", none)).toEqual({ kind: "number" });
    expect(targetUnit("ratio", none)).toEqual({ kind: "percent" });
    expect(targetUnit("EUR_minor", none)).toEqual({
      kind: "currency",
      currency: "EUR",
    });
    expect(targetUnit("currency_minor", none)).toEqual({
      kind: "currency_missing",
    });
    expect(
      targetUnit("currency_minor", {
        dimensions: { currency: "JPY" },
        displayCurrency: null,
      }),
    ).toEqual({ kind: "currency", currency: "JPY" });
    expect(
      targetUnit("currency_minor", { dimensions: {}, displayCurrency: "USD" }),
    ).toEqual({ kind: "currency", currency: "USD" });
  });

  it("enters major units and percent, stores minor units and shares", () => {
    const eur = { kind: "currency", currency: "EUR" } as const;
    expect(targetFromDisplay("1234.5", eur)).toBe(123_450);
    expect(targetFromDisplay("1234,5", eur, "de")).toBe(123_450);
    expect(targetToDisplay(123_450, eur)).toBe(1234.5);
    const jpy = { kind: "currency", currency: "JPY" } as const;
    expect(targetFromDisplay("900", jpy)).toBe(900);
    expect(targetFromDisplay("12.5", { kind: "percent" })).toBe(0.125);
    expect(targetToDisplay(0.125, { kind: "percent" })).toBe(12.5);
    expect(targetFromDisplay("15000", { kind: "number" })).toBe(15_000);
    for (const input of ["", "0", "-3", "abc"]) {
      expect(targetFromDisplay(input, { kind: "number" })).toBeNull();
    }
  });

  it("rounds progress down: never 100 % before the goal is reached", () => {
    expect(progressPercent(0.832)).toBe(83);
    expect(progressPercent(0.999)).toBe(99);
    expect(progressPercent(0.29)).toBe(29);
    expect(progressPercent(1)).toBe(100);
    expect(progressPercent(1.224)).toBe(122);
  });

  it("formats numbers in full, in the reader's language", () => {
    expect(formatGoalNumber(15_000, { kind: "number" }, "en")).toBe("15,000");
    expect(formatGoalNumber(15_000, { kind: "number" }, "de")).toBe("15.000");
    expect(
      formatGoalNumber(123_450, { kind: "currency", currency: "EUR" }, "en"),
    ).toBe("€1,234.50");
    expect(formatGoalNumber(0.125, { kind: "percent" }, "en")).toBe("12.5%");
    expect(formatGoalNumber(null, { kind: "number" }, "en")).toBe("—");
    expect(
      goalNumbers(
        {
          target: 1_000_000,
          dimensions: {},
          displayCurrency: null,
          current: {
            value: 12_345,
            target: 1_000_000,
            progress: 0.012345,
            reachedAt: null,
            periodEnd: "2027-01-01T00:00:00+01:00",
            currency: "USD",
            approximate: false,
          },
        },
        "currency_minor",
        "en",
      ),
    ).toEqual({ value: "$123.45", target: "$10,000" });
  });
});

describe("a goal's binding (moved from the goal form)", () => {
  it("is the goal's own, or a first one for a new goal", () => {
    const goal: Goal = {
      id: "00000000-0000-4000-8000-000000000010",
      name: "Signups DE",
      connectionId: "00000000-0000-4000-8000-000000000001",
      metricKey: "demo.signups",
      aggregation: "sum",
      period: "this_week",
      dimensions: { country: "DE" },
      displayCurrency: null,
      target: 10,
      version: 1,
      resourceName: null,
      allResourcesName: "All sites",
      current: null,
      dashboards: [],
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
    };
    expect(initialBinding(goal, [])).toMatchObject({
      type: "metric",
      metricKey: "demo.signups",
      period: "this_week",
      dimensions: { country: "DE" },
      allResourcesName: "All sites",
    });
    expect(
      initialBinding(null, [
        metric({ key: "low", better: "lower" }),
        metric({ key: "b", kind: "gauge", aggregations: ["avg", "last"] }),
      ]),
    ).toMatchObject({
      metricKey: "b",
      aggregation: "last",
      period: "this_month",
      dimensions: {},
    });
    expect(initialBinding(null, [metric({ better: "lower" })])).toBeNull();
  });
});

describe("a target as typed, in the reader's language (#1257 review, I1)", () => {
  const eur = { kind: "currency", currency: "EUR" } as const;
  const jpy = { kind: "currency", currency: "JPY" } as const;
  const number = { kind: "number" } as const;
  const percent = { kind: "percent" } as const;
  type Expected =
    | number
    | "required"
    | "ambiguous"
    | "format"
    | "precision"
    | "range"
    | "tooLarge";
  const read = (
    input: string,
    unit: Parameters<typeof parseTargetInput>[1],
    locale: "en" | "de",
  ) => {
    const parsed = parseTargetInput(input, unit, locale);
    return parsed.ok ? parsed.value : parsed.problem;
  };
  // [input, English, German], a number target (display units = payload).
  const NUMBERS: [string, Expected, Expected][] = [
    ["1,000", 1000, "ambiguous"],
    ["1.000", "ambiguous", 1000],
    ["1,5", "format", 1.5],
    ["1.5", 1.5, "format"],
    ["1 000", 1000, 1000],
    ["1\u00a0000", 1000, 1000],
    ["1\u202f000", 1000, 1000],
    ["1.000,50", "format", 1000.5],
    ["1,000.50", 1000.5, "format"],
    ["12,345,678", 12_345_678, "format"],
    ["12.345.678", "format", 12_345_678],
    ["1,00", "format", 1],
    ["10,00", "format", 10],
    ["1,0000", "format", 1],
    ["0.125", 0.125, "format"],
    ["0,125", "format", 0.125],
    ["1000", 1000, 1000],
    ["  42 ", 42, 42],
    ["", "required", "required"],
    ["   ", "required", "required"],
    ["abc", "format", "format"],
    ["1e3", "format", "format"],
    ["12a", "format", "format"],
    ["-5", "range", "range"],
    ["\u22125", "range", "range"],
    ["0", "range", "range"],
    ["0.00001", "precision", "format"],
    ["99999999999999999", "tooLarge", "tooLarge"],
  ];
  it.each(NUMBERS)(
    "a number: %j reads %j in English and %j in German",
    (input, en, de) => {
      expect(read(input, number, "en")).toBe(en);
      expect(read(input, number, "de")).toBe(de);
    },
  );

  it("an amount: minor units, never below the currency's precision", () => {
    expect(read("1,000", eur, "en")).toBe(100_000);
    expect(read("1.000", eur, "de")).toBe(100_000);
    expect(read("1.000,50", eur, "de")).toBe(100_050);
    expect(read("1,000.50", eur, "en")).toBe(100_050);
    expect(read("0,001", eur, "de")).toBe("precision");
    expect(read("0.001", eur, "en")).toBe("precision");
    expect(read("0,00", eur, "de")).toBe("range");
    expect(read("0.01", eur, "en")).toBe(1);
    expect(read("1.5", jpy, "en")).toBe("precision");
    expect(read("1,500", jpy, "en")).toBe(1500);
    expect(read("100000000000000", eur, "en")).toBe("tooLarge");
  });

  it("a percent: a share of at most the whole", () => {
    expect(read("12.5", percent, "en")).toBe(0.125);
    expect(read("12,5", percent, "de")).toBe(0.125);
    expect(read("100", percent, "en")).toBe(1);
    expect(read("250", percent, "en")).toBe("tooLarge");
    expect(read("0.00001", percent, "en")).toBe("precision");
    expect(read("0,0001", percent, "de")).toBe(0.000001);
  });

  it("reads back what the field shows, in each unit and language", () => {
    const cases: [number, Parameters<typeof parseTargetInput>[1]][] = [
      [100_000, eur],
      [100_050, eur],
      [123_456_789, eur],
      [1, eur],
      [1500, jpy],
      [0.125, percent],
      [1, percent],
      [0.000001, percent],
      [15_000, number],
      [1.125, number],
      [999.5, number],
      [0.125, number],
      [1e15, number],
    ];
    for (const locale of ["en", "de"] as const)
      for (const [target, unit] of cases) {
        const text = targetInputText(target, unit, locale);
        expect(read(text, unit, locale), `${text} (${locale})`).toBe(target);
      }
    expect(targetInputText(100_050, eur, "de")).toBe("1000,5");
    expect(targetInputText(1.125, number, "en")).toBe("1.1250");
    expect(targetInputText(1e15, number, "en")).toBe("1000000000000000");
  });
});

describe("why a typed target is refused", () => {
  const percent = { kind: "percent" } as const;
  const number = { kind: "number" } as const;
  const eur = { kind: "currency", currency: "EUR" } as const;
  const why = (
    input: string,
    unit: Parameters<typeof parseTargetInput>[1],
    locale: "en" | "de",
  ) => {
    const parsed = parseTargetInput(input, unit, locale);
    if (parsed.ok) throw new Error(`${input} was read`);
    return targetProblemText(parsed, unit, locale);
  };
  it("names the two readings of another language's thousand", () => {
    expect(why("1.000", number, "en")).toBe(
      "“1.000” could be 1 or 1,000: write 1 or 1,000.",
    );
    expect(why("1,000", number, "de")).toBe(
      "„1,000“ kann 1 oder 1.000 heißen: Schreib 1 oder 1.000.",
    );
    expect(why("1.125", number, "en")).toBe(
      "“1.125” could be 1.125 or 1,125: write 1.1250 or 1,125.",
    );
    expect(why("1.125", eur, "en")).toBe(
      "“1.125” could be 1.125 or 1,125, and 1.125 has too many decimals here: write 1,125.",
    );
  });
  it("gives an example that fits the unit", () => {
    expect(why("50 %", percent, "en")).toBe(
      "Enter the target as a number, such as 12.5.",
    );
    expect(why("abc", percent, "de")).toBe(
      "Gib den Zielwert als Zahl ein, etwa 12,5.",
    );
    expect(why("abc", eur, "en")).toBe(
      "Enter the target as a number, such as 1,234.50.",
    );
    expect(why("abc", number, "de")).toBe(
      "Gib den Zielwert als Zahl ein, etwa 1.234,5.",
    );
  });
});
