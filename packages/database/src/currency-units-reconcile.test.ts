import { describe, expect, it } from "vitest";

import type { DataField } from "@netrics/domain";

import {
  reconcilePinnedFields,
  unitWithoutCurrency,
} from "./currency-units-reconcile.js";

// #1024, round 2 of #1033: a pinned field changes only where the upgrade
// demonstrably caused the change. One case per row: the field as pinned,
// as engine 7 computes it, whether it depends on an input whose unit is
// filled in, and the result.

const f = (
  id: string,
  extra: Partial<DataField> = {},
  type: DataField["type"] = "decimal",
): DataField => ({ id, name: id, type, nullable: true, ...extra });
const companion = (id: string) => f(`${id}.currency`, {}, "string");

interface Case {
  name: string;
  pinned: DataField[];
  computed: DataField[] | undefined;
  upgraded: string[];
  result: DataField[] | null;
}

const cases: Case[] = [
  {
    name: "an input amount whose unit is filled in",
    pinned: [f("cost", { currencyField: "currency" }), companion("x")],
    computed: [f("cost", { unit: "currency", currencyField: "currency" })],
    upgraded: [],
    result: [
      f("cost", { unit: "currency", currencyField: "currency" }),
      companion("x"),
    ],
  },
  {
    name: "a calculation that gains a currency, with its companion",
    pinned: [f("scaled")],
    computed: [
      f("scaled", { unit: "currency", currencyField: "scaled.currency" }),
      companion("scaled"),
    ],
    upgraded: ["scaled"],
    result: [
      f("scaled", { unit: "currency", currencyField: "scaled.currency" }),
      companion("scaled"),
    ],
  },
  {
    name: "a compound unit: hour → currency*hour",
    pinned: [
      f("hourly", { unit: "hour", currencyField: "hourly.currency" }),
      companion("hourly"),
    ],
    computed: [
      f("hourly", {
        unit: "currency*hour",
        currencyField: "hourly.currency",
      }),
      companion("hourly"),
    ],
    upgraded: ["hourly"],
    result: [
      f("hourly", {
        unit: "currency*hour",
        currencyField: "hourly.currency",
      }),
      companion("hourly"),
    ],
  },
  {
    name: "units that cancel: none → currency*hour/hour",
    pinned: [f("perHour")],
    computed: [
      f("perHour", {
        unit: "currency*hour/hour",
        currencyField: "perHour.currency",
      }),
      companion("perHour"),
    ],
    upgraded: ["perHour"],
    result: [
      f("perHour", {
        unit: "currency*hour/hour",
        currencyField: "perHour.currency",
      }),
      companion("perHour"),
    ],
  },
  {
    name: "downstream of a quotient: hour with currency → hour without",
    pinned: [
      f("weighted", { unit: "hour", currencyField: "weighted.currency" }),
      companion("weighted"),
    ],
    computed: [f("weighted", { unit: "hour" })],
    upgraded: ["weighted"],
    result: [f("weighted", { unit: "hour" })],
  },
  {
    name: "a quotient that loses its currency and companion",
    pinned: [f("q", { currencyField: "q.currency" }), companion("q")],
    computed: [f("q")],
    upgraded: [],
    result: [f("q")],
  },
  {
    name: "a field the upgrade does not reach stays as published",
    pinned: [f("scaled")],
    computed: [
      f("scaled", { unit: "currency", currencyField: "scaled.currency" }),
      companion("scaled"),
    ],
    upgraded: [],
    result: null,
  },
  {
    name: "an unrelated unit change is never taken (currency → currency_minor)",
    pinned: [f("price", { unit: "currency", currencyField: "currency" })],
    computed: [
      f(
        "price",
        { unit: "currency_minor", currencyField: "currency" },
        "integer",
      ),
    ],
    upgraded: ["price"],
    result: null,
  },
  {
    name: "a reached field whose other unit changed stays",
    pinned: [f("rate", { unit: "hour" })],
    computed: [
      f("rate", { unit: "currency*day", currencyField: "rate.currency" }),
    ],
    upgraded: ["rate"],
    result: null,
  },
  {
    name: "a reached field whose type changed stays",
    pinned: [f("scaled")],
    computed: [
      f(
        "scaled",
        { unit: "currency", currencyField: "scaled.currency" },
        "integer",
      ),
    ],
    upgraded: ["scaled"],
    result: null,
  },
  {
    name: "a reached field with another currency column stays",
    pinned: [f("cost", { unit: "currency", currencyField: "a" })],
    computed: [f("cost", { unit: "currency", currencyField: "b" })],
    upgraded: ["cost"],
    result: null,
  },
  {
    name: "a stored amount without a unit that is not computable",
    pinned: [f("cost", { currencyField: "currency" })],
    computed: undefined,
    upgraded: [],
    result: [f("cost", { unit: "currency", currencyField: "currency" })],
  },
];

describe("reconcilePinnedFields", () => {
  it.each(cases)("$name", ({ pinned, computed, upgraded, result }) => {
    expect(
      reconcilePinnedFields(pinned, computed, (id) => upgraded.includes(id)),
    ).toEqual(result);
  });
});

describe("unitWithoutCurrency", () => {
  it.each<[string | undefined, string | undefined]>([
    ["currency", undefined],
    [undefined, undefined],
    ["currency*hour", "hour"],
    ["hour*currency", "hour"],
    ["currency/hour", "1/hour"],
    ["1/hour", "1/hour"],
    ["hour/currency", "hour"],
    ["currency*hour/kg", "hour/kg"],
    ["currency_minor", "currency_minor"],
    ["currency*hour/hour", undefined],
    ["hour/hour", undefined],
    ["hour*kg", "hour*kg"],
    ["kg*hour", "hour*kg"],
    ["currency/currency", undefined],
  ])("%s → %s", (unit, expected) => {
    expect(unitWithoutCurrency(unit)).toBe(expected);
  });
});
