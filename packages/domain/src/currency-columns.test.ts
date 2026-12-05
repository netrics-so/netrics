import { describe, expect, it } from "vitest";
import {
  compileRowExpression,
  DATA_EXECUTION_VERSION,
  type DataExpression,
  type DataField,
  type DataFunction,
  type DataRow,
} from "./data-expression.js";
import { querySemanticModel } from "./data-model.js";
import {
  assertDataFields,
  executePreparation,
  type DataTable,
} from "./data-preparation.js";
import { preparationFieldReferences } from "./data-field-references.js";
import { tableModelDefinition } from "./table-binding.js";

// Amounts from two currency columns (#1011): arithmetic, comparisons, IF
// and COALESCE are decided per row. The same currency in a row works and
// keeps that currency; two currencies fail that row with
// expression_units_incompatible. Minor units are another unit.

const SALES = "00000000-0000-4000-8000-0000000000e5";
const ref = (fieldId: string): DataExpression => ({ kind: "field", fieldId });
const call = (fn: DataFunction, ...args: DataExpression[]): DataExpression => ({
  kind: "call",
  fn,
  args,
});
const decimal = (value: string): DataExpression => ({
  kind: "literal",
  type: "decimal",
  value,
});
const eur = (value: string): DataExpression => ({
  kind: "literal",
  type: "decimal",
  value,
  unit: "currency",
  currency: "EUR",
});
const TRUE: DataExpression = { kind: "literal", type: "boolean", value: true };
const FALSE: DataExpression = {
  kind: "literal",
  type: "boolean",
  value: false,
};

const fields: DataField[] = [
  {
    id: "price",
    name: "Price",
    type: "decimal",
    nullable: true,
    unit: "currency",
    currencyField: "price_currency",
    scale: 2,
  },
  {
    id: "fee",
    name: "Fee",
    type: "decimal",
    nullable: true,
    unit: "currency",
    currencyField: "fee_currency",
    scale: 2,
  },
  {
    id: "fee_minor",
    name: "Fee (minor)",
    type: "integer",
    nullable: true,
    unit: "currency_minor",
    currencyField: "fee_currency",
  },
  {
    id: "price_currency",
    name: "Price currency",
    type: "string",
    nullable: false,
  },
  { id: "fee_currency", name: "Fee currency", type: "string", nullable: false },
];
const row = (
  price: string | null,
  priceCurrency: string,
  fee: string | null,
  feeCurrency: string,
): DataRow => ({
  price,
  fee,
  fee_minor: fee === null ? null : Number(fee) * 100,
  price_currency: priceCurrency,
  fee_currency: feeCurrency,
});
const EUR_EUR = row("10.00", "EUR", "2.50", "EUR");
const EUR_USD = row("10.00", "EUR", "2.50", "USD");

describe("amounts of two currency columns, decided per row (#1011)", () => {
  const cases: Array<{
    name: string;
    expression: DataExpression;
    row: DataRow;
    value?: unknown;
    currency?: string;
    error?: string;
    compileError?: string;
  }> = [
    // Arithmetic and comparisons.
    ...(
      [
        ["add", "12.5", "EUR"],
        ["subtract", "7.5", "EUR"],
      ] as const
    ).flatMap(([fn, value, currency]) => [
      {
        name: `${fn}, one currency`,
        expression: call(fn, ref("price"), ref("fee")),
        row: EUR_EUR,
        value,
        currency,
      },
      {
        name: `${fn}, two currencies`,
        expression: call(fn, ref("price"), ref("fee")),
        row: EUR_USD,
        error: "expression_units_incompatible",
      },
      {
        name: `${fn}, a null amount`,
        expression: call(fn, ref("price"), ref("fee")),
        row: row(null, "EUR", "2.50", "USD"),
        value: null,
      },
    ]),
    ...(
      [
        ["eq", false],
        ["ne", true],
        ["lt", false],
        ["lte", false],
        ["gt", true],
        ["gte", true],
      ] as const
    ).flatMap(([fn, value]) => [
      {
        name: `${fn}, one currency`,
        expression: call(fn, ref("price"), ref("fee")),
        row: EUR_EUR,
        value,
      },
      {
        name: `${fn}, two currencies`,
        expression: call(fn, ref("price"), ref("fee")),
        row: EUR_USD,
        error: "expression_units_incompatible",
      },
      {
        name: `${fn}, a null amount`,
        expression: call(fn, ref("price"), ref("fee")),
        row: row("10.00", "EUR", null, "USD"),
        value: null,
      },
    ]),
    {
      name: "a sum compared with an amount of a third column's currency",
      expression: call(
        "gt",
        call("add", ref("price"), ref("fee")),
        eur("12.00"),
      ),
      row: EUR_EUR,
      value: true,
    },
    // Minor units are another unit, whatever the currency.
    {
      name: "major plus minor units",
      expression: call("add", ref("price"), ref("fee_minor")),
      row: EUR_EUR,
      compileError: "expression_units_incompatible",
    },
    {
      name: "major compared with minor units",
      expression: call("lt", ref("price"), ref("fee_minor")),
      row: EUR_EUR,
      compileError: "expression_units_incompatible",
    },
    // IF and COALESCE take one operand's value with its own currency.
    {
      name: "IF between two currency columns, one currency",
      expression: call(
        "if",
        call("gt", ref("price"), ref("fee")),
        ref("price"),
        ref("fee"),
      ),
      row: EUR_EUR,
      value: "10.00",
      currency: "EUR",
    },
    {
      name: "IF takes the other column with its currency",
      expression: call("if", FALSE, ref("price"), ref("fee")),
      row: EUR_USD,
      value: "2.50",
      currency: "USD",
    },
    {
      name: "COALESCE falls back to the other column and its currency",
      expression: call("coalesce", ref("price"), ref("fee")),
      row: row(null, "EUR", "2.50", "USD"),
      value: "2.50",
      currency: "USD",
    },
    {
      name: "COALESCE of two nulls",
      expression: call("coalesce", ref("price"), ref("fee")),
      row: row(null, "EUR", null, "USD"),
      value: null,
    },
    {
      name: "IF between a column and a currency literal",
      expression: call("if", TRUE, eur("1.00"), ref("fee")),
      row: EUR_USD,
      value: "1.00",
      currency: "EUR",
    },
    {
      name: "a sum over a COALESCE checks the row's currencies",
      expression: call(
        "add",
        call("coalesce", ref("price"), ref("fee")),
        ref("fee"),
      ),
      row: EUR_USD,
      error: "expression_units_incompatible",
    },
    {
      name: "a sum over a COALESCE, one currency",
      expression: call(
        "add",
        call("coalesce", ref("price"), ref("fee")),
        ref("fee"),
      ),
      row: EUR_EUR,
      value: "12.5",
      currency: "EUR",
    },
    {
      name: "IF between major and minor units",
      expression: call("if", TRUE, ref("price"), ref("fee_minor")),
      row: EUR_EUR,
      compileError: "expression_units_incompatible",
    },
    // Unchanged: a scalar next to one currency column takes its currency;
    // next to a currency decided per row it has none to take.
    {
      name: "IF between a column and a scalar",
      expression: call("if", FALSE, ref("price"), decimal("0")),
      row: EUR_USD,
      value: "0",
      currency: "EUR",
    },
    {
      name: "IF between a per-row currency and a scalar",
      expression: call(
        "if",
        TRUE,
        call("coalesce", ref("price"), ref("fee")),
        decimal("0"),
      ),
      row: EUR_EUR,
      compileError: "expression_currency_context_ambiguous",
    },
  ];

  it.each(cases)("$name", (c) => {
    if (c.compileError) {
      expect(() => compileRowExpression(c.expression, fields)).toThrow(
        c.compileError,
      );
      return;
    }
    const compiled = compileRowExpression(c.expression, fields);
    if (c.error) {
      expect(() => compiled.evaluate(c.row)).toThrow(c.error);
      return;
    }
    const cell = compiled.evaluate(c.row);
    expect(cell.value).toEqual(c.value);
    if (c.currency) expect(cell.currency).toBe(c.currency);
  });

  it("keeps an IF's or COALESCE's currency in a calculated column", () => {
    const sales: DataTable = {
      fields,
      rows: [EUR_EUR, EUR_USD, row(null, "EUR", "4.00", "USD")],
    };
    const output = executePreparation(
      {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: SALES },
          {
            id: "taken",
            type: "calculate",
            input: "source",
            fieldId: "taken",
            name: "Taken",
            expression: call("coalesce", ref("price"), ref("fee")),
          },
        ],
        outputs: ["taken"],
      },
      new Map([[SALES, sales]]),
    ).outputs;
    expect(output.taken!.fields.find((f) => f.id === "taken")).toMatchObject({
      unit: "currency",
      currencyField: "taken.currency",
    });
    expect(
      output.taken!.rows.map((r) => [r.taken, r["taken.currency"]]),
    ).toEqual([
      ["10.00", "EUR"],
      ["10.00", "EUR"],
      ["4.00", "USD"],
    ]);
    // The mixed row fails a sum over every row, not the others.
    expect(() =>
      executePreparation(
        {
          version: 1,
          nodes: [
            { id: "source", type: "source", datasetId: SALES },
            {
              id: "total",
              type: "calculate",
              input: "source",
              fieldId: "total",
              name: "Total",
              expression: call("add", ref("price"), ref("fee")),
            },
          ],
          outputs: ["total"],
        },
        new Map([[SALES, sales]]),
      ),
    ).toThrow("expression_units_incompatible");
    const same = executePreparation(
      {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: SALES },
          {
            id: "total",
            type: "calculate",
            input: "source",
            fieldId: "total",
            name: "Total",
            expression: call("add", ref("price"), ref("fee")),
          },
        ],
        outputs: ["total"],
      },
      new Map([[SALES, { fields, rows: [EUR_EUR] }]]),
    ).outputs.total!;
    expect(same.rows.map((r) => [r.total, r["total.currency"]])).toEqual([
      ["12.5", "EUR"],
    ]);
  });

  const model = {
    version: 1 as const,
    datasets: [SALES],
    relationships: [],
    dimensions: ["price", "fee", "fee_minor"].map((id) => ({
      id,
      name: id,
      datasetId: SALES,
      fieldId: id,
    })),
    measures: [
      {
        id: "rows",
        name: "Rows",
        kind: "aggregate" as const,
        datasetId: SALES,
        aggregate: { id: "rows", name: "Rows", op: "count" as const },
      },
      ...["price", "fee"].map((id) => ({
        id: `sum_${id}`,
        name: `Sum of ${id}`,
        kind: "aggregate" as const,
        datasetId: SALES,
        aggregate: {
          id: `sum_${id}`,
          name: `Sum of ${id}`,
          op: "sum" as const,
          fieldId: id,
        },
      })),
      {
        id: "total",
        name: "Total",
        kind: "formula" as const,
        expression: call("add", ref("sum_price"), ref("sum_fee")),
      },
      {
        id: "either",
        name: "Either",
        kind: "formula" as const,
        expression: call("coalesce", ref("sum_price"), ref("sum_fee")),
      },
    ],
  };
  const tables = (rows: DataRow[]) =>
    new Map<string, DataTable>([[SALES, { fields, rows }]]);

  it.each([
    {
      name: "a sum",
      filter: call("gt", call("add", ref("price"), ref("fee")), decimal("12")),
      rows: 1,
    },
    {
      name: "a difference",
      filter: call(
        "lt",
        call("subtract", ref("price"), ref("fee")),
        decimal("7"),
      ),
      rows: 1,
    },
    {
      name: "a comparison",
      filter: call("gt", ref("price"), ref("fee")),
      rows: 2,
    },
    {
      name: "a COALESCE",
      filter: call(
        "gt",
        call("coalesce", ref("price"), ref("fee")),
        decimal("5"),
      ),
      rows: 2,
    },
  ])("filters a model on $name of two currency columns", ({ filter, rows }) => {
    const sameCurrency = [
      row("10.00", "EUR", "2.50", "EUR"),
      row("6.00", "USD", "1.00", "USD"),
      row(null, "EUR", "3.00", "EUR"),
    ];
    const result = querySemanticModel(model, tables(sameCurrency), {
      measureIds: ["rows"],
      groupBy: [],
      filter,
    });
    expect(result.rows[0]!.measures.rows!.value).toBe(rows);
    // A row of two currencies fails the query.
    expect(() =>
      querySemanticModel(model, tables([...sameCurrency, EUR_USD]), {
        measureIds: ["rows"],
        groupBy: [],
        filter: call("gt", call("add", ref("price"), ref("fee")), decimal("0")),
      }),
    ).toThrow("expression_units_incompatible");
  });

  it("adds and picks between measures of two currency columns", () => {
    const result = querySemanticModel(model, tables([EUR_EUR]), {
      measureIds: ["total", "either"],
      groupBy: [],
    });
    expect(result.rows[0]!.measures.total).toMatchObject({
      value: "12.5",
      currency: "EUR",
    });
    expect(result.rows[0]!.measures.either).toMatchObject({
      value: "10",
      currency: "EUR",
    });
    const mixed = querySemanticModel(
      model,
      tables([row(null, "EUR", "2.50", "USD")]),
      { measureIds: ["total", "either"], groupBy: [] },
    );
    expect(mixed.rows[0]!.measures.either).toMatchObject({
      value: "2.5",
      currency: "USD",
    });
  });

  it("filters a table binding on amounts of two currency columns", () => {
    const built = tableModelDefinition(
      { id: SALES, name: "Sales", fields },
      {
        table: { ref: SALES },
        values: [{ op: "sum", fieldId: "price" }],
        groupBy: [],
      },
    );
    const query = (filter: DataExpression, rows: DataRow[]) =>
      querySemanticModel(built.definition, tables(rows), {
        measureIds: built.measureIds,
        groupBy: [],
        filter,
      }).rows[0]!.measures.v1;
    const rows = [
      row("10.00", "EUR", "2.50", "EUR"),
      row("4.00", "EUR", "1.00", "EUR"),
    ];
    expect(
      query(
        call("gt", call("add", ref("price"), ref("fee")), decimal("6")),
        rows,
      ),
    ).toMatchObject({ value: "10", currency: "EUR" });
    expect(
      query(
        call("gte", call("coalesce", ref("fee"), ref("price")), decimal("1")),
        rows,
      ),
    ).toMatchObject({ value: "14", currency: "EUR" });
    expect(() =>
      query(call("eq", ref("price"), ref("fee")), [...rows, EUR_USD]),
    ).toThrow("expression_units_incompatible");
    expect(() =>
      query(call("gt", ref("price"), ref("fee_minor")), rows),
    ).toThrow("expression_units_incompatible");
  });
});

describe("amounts of two currency columns, review of #1011", () => {
  const five: DataExpression = { kind: "literal", type: "integer", value: 5 };
  const zero = decimal("0");
  interface RowCase {
    name: string;
    expression: DataExpression;
    row: DataRow;
    value?: unknown;
    currency?: string;
    error?: string;
    compileError?: string;
  }

  it.each<RowCase>([
    // 1. A value IF or COALESCE takes is a plain number only when every
    // operand is: 5 taken for a price adopts the price's currency.
    {
      name: "COALESCE(price, 5) + fee, no price in EUR, a USD fee",
      expression: call("add", call("coalesce", ref("price"), five), ref("fee")),
      row: row(null, "EUR", "2.50", "USD"),
      error: "expression_units_incompatible",
    },
    {
      name: "IF(true, COALESCE(price, 5), fee) + fee, no price in EUR, a USD fee",
      expression: call(
        "add",
        call("if", TRUE, call("coalesce", ref("price"), five), ref("fee")),
        ref("fee"),
      ),
      row: row(null, "EUR", "2.50", "USD"),
      error: "expression_units_incompatible",
    },
    {
      name: "IF(true, COALESCE(price, 5), fee) + fee, one currency",
      expression: call(
        "add",
        call("if", TRUE, call("coalesce", ref("price"), five), ref("fee")),
        ref("fee"),
      ),
      row: row(null, "EUR", "2.50", "EUR"),
      value: "7.5",
      currency: "EUR",
    },
    {
      name: "IF(true, 1, 2) + fee: plain numbers stay plain",
      expression: call(
        "add",
        call("if", TRUE, decimal("1"), decimal("2")),
        ref("fee"),
      ),
      row: EUR_USD,
      value: "3.5",
      currency: "USD",
    },
    // 2. COALESCE checks a plain number against every operand.
    {
      name: "COALESCE(price, 0, fee)",
      expression: call("coalesce", ref("price"), zero, ref("fee")),
      row: EUR_EUR,
      compileError: "expression_currency_context_ambiguous",
    },
    {
      name: "COALESCE(price, fee, 0)",
      expression: call("coalesce", ref("price"), ref("fee"), zero),
      row: EUR_EUR,
      compileError: "expression_currency_context_ambiguous",
    },
    {
      name: "COALESCE(price, 0, price): one column",
      expression: call("coalesce", ref("price"), zero, ref("price")),
      row: row(null, "EUR", "2.50", "USD"),
      value: "0",
      currency: "EUR",
    },
    // 4. A per-row currency stays through a sum. (Amounts without a
    // unit string are refused since #1024.)
    {
      name: "COALESCE(price, fee) + fee, one currency",
      expression: call(
        "add",
        call("coalesce", ref("price"), ref("fee")),
        ref("fee"),
      ),
      row: row(null, "EUR", "2.50", "USD"),
      value: "5",
      currency: "USD",
    },
    {
      name: "COALESCE(price, fee) - fee, two currencies",
      expression: call(
        "subtract",
        call("coalesce", ref("price"), ref("fee")),
        ref("fee"),
      ),
      row: EUR_USD,
      error: "expression_units_incompatible",
    },
    // Round 2: a sum fixed by one column is in that column's currency, so
    // a plain number may stand next to it.
    {
      name: "COALESCE(COALESCE(price, fee) + fee, 0)",
      expression: call(
        "coalesce",
        call("add", call("coalesce", ref("price"), ref("fee")), ref("fee")),
        zero,
      ),
      row: EUR_EUR,
      value: "12.5",
      currency: "EUR",
    },
    // Round 2: once COALESCE's currency is decided per row, every operand
    // needs a currency, wherever it stands.
    ...(["first", "last"] as const).map((at) => {
      const codeless: DataExpression = {
        kind: "literal",
        type: "decimal",
        value: "1",
        unit: "currency",
      };
      const usd: DataExpression = {
        kind: "literal",
        type: "decimal",
        value: "2",
        unit: "currency",
        currency: "USD",
      };
      return {
        name: `COALESCE with a currency literal without a code ${at}`,
        expression:
          at === "first"
            ? call("coalesce", codeless, eur("1"), usd)
            : call("coalesce", eur("1"), usd, codeless),
        row: EUR_EUR,
        compileError: "expression_currency_context_ambiguous",
      };
    }),
  ])("$name", (c) => {
    if (c.compileError) {
      expect(() => compileRowExpression(c.expression, fields)).toThrow(
        c.compileError,
      );
      return;
    }
    const compiled = compileRowExpression(c.expression, fields);
    if (c.error) {
      expect(() => compiled.evaluate(c.row)).toThrow(c.error);
      return;
    }
    expect(compiled.evaluate(c.row)).toMatchObject({
      value: c.value,
      currency: c.currency,
    });
  });

  it.each([
    // 4. A result decided per row gains a companion, and so does one
    // column's amount through arithmetic (#1024: it always has a unit).
    {
      name: "COALESCE(price, fee) + COALESCE(price, fee)",
      expression: call(
        "add",
        call("coalesce", ref("price"), ref("fee")),
        call("coalesce", ref("price"), ref("fee")),
      ),
      result: { currencyPerRow: true },
      companion: true,
    },
    // Round 2: a plain divisor keeps a per-row currency (a factor below);
    // amount / amount cancels it.
    {
      name: "COALESCE(price, fee) / 2",
      expression: call(
        "divide",
        call("coalesce", ref("price"), ref("fee")),
        decimal("2"),
      ),
      result: { currencyPerRow: true },
      companion: true,
    },
    {
      name: "COALESCE(price, fee) / COALESCE(price, fee)",
      expression: call(
        "divide",
        call("coalesce", ref("price"), ref("fee")),
        call("coalesce", ref("price"), ref("fee")),
      ),
      result: {},
      companion: false,
    },
    {
      name: "price + price",
      expression: call("add", ref("price"), ref("price")),
      result: { currencyField: "price_currency" },
      companion: true,
    },
    // 5. A sum whose other operand fixes the currency keeps that one.
    {
      name: "COALESCE(price, fee) + 1 EUR",
      expression: call(
        "add",
        call("coalesce", ref("price"), ref("fee")),
        eur("1"),
      ),
      result: { currency: "EUR" },
      companion: true,
    },
    {
      name: "COALESCE(price, fee) - fee",
      expression: call(
        "subtract",
        call("coalesce", ref("price"), ref("fee")),
        ref("fee"),
      ),
      result: { currencyField: "fee_currency" },
      companion: true,
    },
    {
      name: "COALESCE(price, fee) * 2",
      expression: call(
        "multiply",
        call("coalesce", ref("price"), ref("fee")),
        decimal("2"),
      ),
      result: { currencyPerRow: true },
      companion: true,
    },
  ])("types $name", ({ expression, result, companion }) => {
    const compiled = compileRowExpression(expression, fields).result;
    const keys = ["currency", "currencyField", "currencyPerRow"] as const;
    expect(
      Object.fromEntries(
        keys.filter((key) => compiled[key]).map((key) => [key, compiled[key]]),
      ),
    ).toEqual(result);
    const output = executePreparation(
      {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: SALES },
          {
            id: "calc",
            type: "calculate",
            input: "source",
            fieldId: "calc",
            name: "Calc",
            expression,
          },
        ],
        outputs: ["calc"],
      },
      new Map([[SALES, { fields, rows: [EUR_EUR] }]]),
    ).outputs.calc!;
    expect(output.fields.some((f) => f.id === "calc.currency")).toBe(companion);
    if (companion) expect(output.rows[0]!["calc.currency"]).toBe("EUR");
  });

  // 3. A measure without a value is still an amount of a currency,
  // whatever its unit (an amount without one is refused, #1024).
  it.each(["currency", "currency_minor", "EUR_minor"])(
    "COALESCE of two measures takes the other one's currency, unit %s",
    (unit) => {
      const amount = (id: string, currencyField: string): DataField => ({
        id,
        name: id,
        type: "integer",
        nullable: true,
        unit,
        currencyField,
      });
      const table: DataTable = {
        fields: [
          amount("price", "price_currency"),
          amount("fee", "fee_currency"),
          { id: "price_currency", name: "P", type: "string", nullable: false },
          { id: "fee_currency", name: "F", type: "string", nullable: false },
        ],
        rows: [
          { price: null, fee: 250, price_currency: "EUR", fee_currency: "USD" },
        ],
      };
      const sum = (id: string) => ({
        id: `sum_${id}`,
        name: id,
        kind: "aggregate" as const,
        datasetId: SALES,
        aggregate: {
          id: `sum_${id}`,
          name: id,
          op: "sum" as const,
          fieldId: id,
        },
      });
      const result = querySemanticModel(
        {
          version: 1,
          datasets: [SALES],
          relationships: [],
          dimensions: [],
          measures: [
            sum("price"),
            sum("fee"),
            {
              id: "either",
              name: "Either",
              kind: "formula",
              expression: call("coalesce", ref("sum_price"), ref("sum_fee")),
            },
            {
              id: "nested",
              name: "Nested",
              kind: "formula",
              expression: call("coalesce", ref("either"), ref("sum_fee")),
            },
          ],
        },
        new Map([[SALES, table]]),
        { measureIds: ["either", "nested"], groupBy: [] },
      );
      for (const id of ["either", "nested"])
        expect(result.rows[0]!.measures[id]).toMatchObject({
          value: "250",
          currency: "USD",
        });
    },
  );

  // 6. Results change for expressions that compiled before (#1011, and
  // amounts that gained a unit in #1024).
  it("is engine version 7", () => {
    expect(DATA_EXECUTION_VERSION).toBe(7);
  });
});

// #1024: an amount with a currency field always has a unit (older schemas
// get "currency" filled in when read), so arithmetic keeps its currency;
// one authored without it is refused.
describe("a currency field requires a unit (#1024)", () => {
  const amounts = (unit?: string): DataField[] => [
    {
      id: "price",
      name: "Price",
      type: "decimal",
      nullable: true,
      ...(unit ? { unit } : {}),
      currencyField: "currency",
    },
    {
      id: "fee",
      name: "Fee",
      type: "decimal",
      nullable: true,
      ...(unit ? { unit } : {}),
      currencyField: "currency",
    },
    { id: "currency", name: "Currency", type: "string", nullable: false },
  ];
  const rows: DataRow[] = [
    { price: "10.00", fee: "2.50", currency: "EUR" },
    { price: "4.00", fee: "1.00", currency: "USD" },
  ];
  const sum = (id: string) => ({
    id: `sum_${id}`,
    name: id,
    kind: "aggregate" as const,
    datasetId: SALES,
    aggregate: { id: `sum_${id}`, name: id, op: "sum" as const, fieldId: id },
  });
  const prepare = (table: DataTable) =>
    executePreparation(
      {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: SALES },
          {
            id: "total",
            type: "calculate",
            input: "source",
            fieldId: "total",
            name: "Total",
            expression: call("add", ref("price"), ref("fee")),
          },
          {
            id: "double",
            type: "calculate",
            input: "total",
            fieldId: "double",
            name: "Double",
            expression: call("multiply", ref("price"), decimal("2")),
          },
        ],
        outputs: ["double"],
      },
      new Map([[SALES, table]]),
    ).outputs.double!;

  it("refuses an amount with a currency field and no unit", () => {
    expect(() => assertDataFields(amounts())).toThrow(
      "data_currency_unit_required",
    );
    expect(() => prepare({ fields: amounts(), rows })).toThrow(
      "data_currency_unit_required",
    );
    expect(() =>
      querySemanticModel(
        {
          version: 1,
          datasets: [SALES],
          relationships: [],
          dimensions: [],
          measures: [sum("price")],
        },
        new Map([[SALES, { fields: amounts(), rows }]]),
        { measureIds: ["sum_price"], groupBy: [] },
      ),
    ).toThrow("data_currency_unit_required");
    expect(() => assertDataFields(amounts("currency"))).not.toThrow();
  });

  it("keeps the currency of price + fee and price * 2", () => {
    const output = prepare({ fields: amounts("currency"), rows });
    for (const id of ["total", "double"]) {
      expect(output.fields.find((f) => f.id === id)).toMatchObject({
        unit: "currency",
        currencyField: `${id}.currency`,
      });
      expect(output.rows.map((r) => r[`${id}.currency`])).toEqual([
        "EUR",
        "USD",
      ]);
    }
    expect(output.rows.map((r) => [r.total, r.double])).toEqual([
      ["12.5", "20"],
      ["5", "8"],
    ]);
    for (const expression of [
      call("add", ref("price"), ref("fee")),
      call("multiply", ref("price"), decimal("2")),
    ])
      expect(
        compileRowExpression(expression, amounts("currency")).evaluate(
          rows[1]!,
        ),
      ).toMatchObject({ unit: "currency", currency: "USD" });
  });

  it("keeps the currency of formulas over sums of price and fee", () => {
    const result = querySemanticModel(
      {
        version: 1,
        datasets: [SALES],
        relationships: [],
        dimensions: [],
        measures: [
          sum("price"),
          sum("fee"),
          {
            id: "total",
            name: "Total",
            kind: "formula",
            expression: call("add", ref("sum_price"), ref("sum_fee")),
          },
          {
            id: "double",
            name: "Double",
            kind: "formula",
            expression: call("multiply", ref("sum_price"), decimal("2")),
          },
        ],
      },
      new Map([
        [SALES, { fields: amounts("currency"), rows: rows.slice(0, 1) }],
      ]),
      { measureIds: ["total", "double"], groupBy: [] },
    );
    expect(result.rows[0]!.measures.total).toMatchObject({
      value: "12.5",
      currency: "EUR",
    });
    expect(result.rows[0]!.measures.double).toMatchObject({
      value: "20",
      currency: "EUR",
    });
  });

  // A graph saved before #1024 selects or maps a calculation that had no
  // currency then, so it does not name the companion it has now: the
  // companion goes with its amount (review of #1033).
  it("carries a calculation's new companion through a select and an append written before", () => {
    const table = { fields: amounts("currency"), rows };
    const scaled = {
      id: "scaled",
      type: "calculate" as const,
      input: "source",
      fieldId: "scaled",
      name: "Scaled",
      expression: call("multiply", ref("price"), decimal("2")),
    };
    const run = (nodes: object[], output: string) =>
      executePreparation(
        {
          version: 1,
          nodes: [
            { id: "source", type: "source", datasetId: SALES },
            scaled,
            ...nodes,
          ] as never,
          outputs: [output],
        },
        new Map([[SALES, table]]),
      ).outputs[output]!;
    const selected = run(
      [{ id: "pick", type: "select", input: "scaled", fields: ["scaled"] }],
      "pick",
    );
    expect(selected.fields.map((f) => f.id)).toEqual([
      "scaled",
      "scaled.currency",
    ]);
    expect(selected.rows).toEqual([
      { scaled: "20", "scaled.currency": "EUR" },
      { scaled: "8", "scaled.currency": "USD" },
    ]);
    const appended = run(
      [
        { id: "a", type: "select", input: "scaled", fields: ["scaled"] },
        { id: "b", type: "select", input: "scaled", fields: ["scaled"] },
        {
          id: "both",
          type: "append",
          inputs: ["a", "b"],
          columnMappings: { a: { scaled: "cost" }, b: { scaled: "cost" } },
        },
      ],
      "both",
    );
    expect(appended.fields.find((f) => f.id === "cost")).toMatchObject({
      unit: "currency",
      currencyField: "cost.currency",
    });
    expect(appended.rows.map((r) => r["cost.currency"])).toEqual([
      "EUR",
      "USD",
      "EUR",
      "USD",
    ]);
    // A currency column of its own still has to be selected.
    expect(() =>
      run(
        [{ id: "pick", type: "select", input: "scaled", fields: ["price"] }],
        "pick",
      ),
    ).toThrow("preparation_currency_field_required");

    // A group by the calculation, written before (round 2 of #1033): it
    // groups by the companion too, so equal amounts in two currencies are
    // two groups.
    const grouped = executePreparation(
      {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: SALES },
          scaled,
          {
            id: "by",
            type: "group",
            input: "scaled",
            keys: ["scaled"],
            aggregates: [{ id: "n", name: "Rows", op: "count" }],
          },
        ],
        outputs: ["by"],
      },
      new Map([
        [
          SALES,
          {
            fields: amounts("currency"),
            rows: [
              { price: "10.00", fee: "1.00", currency: "EUR" },
              { price: "10.00", fee: "2.00", currency: "USD" },
              { price: "10.00", fee: "3.00", currency: "EUR" },
            ],
          },
        ],
      ]),
    ).outputs.by!;
    expect(grouped.fields.map((f) => f.id)).toEqual([
      "scaled",
      "scaled.currency",
      "n",
    ]);
    expect(grouped.rows).toEqual([
      { scaled: "20", "scaled.currency": "EUR", n: 2 },
      { scaled: "20", "scaled.currency": "USD", n: 1 },
    ]);

    // Field references follow the same effective append mapping: the
    // companion alone traces back to the source's currency column.
    const graph = {
      version: 1,
      nodes: [
        { id: "source", type: "source", datasetId: SALES },
        scaled,
        { id: "a", type: "select", input: "scaled", fields: ["scaled"] },
        { id: "b", type: "select", input: "scaled", fields: ["scaled"] },
        {
          id: "both",
          type: "append",
          inputs: ["a", "b"],
          columnMappings: { a: { scaled: "cost" }, b: { scaled: "cost" } },
        },
      ],
      outputs: ["both"],
    } as never;
    expect(
      preparationFieldReferences(
        graph,
        new Map([[SALES, table]]),
        "both",
        new Set(["cost.currency"]),
      ).get(SALES),
    ).toEqual(new Set(["price", "currency"]));
  });

  // Review of #1033: amount / amount cancels the unit, by an amount
  // without a code too, so the quotient has no currency.
  it("gives a quotient whose units cancel no currency", () => {
    const quotient = call(
      "divide",
      call("coalesce", ref("price"), ref("fee")),
      {
        kind: "literal",
        type: "decimal",
        value: "2",
        unit: "currency",
      },
    );
    const compiled = compileRowExpression(quotient, fields);
    expect(compiled.result).not.toHaveProperty("unit");
    expect(compiled.result).not.toHaveProperty("currencyPerRow");
    expect(compiled.evaluate(EUR_USD)).not.toHaveProperty("currency");
    const output = executePreparation(
      {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: SALES },
          {
            id: "calc",
            type: "calculate",
            input: "source",
            fieldId: "calc",
            name: "Calc",
            expression: quotient,
          },
        ],
        outputs: ["calc"],
      },
      new Map([[SALES, { fields, rows: [EUR_USD] }]]),
    ).outputs.calc!;
    expect(output.fields.some((f) => f.id === "calc.currency")).toBe(false);
    expect(output.rows[0]!.calc).toBe("5");

    // An engine-6 graph named the companion the quotient had then, in a
    // select, a group and an append mapping (round 3 of #1033): the
    // reference goes; any other missing field still fails.
    const named = (nodes: object[], out: string) =>
      executePreparation(
        {
          version: 1,
          nodes: [
            { id: "source", type: "source", datasetId: SALES },
            {
              id: "calc",
              type: "calculate",
              input: "source",
              fieldId: "calc",
              name: "Calc",
              expression: quotient,
            },
            ...nodes,
          ] as never,
          outputs: [out],
        },
        new Map([[SALES, { fields, rows: [EUR_USD] }]]),
      ).outputs[out]!;
    expect(
      named(
        [
          {
            id: "pick",
            type: "select",
            input: "calc",
            fields: ["calc", "calc.currency"],
          },
        ],
        "pick",
      ).fields.map((f) => f.id),
    ).toEqual(["calc"]);
    expect(
      named(
        [
          {
            id: "by",
            type: "group",
            input: "calc",
            keys: ["calc", "calc.currency"],
            aggregates: [{ id: "n", name: "Rows", op: "count" }],
          },
        ],
        "by",
      ).rows,
    ).toEqual([{ calc: "5", n: 1 }]);
    expect(
      named(
        [
          {
            id: "a",
            type: "select",
            input: "calc",
            fields: ["calc", "calc.currency"],
          },
          {
            id: "b",
            type: "select",
            input: "calc",
            fields: ["calc", "calc.currency"],
          },
          {
            id: "both",
            type: "append",
            inputs: ["a", "b"],
            columnMappings: {
              a: { calc: "q", "calc.currency": "q.currency" },
              b: { calc: "q" },
            },
          },
        ],
        "both",
      ).fields.map((f) => f.id),
    ).toEqual(["q"]);
    expect(() =>
      named(
        [
          {
            id: "pick",
            type: "select",
            input: "calc",
            fields: ["calc", "other.currency"],
          },
        ],
        "pick",
      ),
    ).toThrow("data_field_not_found");
    // Nor is the `.currency` of a result over the quotient that never had
    // a currency (round 5 of #1033): a boolean, a count.
    expect(() =>
      named(
        [
          {
            id: "missing",
            type: "calculate",
            input: "calc",
            fieldId: "missing",
            name: "Missing",
            expression: call("is_null", ref("calc")),
          },
          {
            id: "by",
            type: "group",
            input: "missing",
            keys: ["missing", "missing.currency"],
            aggregates: [{ id: "n", name: "Rows", op: "count" }],
          },
        ],
        "by",
      ),
    ).toThrow("data_field_not_found");
    expect(() =>
      named(
        [
          {
            id: "counted",
            type: "group",
            input: "calc",
            keys: [],
            aggregates: [
              { id: "n", name: "Rows", op: "count", fieldId: "calc" },
            ],
          },
          {
            id: "pick",
            type: "select",
            input: "counted",
            fields: ["n", "n.currency"],
          },
        ],
        "pick",
      ),
    ).toThrow("data_field_not_found");
    // A sum of the quotient had one: its companion still goes.
    expect(
      named(
        [
          {
            id: "summed",
            type: "group",
            input: "calc",
            keys: [],
            aggregates: [
              { id: "total", name: "Total", op: "sum", fieldId: "calc" },
            ],
          },
          {
            id: "pick",
            type: "select",
            input: "summed",
            fields: ["total", "total.currency"],
          },
        ],
        "pick",
      ).fields.map((f) => f.id),
    ).toEqual(["total"]);
    // A raw column's `.currency` is never the upgrade's to drop: a key, a
    // selected field or a mapped column that is missing still fails.
    const raw = (node: object) => () =>
      executePreparation(
        {
          version: 1,
          nodes: [
            { id: "source", type: "source", datasetId: SALES },
            { id: "other", type: "source", datasetId: "other" },
            node,
          ] as never,
          outputs: [(node as { id: string }).id],
        },
        new Map([
          [SALES, { fields, rows: [EUR_USD] }],
          ["other", { fields, rows: [EUR_USD] }],
        ]),
      );
    expect(
      raw({
        id: "by",
        type: "group",
        input: "source",
        keys: ["price.currency"],
        aggregates: [{ id: "n", name: "Rows", op: "count" }],
      }),
    ).toThrow("data_field_not_found");
    expect(
      raw({
        id: "pick",
        type: "select",
        input: "source",
        fields: ["price", "price_currency", "price.currency"],
      }),
    ).toThrow("data_field_not_found");
    expect(
      raw({
        id: "both",
        type: "append",
        inputs: ["source", "other"],
        columnMappings: {
          source: { price: "p", price_currency: "c", "price.currency": "x" },
          other: { price: "p", price_currency: "c" },
        },
      }),
    ).toThrow("data_field_not_found");
  });

  // Round 4 of #1033: a legacy integer amount (unit filled in) cast to a
  // decimal, as published before, keeps its value and currency; minor
  // units and every other cast of an amount stay refused.
  it("widens a legacy integer amount to a decimal", () => {
    const cents = (unit: string): DataField[] => [
      {
        id: "amount",
        name: "Amount",
        type: "integer",
        nullable: false,
        unit,
        currencyField: "currency",
      },
      { id: "currency", name: "Currency", type: "string", nullable: false },
    ];
    const cast = (unit: string, to: string) =>
      executePreparation(
        {
          version: 1,
          nodes: [
            { id: "source", type: "source", datasetId: SALES },
            {
              id: "cast",
              type: "cast",
              input: "source",
              fieldId: "amount",
              to,
            },
          ] as never,
          outputs: ["cast"],
        },
        new Map([
          [
            SALES,
            { fields: cents(unit), rows: [{ amount: 12, currency: "EUR" }] },
          ],
        ]),
      ).outputs.cast!;
    const widened = cast("currency", "decimal");
    expect(widened.fields[0]).toMatchObject({
      type: "decimal",
      unit: "currency",
      currencyField: "currency",
    });
    expect(widened.rows).toEqual([{ amount: "12", currency: "EUR" }]);
    for (const [unit, to] of [
      ["currency_minor", "decimal"],
      ["currency", "number"],
      ["currency", "string"],
    ])
      expect(() => cast(unit!, to!)).toThrow(
        "preparation_unit_cast_requires_calculation",
      );
  });
});
