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
import { executePreparation, type DataTable } from "./data-preparation.js";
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
  // Amounts without a unit string: money by their currency field alone.
  const plain: DataField[] = [
    ...fields,
    {
      id: "price_plain",
      name: "Price (no unit)",
      type: "decimal",
      nullable: true,
      currencyField: "price_currency",
    },
    {
      id: "fee_plain",
      name: "Fee (no unit)",
      type: "decimal",
      nullable: true,
      currencyField: "fee_currency",
    },
  ];
  const plainRow = (r: DataRow): DataRow => ({
    ...r,
    price_plain: r.price,
    fee_plain: r.fee,
  });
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
    // 4. Amounts without a unit string keep a per-row currency through
    // a sum.
    {
      name: "COALESCE(price, fee) + fee without units, one currency",
      expression: call(
        "add",
        call("coalesce", ref("price_plain"), ref("fee_plain")),
        ref("fee_plain"),
      ),
      row: plainRow(row(null, "EUR", "2.50", "USD")),
      value: "5",
      currency: "USD",
    },
    {
      name: "COALESCE(price, fee) - fee without units, two currencies",
      expression: call(
        "subtract",
        call("coalesce", ref("price_plain"), ref("fee_plain")),
        ref("fee_plain"),
      ),
      row: plainRow(EUR_USD),
      error: "expression_units_incompatible",
    },
    // Round 2: a sum fixed by one column without a unit string is in that
    // column's currency, so a plain number may stand next to it.
    {
      name: "COALESCE(COALESCE(price, fee) + fee, 0) without units",
      expression: call(
        "coalesce",
        call(
          "add",
          call("coalesce", ref("price_plain"), ref("fee_plain")),
          ref("fee_plain"),
        ),
        zero,
      ),
      row: plainRow(EUR_EUR),
      value: "12.5",
      currency: "EUR",
    },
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
      expect(() => compileRowExpression(c.expression, plain)).toThrow(
        c.compileError,
      );
      return;
    }
    const compiled = compileRowExpression(c.expression, plain);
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
    // 4. Only a result already decided per row gains a companion; a
    // single column without a unit stays as it was (#1024).
    {
      name: "COALESCE(price, fee) + fee without units",
      expression: call(
        "add",
        call("coalesce", ref("price_plain"), ref("fee_plain")),
        ref("fee_plain"),
      ),
      // Fixed by the fee's column, as with a unit (round 2).
      result: { currencyField: "fee_currency" },
      companion: true,
    },
    {
      name: "COALESCE(price, fee) + COALESCE(price, fee) without units",
      expression: call(
        "add",
        call("coalesce", ref("price_plain"), ref("fee_plain")),
        call("coalesce", ref("price_plain"), ref("fee_plain")),
      ),
      result: { currencyPerRow: true },
      companion: true,
    },
    // Round 2: a plain factor or divisor keeps a per-row currency without
    // a unit string; amount / amount cancels it.
    ...(["multiply", "divide"] as const).map((fn) => ({
      name: `COALESCE(price, fee) ${fn} 2 without units`,
      expression: call(
        fn,
        call("coalesce", ref("price_plain"), ref("fee_plain")),
        decimal("2"),
      ),
      result: { currencyPerRow: true },
      companion: true,
    })),
    {
      name: "COALESCE(price, fee) / COALESCE(price, fee) without units",
      expression: call(
        "divide",
        call("coalesce", ref("price_plain"), ref("fee_plain")),
        call("coalesce", ref("price_plain"), ref("fee_plain")),
      ),
      result: {},
      companion: false,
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
      name: "price + price without units",
      expression: call("add", ref("price_plain"), ref("price_plain")),
      result: {},
      companion: false,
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
    const compiled = compileRowExpression(expression, plain).result;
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
      new Map([[SALES, { fields: plain, rows: [plainRow(EUR_EUR)] }]]),
    ).outputs.calc!;
    expect(output.fields.some((f) => f.id === "calc.currency")).toBe(companion);
    if (companion) expect(output.rows[0]!["calc.currency"]).toBe("EUR");
  });

  // 3. A measure without a value is still an amount of a currency,
  // whatever its unit.
  it.each(["currency", "currency_minor", "EUR_minor", undefined])(
    "COALESCE of two measures takes the other one's currency, unit %s",
    (unit) => {
      const amount = (id: string, currencyField: string): DataField => ({
        id,
        name: id,
        type: "integer",
        nullable: true,
        ...(unit ? { unit } : {}),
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

  // 6. Results change for expressions that compiled before.
  it("is engine version 6", () => {
    expect(DATA_EXECUTION_VERSION).toBe(6);
  });
});
