import { describe, expect, it } from "vitest";
import {
  attributeDataError,
  compileRowExpression,
  DataProcessingError,
  exactDecimal,
  ProcessingBudget,
  type DataExpression,
  type DataField,
} from "./data-expression.js";
import {
  aggregateAcceptsField,
  aggregateData,
  executePreparation,
  type AggregateOperation,
  type DataTable,
  type PreparationGraph,
  type PreparationNode,
} from "./data-preparation.js";
const lit = (type: DataField["type"], value: unknown): DataExpression => ({
  kind: "literal",
  type,
  value,
});
const field = (fieldId: string): DataExpression => ({ kind: "field", fieldId });
const call = (
  fn: Extract<DataExpression, { kind: "call" }>["fn"],
  ...args: DataExpression[]
): DataExpression => ({ kind: "call", fn, args });
const fields: DataField[] = [
  { id: "amount", name: "Amount", type: "decimal", nullable: true },
  { id: "paid", name: "Paid", type: "boolean", nullable: true },
  { id: "country", name: "Country", type: "string", nullable: false },
  { id: "day", name: "Day", type: "date", nullable: false },
];
const orders: DataTable = {
  fields,
  rows: [
    { amount: "10.10", paid: true, country: "DE", day: "2026-11-01" },
    { amount: "-1.00", paid: false, country: "DE", day: "2026-11-02" },
    { amount: "2.25", paid: null, country: "FR", day: "2026-11-03" },
  ],
  provenance: [{ datasetId: "orders", generationId: "g1" }],
  expiresAt: "2026-12-01T00:00:00Z",
};
const sources = new Map([["orders", orders]]);
it("keeps known numeric aggregate values while exposing missing inputs, and preserves count/boolean semantics", () => {
  const input: DataTable = {
    fields: [
      { id: "value", name: "Value", type: "integer", nullable: true },
      { id: "flag", name: "Flag", type: "boolean", nullable: true },
    ],
    rows: [
      { value: 0, flag: true },
      { value: null, flag: null },
      { value: 5, flag: false },
    ],
  };
  for (const op of ["sum", "avg", "min", "max"] as const) {
    const budget = new ProcessingBudget();
    expect(
      aggregateData(
        input,
        { id: "total", name: "Total", op, fieldId: "value" },
        budget,
      ),
    ).toMatchObject({ partial: true });
    expect(budget.warnings).toContain("aggregate_missing_inputs");
  }
  expect(
    aggregateData(input, {
      id: "count",
      name: "Reported values",
      op: "count",
      fieldId: "value",
    }),
  ).toEqual({ value: 2, type: "integer" });
  expect(
    aggregateData(input, {
      id: "any",
      name: "Any",
      op: "any",
      fieldId: "flag",
    }),
  ).toEqual({ value: true, type: "boolean" });
  const prepared = executePreparation(
    {
      version: 1,
      nodes: [
        { id: "raw", type: "source", datasetId: "input" },
        {
          id: "group",
          type: "group",
          input: "raw",
          keys: [],
          aggregates: [
            { id: "total", name: "Total", op: "sum", fieldId: "value" },
          ],
        },
      ],
      outputs: ["group"],
    },
    new Map([["input", input]]),
  );
  expect(prepared.outputs.group?.rows[0]?.total).toBe("5");
  expect(prepared.warnings).toContain("aggregate_missing_inputs");
});
function run(nodes: PreparationGraph["nodes"]) {
  return executePreparation(
    {
      version: 1,
      nodes: [{ id: "source", type: "source", datasetId: "orders" }, ...nodes],
      outputs: [nodes.at(-1)?.id ?? "source"],
    },
    sources,
  ).outputs[nodes.at(-1)?.id ?? "source"]!;
}

describe("exact decimal calculations", () => {
  it("adds, subtracts and multiplies without floating-point loss", () => {
    expect(exactDecimal("add", "0.1", "0.2")).toBe("0.3");
    expect(exactDecimal("subtract", "9007199254740993.12", "0.02")).toBe(
      "9007199254740993.1",
    );
    expect(exactDecimal("multiply", "12.50", "3")).toBe("37.5");
    expect(exactDecimal("add", "-0.00", "0")).toBe("0");
  });
  it("uses half-even precision with explicit rounding and divide-by-zero warnings", () => {
    const budget = new ProcessingBudget();
    expect(exactDecimal("divide", "1", "3", budget)).toBe(
      "0.333333333333333333",
    );
    expect(budget.warnings.has("decimal_rounded")).toBe(true);
    expect(exactDecimal("divide", "1", "0", budget)).toBeNull();
    expect(budget.warnings.has("division_by_zero")).toBe(true);
    expect(() => exactDecimal("add", "1e20", "1")).toThrow("decimal_invalid");
  });
});
describe("explicit rounding (#645)", () => {
  const ratio: DataField[] = [
    { id: "revenue", name: "Revenue", type: "decimal", nullable: true },
    { id: "orders", name: "Orders", type: "integer", nullable: true },
    { id: "cost", name: "Cost", type: "decimal", nullable: true },
    { id: "paid", name: "Paid", type: "boolean", nullable: true },
    { id: "share", name: "Share", type: "number", nullable: true },
  ];
  const run = (
    expression: DataExpression,
    row: Record<string, unknown> = {
      revenue: "10",
      orders: 3,
      cost: "1.25",
      paid: true,
      share: 0.5,
    },
  ) => {
    const budget = new ProcessingBudget();
    const cell = compileRowExpression(expression, ratio).evaluate(row, budget);
    return { value: cell.value, warnings: [...budget.warnings] };
  };
  const divide = call("divide", field("revenue"), field("orders"));
  const round = (e: DataExpression, digits: number) =>
    call("round", e, lit("integer", digits));

  it("does not warn when a formula rounds on purpose", () => {
    expect(run(round(divide, 2))).toEqual({ value: "3.33", warnings: [] });
    expect(run(round(lit("decimal", "1.255"), 2))).toEqual({
      value: "1.26",
      warnings: [],
    });
    // Rounded once more after an explicit rounding: still asked for.
    expect(
      run(round(call("multiply", round(divide, 2), lit("decimal", "1.5")), 1)),
    ).toEqual({ value: "5", warnings: [] });
  });

  it("does not warn for exact steps between the quotient and the ROUND", () => {
    const quiet = (expression: DataExpression, value: string) =>
      expect(run(expression)).toEqual({ value, warnings: [] });
    // The usual percentage.
    quiet(round(call("multiply", divide, lit("integer", 100)), 1), "333.3");
    quiet(round(call("add", divide, field("cost")), 2), "4.58");
    quiet(round(call("subtract", field("cost"), divide), 2), "-2.08");
    quiet(
      round(call("if", field("paid"), divide, lit("decimal", "0")), 2),
      "3.33",
    );
    quiet(round(call("coalesce", divide, lit("decimal", "0")), 2), "3.33");
    quiet(round(call("abs", call("negate", divide)), 2), "3.33");
    quiet(round(call("to_decimal", divide), 2), "3.33");
  });

  it("keeps the error bound small along a long chain", () => {
    let chain: DataExpression = divide;
    for (let i = 0; i < 14; i++)
      chain = call("multiply", chain, lit("decimal", "2"));
    const compiled = compileRowExpression(round(chain, 2), ratio);
    const started = performance.now();
    for (let i = 0; i < 500; i++)
      expect(
        compiled.evaluate(
          {
            revenue: String(10 + i),
            orders: 3,
            cost: null,
            paid: null,
            share: null,
          },
          new ProcessingBudget(),
        ).value,
      ).toBeTypeOf("string");
    // Bounds kept as unreduced fractions doubled their digits per step and
    // took about 24 ms a row here; in units of 10^-40 they stay small.
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(run(round(chain, 2))).toEqual({ value: "54613.33", warnings: [] });
  });

  it("still warns about precision lost without being asked", () => {
    expect(run(divide)).toEqual({
      value: "3.333333333333333333",
      warnings: ["decimal_rounded"],
    });
    // The rounded quotient is used again before the explicit rounding.
    expect(
      run(round(call("divide", divide, lit("integer", 7)), 2)).warnings,
    ).toEqual(["decimal_rounded"]);
    // An unrounded result next to a rounded one keeps its warning.
    expect(
      run(
        call(
          "add",
          round(divide, 2),
          call("divide", lit("integer", 1), lit("integer", 3)),
        ),
      ).warnings,
    ).toEqual(["decimal_rounded"]);
    // A quotient that IF turns into a number is no longer the decimal its
    // bound describes: TO_DECIMAL of it keeps the warning.
    const seventh = call("divide", lit("decimal", "1"), lit("decimal", "7"));
    expect(
      run(
        round(
          call(
            "to_decimal",
            call("if", lit("boolean", true), seventh, field("share")),
          ),
          17,
        ),
      ).warnings,
    ).toContain("decimal_rounded");
    expect(
      run(
        round(
          call("to_decimal", call("coalesce", seventh, field("share"))),
          17,
        ),
      ).warnings,
    ).toContain("decimal_rounded");
    // Two roundings on the way: the error is not traced.
    expect(
      run(round(call("divide", field("revenue"), divide), 2)).warnings,
    ).toEqual(["decimal_rounded"]);
    expect(
      run(
        round(
          call("add", divide, call("divide", field("cost"), field("orders"))),
          2,
        ),
      ).warnings,
    ).toEqual(["decimal_rounded"]);
    // Multiplied up, the error of the 18th place reaches the cents: the
    // product 33333333333333333330 is 3.33 off the exact value.
    expect(
      run(
        round(
          call("multiply", divide, lit("decimal", "10000000000000000000")),
          2,
        ),
      ),
    ).toEqual({ value: "33333333333333333330", warnings: ["decimal_rounded"] });
    // A rounded condition decides which value is taken.
    expect(
      run(
        round(
          call(
            "if",
            call("gt", divide, lit("decimal", "3.333333333333333333")),
            lit("decimal", "1"),
            lit("decimal", "0"),
          ),
          0,
        ),
      ).warnings,
    ).toEqual(["decimal_rounded"]);
    // Halfway only after rounding to 18 places: 0.0149999…9667 becomes
    // 0.015, which ROUND(…, 2) takes to 0.02 where the exact value is 0.01.
    expect(
      run(
        round(
          call(
            "divide",
            lit("decimal", "0.044999999999999999"),
            lit("integer", 3),
          ),
          2,
        ),
      ),
    ).toEqual({ value: "0.02", warnings: ["decimal_rounded"] });
  });
});
describe("ROUND after a group average in a preparation (#759)", () => {
  const scores: DataTable = {
    fields: [
      { id: "team", name: "Team", type: "string", nullable: false },
      { id: "score", name: "Score", type: "decimal", nullable: false },
    ],
    rows: [
      { team: "a", score: "1" },
      { team: "a", score: "1" },
      { team: "a", score: "2" },
      { team: "b", score: "1" },
      { team: "b", score: "3" },
    ],
  };
  const round = (e: DataExpression, digits: number) =>
    call("round", e, lit("integer", digits));
  const average: PreparationNode = {
    id: "avg",
    type: "group",
    input: "src",
    keys: ["team"],
    aggregates: [{ id: "avg", name: "Average", op: "avg", fieldId: "score" }],
  };
  const calculate = (
    expression: DataExpression,
    input = "avg",
  ): PreparationNode => ({
    id: "calc",
    type: "calculate",
    input,
    fieldId: "shown",
    name: "Shown",
    expression,
  });
  const keep: PreparationNode = {
    id: "keep",
    type: "select",
    input: "calc",
    fields: ["team", "shown"],
  };
  const prepare = (nodes: PreparationNode[], table = scores) => {
    const output = nodes.at(-1)!.id;
    const result = executePreparation(
      {
        version: 1,
        nodes: [{ id: "src", type: "source", datasetId: "scores" }, ...nodes],
        outputs: [output],
      },
      new Map([["scores", table]]),
    );
    return { rows: result.outputs[output]!.rows, warnings: result.warnings };
  };

  it("does not warn when a ROUND step discards the digits the average lost", () => {
    expect(prepare([average, calculate(round(field("avg"), 2)), keep])).toEqual(
      {
        rows: [
          { team: "a", shown: "1.33" },
          { team: "b", shown: "2" },
        ],
        warnings: [],
      },
    );
    expect(
      prepare([average, calculate(round(field("avg"), 17)), keep]).warnings,
    ).toEqual([]);
    // Exact steps between the average and the ROUND carry its bound.
    expect(
      prepare([
        average,
        calculate(
          round(call("multiply", field("avg"), lit("integer", 100)), 1),
        ),
        keep,
      ]),
    ).toMatchObject({
      rows: [{ shown: "133.3" }, { shown: "200" }],
      warnings: [],
    });
    // Steps that pass the column on unread keep the deferral.
    expect(
      prepare([
        average,
        { id: "named", type: "rename", input: "avg", names: { avg: "Mean" } },
        {
          id: "only",
          type: "filter",
          input: "named",
          expression: call("eq", field("team"), lit("string", "a")),
        },
        calculate(round(field("avg"), 2), "only"),
        keep,
      ]),
    ).toEqual({ rows: [{ team: "a", shown: "1.33" }], warnings: [] });
  });

  it("still warns when the lost digits are kept or used", () => {
    const warns = (nodes: PreparationNode[], table = scores) =>
      expect(prepare(nodes, table).warnings).toEqual(["decimal_rounded"]);
    // The average itself is in the output.
    warns([average]);
    warns([average, calculate(round(field("avg"), 2))]);
    // ROUND keeps every digit: 1.333333333333333333 may be 1.3333…33 or …34.
    warns([average, calculate(round(field("avg"), 18)), keep]);
    // Used without rounding, or rounded again on the way.
    warns([
      average,
      calculate(call("multiply", field("avg"), lit("integer", 100))),
      keep,
    ]);
    warns([
      average,
      calculate(round(call("divide", field("avg"), lit("integer", 7)), 2)),
      keep,
    ]);
    // Read by a filter, a type change or a second group.
    warns([
      average,
      {
        id: "high",
        type: "filter",
        input: "avg",
        expression: call("gt", field("avg"), lit("decimal", "1.5")),
      },
      calculate(round(field("avg"), 2), "high"),
      keep,
    ]);
    warns([
      average,
      {
        id: "text",
        type: "cast",
        input: "avg",
        fieldId: "avg",
        to: "string",
        onError: "reject",
      },
      {
        id: "keep",
        type: "select",
        input: "text",
        fields: ["avg"],
      },
    ]);
    warns([
      average,
      {
        id: "again",
        type: "group",
        input: "avg",
        keys: [],
        aggregates: [{ id: "max", name: "Max", op: "max", fieldId: "avg" }],
      },
      calculate(round(field("max"), 2), "again"),
      { id: "keep", type: "select", input: "calc", fields: ["shown"] },
    ]);
    // Halfway only after rounding to 18 places: the average
    // 0.0149999…9667 is stored as 0.015, which ROUND(…, 2) takes to 0.02
    // where the exact value rounds to 0.01.
    const halfway: DataTable = {
      ...scores,
      rows: [
        { team: "a", score: "0.044999999999999999" },
        { team: "a", score: "0" },
        { team: "a", score: "0" },
      ],
    };
    expect(
      prepare([average, calculate(round(field("avg"), 2)), keep], halfway),
    ).toEqual({
      rows: [{ team: "a", shown: "0.02" }],
      warnings: ["decimal_rounded"],
    });
  });

  it("leaves exact averages and other steps as they were", () => {
    const exact: DataTable = { ...scores, rows: scores.rows.slice(3) };
    expect(prepare([average], exact)).toEqual({
      rows: [{ team: "b", avg: "2" }],
      warnings: [],
    });
    // A quotient in a calculate step (#645).
    expect(
      prepare(
        [
          calculate(
            round(call("divide", field("score"), lit("integer", 3)), 2),
            "src",
          ),
          { id: "keep", type: "select", input: "calc", fields: ["shown"] },
        ],
        exact,
      ),
    ).toEqual({ rows: [{ shown: "0.33" }, { shown: "1" }], warnings: [] });
    expect(
      prepare(
        [calculate(call("divide", field("score"), lit("integer", 3)), "src")],
        exact,
      ).warnings,
    ).toEqual(["decimal_rounded"]);
  });
});
describe("typed row expressions", () => {
  it.each([
    [true, true, true],
    [true, false, false],
    [true, null, null],
    [false, null, false],
    [null, null, null],
  ])("implements boolean AND truth table", (left, right, result) => {
    expect(
      compileRowExpression(
        call("and", lit("boolean", left), lit("boolean", right)),
        [],
      ).evaluate({}).value,
    ).toBe(result);
  });
  it.each([
    [true, null, true],
    [false, null, null],
    [false, false, false],
    [null, null, null],
  ])("implements boolean OR truth table", (left, right, result) => {
    expect(
      compileRowExpression(
        call("or", lit("boolean", left), lit("boolean", right)),
        [],
      ).evaluate({}).value,
    ).toBe(result);
  });
  it("keeps missing distinct from zero, false and empty strings", () => {
    expect(
      compileRowExpression(
        call("eq", lit("integer", null), lit("integer", 0)),
        [],
      ).evaluate({}).value,
    ).toBeNull();
    expect(
      compileRowExpression(call("is_null", lit("boolean", false)), []).evaluate(
        {},
      ).value,
    ).toBe(false);
    expect(
      compileRowExpression(
        call("coalesce", lit("string", ""), lit("string", "fallback")),
        [],
      ).evaluate({}).value,
    ).toBe("");
  });
  it("validates both conditional branches and normalizes promoted numeric results", () => {
    const expr = compileRowExpression(
      call(
        "if",
        lit("boolean", true),
        lit("integer", 2),
        lit("decimal", "1.25"),
      ),
      [],
    );
    expect(expr.result.type).toBe("decimal");
    expect(expr.evaluate({})).toMatchObject({ type: "decimal", value: "2" });
    expect(() =>
      compileRowExpression(
        call("if", lit("boolean", true), field("missing"), lit("integer", 1)),
        fields,
      ),
    ).toThrow("expression_field_not_found");
  });
  it("does not coerce text to numbers or silently round integer casts", () => {
    expect(() =>
      compileRowExpression(
        call("add", field("amount"), lit("string", "1")),
        fields,
      ),
    ).toThrow("expression_numeric_required");
    expect(() =>
      compileRowExpression(
        call("to_integer", lit("decimal", "9007199254740991.0001")),
        [],
      ).evaluate({}),
    ).toThrow("data_cast_invalid");
    expect(() =>
      compileRowExpression(
        call("add", lit("number", 0.1), lit("decimal", "0.2")),
        [],
      ),
    ).toThrow("expression_explicit_numeric_cast_required");
  });
  it("checks currency compatibility per row rather than adding different currencies", () => {
    const f: DataField[] = [
      {
        id: "a",
        name: "A",
        type: "decimal",
        nullable: false,
        unit: "currency",
        currencyField: "ca",
      },
      {
        id: "b",
        name: "B",
        type: "decimal",
        nullable: false,
        unit: "currency",
        currencyField: "cb",
      },
      { id: "ca", name: "CA", type: "string", nullable: false },
      { id: "cb", name: "CB", type: "string", nullable: false },
    ];
    const sum = compileRowExpression(call("add", field("a"), field("b")), f);
    expect(
      sum.evaluate({ a: "1", b: "2", ca: "EUR", cb: "EUR" }),
    ).toMatchObject({ value: "3", currency: "EUR" });
    expect(() =>
      sum.evaluate({ a: "1", b: "2", ca: "EUR", cb: "USD" }),
    ).toThrow("expression_units_incompatible");
  });
  it("bounds expression work and extracts only own JSON properties", () => {
    const expression = compileRowExpression(
      call("add", lit("integer", 1), lit("integer", 2)),
      [],
    );
    expect(() => expression.evaluate({}, new ProcessingBudget(1))).toThrow(
      "processing_budget_exceeded",
    );
    const json = compileRowExpression(
      call("json_get", lit("json", { value: 2 }), lit("string", "value")),
      [],
    );
    expect(json.evaluate({}).value).toBe(2);
    expect(() =>
      compileRowExpression(
        call("json_get", lit("json", {}), lit("string", "__proto__")),
        [],
      ).evaluate({}),
    ).toThrow("expression_json_path_invalid");
  });
});
describe("reusable preparation graphs", () => {
  it("aligns appended columns by stable ID and fills missing fields with null", () => {
    const result = executePreparation(
      {
        version: 1,
        nodes: [
          { id: "a", type: "source", datasetId: "a" },
          { id: "b", type: "source", datasetId: "b" },
          { id: "combined", type: "append", inputs: ["a", "b"] },
        ],
        outputs: ["combined"],
      },
      new Map<string, DataTable>([
        [
          "a",
          {
            fields: [{ id: "a", name: "A", type: "string", nullable: false }],
            rows: [{ a: "one" }],
          },
        ],
        [
          "b",
          {
            fields: [{ id: "b", name: "B", type: "boolean", nullable: false }],
            rows: [{ b: true }],
          },
        ],
      ]),
    );
    expect(result.outputs.combined?.rows).toEqual([
      { a: "one", b: null },
      { a: null, b: true },
    ]);
    expect(result.outputs.combined?.fields.every((f) => f.nullable)).toBe(true);
  });
  it("preserves currency for calculations with a scalar on the left or a monetary literal", () => {
    const fields: DataField[] = [
      {
        id: "amount",
        name: "Amount",
        type: "decimal",
        nullable: false,
        unit: "currency",
        currencyField: "currency",
      },
      { id: "currency", name: "Currency", type: "string", nullable: false },
    ];
    const expression = call("add", lit("integer", 1), field("amount"));
    expect(
      compileRowExpression(expression, fields).evaluate({
        amount: "2",
        currency: "EUR",
      }),
    ).toMatchObject({ value: "3", unit: "currency", currency: "EUR" });
    const table = executePreparation(
      {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: "orders" },
          {
            id: "fee",
            type: "calculate",
            input: "source",
            fieldId: "fee",
            name: "Fee",
            expression: call(
              "add",
              {
                kind: "literal",
                type: "decimal",
                value: "1",
                unit: "currency",
                currency: "EUR",
              },
              {
                kind: "literal",
                type: "decimal",
                value: "2",
                unit: "currency",
                currency: "EUR",
              },
            ),
          },
        ],
        outputs: ["fee"],
      },
      sources,
    ).outputs.fee!;
    expect(table.fields.find((f) => f.id === "fee")?.currencyField).toBe(
      "fee.currency",
    );
    expect(table.rows[0]?.["fee.currency"]).toBe("EUR");
  });
  it("renames labels, calculates, filters and groups without modifying its source", () => {
    const before = JSON.stringify(orders);
    const result = run([
      {
        id: "rename",
        type: "rename",
        input: "source",
        names: { amount: "Income" },
      },
      {
        id: "calculated",
        type: "calculate",
        input: "rename",
        fieldId: "positive",
        name: "Positive",
        expression: call("gt", field("amount"), lit("decimal", "0")),
      },
      {
        id: "filtered",
        type: "filter",
        input: "calculated",
        expression: field("positive"),
      },
      {
        id: "grouped",
        type: "group",
        input: "filtered",
        keys: ["country"],
        aggregates: [
          { id: "total", name: "Total", op: "sum", fieldId: "amount" },
        ],
      },
    ]);
    expect(result.rows).toEqual([
      { country: "DE", total: "10.1" },
      { country: "FR", total: "2.25" },
    ]);
    expect(result.provenance).toEqual(orders.provenance);
    expect(result.expiresAt).toBe(orders.expiresAt);
    expect(JSON.stringify(orders)).toBe(before);
  });
  it("appends compatible sources and deduplicates exact normalized keys", () => {
    const result = run([
      // Two explicit source steps; one step cannot be appended to itself.
      { id: "again", type: "source", datasetId: "orders" },
      { id: "twice", type: "append", inputs: ["source", "again"] },
      {
        id: "dedup",
        type: "deduplicate",
        input: "twice",
        keys: ["country", "day"],
        keep: "first",
      },
    ]);
    expect(result.rows).toHaveLength(3);
  });
  it("rejects missing inputs, cycles and incompatible append schemas", () => {
    expect(() =>
      run([
        {
          id: "bad",
          type: "filter",
          input: "bad",
          expression: lit("boolean", true),
        },
      ]),
    ).toThrow("preparation_cycle");
    expect(() =>
      run([
        { id: "bad", type: "select", input: "missing", fields: ["amount"] },
      ]),
    ).toThrow("preparation_input_not_found");
    expect(() =>
      run([
        {
          id: "small",
          type: "cast",
          input: "source",
          fieldId: "amount",
          to: "string",
          onError: "reject",
        },
        { id: "bad", type: "append", inputs: ["small", "source"] },
      ]),
    ).toThrow("preparation_append_schema_mismatch");
  });
  it("joins a shared dimension without fanout and makes unmatched values explicit", () => {
    const dimension: DataTable = {
      fields: [
        { id: "code", name: "Code", type: "string", nullable: false },
        { id: "name", name: "Name", type: "string", nullable: false },
      ],
      rows: [{ code: "DE", name: "Germany" }],
    };
    const graph: PreparationGraph = {
      version: 1,
      nodes: [
        { id: "orders", type: "source", datasetId: "orders" },
        { id: "countries", type: "source", datasetId: "countries" },
        {
          id: "joined",
          type: "join",
          left: "orders",
          right: "countries",
          keys: [{ left: "country", right: "code" }],
          mode: "left",
          cardinality: "many_to_one",
          rightPrefix: "country.",
        },
      ],
      outputs: ["joined"],
    };
    const joined = executePreparation(
      graph,
      new Map([...sources, ["countries", dimension]]),
    ).outputs.joined!;
    expect(joined.rows).toHaveLength(3);
    expect(joined.rows[0]?.["country.name"]).toBe("Germany");
    expect(joined.rows[2]?.["country.name"]).toBeNull();
    expect(() =>
      executePreparation(
        graph,
        new Map([
          ...sources,
          [
            "countries",
            { ...dimension, rows: [...dimension.rows, ...dimension.rows] },
          ],
        ]),
      ),
    ).toThrow("preparation_join_cardinality_violation");
  });
  it("reports each cast step's own rejected rows with up to 5 examples (#1182)", () => {
    const long = "y".repeat(200);
    const table: DataTable = {
      fields: [
        { id: "count", name: "Count", type: "string", nullable: true },
        { id: "day", name: "Day", type: "string", nullable: true },
      ],
      rows: ["1", "n/a", "x", "n/a", long, "2", "a", "b", "c"].map(
        (count, index) => ({
          count,
          day: index < 2 ? "soon" : "2026-11-01",
        }),
      ),
    };
    const graph: PreparationGraph = {
      version: 1,
      nodes: [
        { id: "source", type: "source", datasetId: "counts" },
        {
          id: "count",
          type: "cast",
          input: "source",
          fieldId: "count",
          to: "integer",
          onError: "null",
        },
        {
          id: "day",
          type: "cast",
          input: "count",
          fieldId: "day",
          to: "date",
          onError: "null",
        },
      ],
      outputs: ["day"],
    };
    const result = executePreparation(graph, new Map([["counts", table]]));
    expect(result.rejectedBySteps).toEqual({
      // Seven rows, five different texts kept, the long one cut.
      count: {
        rows: 7,
        examples: ["n/a", "x", "y".repeat(119) + "…", "a", "b"],
      },
      day: { rows: 2, examples: ["soon"] },
    });
    expect(result.rejectedRows).toBe(9);
  });
  it("keeps a rejected example within 120 UTF-16 units, never splitting a pair (#1182)", () => {
    const emoji = "😀".repeat(70); // 70 code points, 140 UTF-16 units
    const bmp = "é".repeat(120); // exactly 120 units: kept whole
    const table: DataTable = {
      fields: [{ id: "count", name: "Count", type: "string", nullable: true }],
      rows: [{ count: emoji }, { count: bmp }],
    };
    const graph: PreparationGraph = {
      version: 1,
      nodes: [
        { id: "source", type: "source", datasetId: "counts" },
        {
          id: "count",
          type: "cast",
          input: "source",
          fieldId: "count",
          to: "integer",
          onError: "null",
        },
      ],
      outputs: ["count"],
    };
    const [cut, whole] = executePreparation(graph, new Map([["counts", table]]))
      .rejectedBySteps.count!.examples;
    expect(cut).toBe("😀".repeat(59) + "…");
    expect(cut!.length).toBeLessThanOrEqual(120);
    expect(whole).toBe(bmp);
  });
  it("does not let ignore-cast-errors bypass the execution budget", () => {
    const graph: PreparationGraph = {
      version: 1,
      nodes: [
        { id: "source", type: "source", datasetId: "orders" },
        {
          id: "cast",
          type: "cast",
          input: "source",
          fieldId: "country",
          to: "integer",
          onError: "null",
        },
      ],
      outputs: ["cast"],
    };
    const result = executePreparation(graph, sources);
    expect(result.rejectedRows).toBe(3);
    expect(result.outputs.cast!.rows[0]?.country).toBeNull();
    expect(() =>
      executePreparation(graph, sources, new ProcessingBudget(20)),
    ).toThrow("processing_budget_exceeded");
  });
});
describe("aggregate semantics", () => {
  it("offers exactly the columns each aggregate can read (#631)", () => {
    const types = [
      "string",
      "boolean",
      "integer",
      "number",
      "decimal",
      "date",
      "timestamp",
      "json",
    ] as const;
    const ops: AggregateOperation[] = [
      "sum",
      "count",
      "distinct_count",
      "avg",
      "min",
      "max",
      "last",
      "any",
      "all",
    ];
    const table: DataTable = {
      fields: [
        ...types.map((type) => ({
          id: type,
          name: type,
          type,
          nullable: true,
        })),
        { id: "at", name: "At", type: "date", nullable: true },
      ],
      rows: [],
    };
    for (const op of ops)
      for (const type of types) {
        let runs = true;
        try {
          aggregateData(table, {
            id: "a",
            name: "A",
            op,
            fieldId: type,
            ...(op === "last" ? { orderBy: "at" } : {}),
          });
        } catch {
          runs = false;
        }
        expect([op, type, aggregateAcceptsField(op, type)]).toEqual([
          op,
          type,
          runs,
        ]);
      }
    expect(aggregateAcceptsField("sum", "string")).toBe(false);
    expect(aggregateAcceptsField("avg", "integer")).toBe(true);
    expect(aggregateAcceptsField("count", "string")).toBe(true);
  });
  it("distinguishes no data from zero and computes exact integer sums", () => {
    expect(
      aggregateData(
        { ...orders, rows: [] },
        { id: "sum", name: "Sum", op: "sum", fieldId: "amount" },
      ).value,
    ).toBeNull();
    expect(
      aggregateData(
        { ...orders, rows: [] },
        { id: "count", name: "Count", op: "count" },
      ).value,
    ).toBe(0);
    const table: DataTable = {
      fields: [{ id: "n", name: "N", type: "integer", nullable: false }],
      rows: [{ n: Number.MAX_SAFE_INTEGER }, { n: 1 }],
    };
    expect(
      aggregateData(table, { id: "sum", name: "Sum", op: "sum", fieldId: "n" })
        .value,
    ).toBe("9007199254740992");
  });
  it("rejects mixed currency totals while permitting counts", () => {
    const table: DataTable = {
      fields: [
        {
          id: "amount",
          name: "Amount",
          type: "decimal",
          nullable: false,
          unit: "currency",
          currencyField: "currency",
        },
        { id: "currency", name: "Currency", type: "string", nullable: false },
      ],
      rows: [
        { amount: "1", currency: "EUR" },
        { amount: "2", currency: "USD" },
      ],
    };
    expect(() =>
      aggregateData(table, {
        id: "sum",
        name: "Sum",
        op: "sum",
        fieldId: "amount",
      }),
    ).toThrow("aggregate_currency_mixed");
    expect(
      aggregateData(table, {
        id: "count",
        name: "Count",
        op: "count",
        fieldId: "amount",
      }).value,
    ).toBe(2);
  });
  it("requires time ordering for latest snapshots and rejects ambiguous ties", () => {
    expect(
      aggregateData(orders, {
        id: "latest",
        name: "Latest",
        op: "last",
        fieldId: "amount",
        orderBy: "day",
      }).value,
    ).toBe("2.25");
    expect(() =>
      aggregateData(orders, {
        id: "latest",
        name: "Latest",
        op: "last",
        fieldId: "amount",
      }),
    ).toThrow("aggregate_order_required");
    expect(() =>
      aggregateData(
        {
          ...orders,
          rows: [orders.rows[0]!, { ...orders.rows[0], amount: "99" }],
        },
        {
          id: "latest",
          name: "Latest",
          op: "last",
          fieldId: "amount",
          orderBy: "day",
        },
      ),
    ).toThrow("aggregate_latest_ambiguous");
  });
});

describe("typed list membership", () => {
  it("compares exact decimals and preserves null membership semantics", () => {
    const make = (value: unknown) =>
      compileRowExpression(
        call("in", field("amount"), lit("json", value)),
        fields,
      );
    expect(
      make(["9007199254740993.1"]).evaluate({ amount: "9007199254740993.10" })
        .value,
    ).toBe(true);
    expect(make(["1", null]).evaluate({ amount: "2" }).value).toBeNull();
    expect(make(["1"]).evaluate({ amount: null }).value).toBeNull();
    expect(() => make([1]).evaluate({ amount: "1" })).toThrow(
      "decimal_invalid",
    );
    expect(() => make({ one: "1" }).evaluate({ amount: "1" })).toThrow(
      "expression_list_required",
    );
  });
});

it("requires exact decimal or integer monetary literals", () => {
  expect(() =>
    compileRowExpression(
      {
        kind: "literal",
        type: "number",
        value: 0.1,
        unit: "currency",
        currency: "EUR",
      },
      [],
    ),
  ).toThrow("expression_monetary_float_unsupported");
  expect(
    compileRowExpression(
      {
        kind: "literal",
        type: "decimal",
        value: "0.1",
        unit: "currency",
        currency: "EUR",
      },
      [],
    ).evaluate({}).value,
  ).toBe("0.1");
});
describe("step attribution", () => {
  const source = { id: "source", type: "source", datasetId: "orders" } as const;
  const broken = {
    id: "calc",
    type: "calculate",
    input: "source",
    fieldId: "net",
    name: "Net",
    expression: call("add", field("missing"), lit("integer", 1)),
  } as const;
  const failure = (graph: PreparationGraph) => {
    try {
      executePreparation(graph, sources);
    } catch (error) {
      return error as DataProcessingError;
    }
    throw new Error("expected a failure");
  };
  const where = (e: DataProcessingError) => [e.code, e.fieldId, e.nodeId];
  it("names the step and column whose work failed", () => {
    expect(
      where(
        failure({ version: 1, nodes: [source, broken], outputs: ["calc"] }),
      ),
    ).toEqual(["expression_field_not_found", "missing", "calc"]);
  });
  it("names a type change that fails on a value (#643)", () => {
    const cast: PreparationNode = {
      id: "cast-country",
      type: "cast",
      input: "source",
      fieldId: "country",
      to: "decimal",
      onError: "reject",
    };
    expect(
      where(
        failure({
          version: 1,
          nodes: [source, cast],
          outputs: ["cast-country"],
        }),
      ),
    ).toEqual(["decimal_invalid", "country", "cast-country"]);
  });
  it("names the column of a comparison with the wrong type (#629)", () => {
    const filter: PreparationNode = {
      id: "only",
      type: "filter",
      input: "source",
      expression: call("gt", field("country"), lit("integer", 0)),
    };
    expect(
      where(
        failure({ version: 1, nodes: [source, filter], outputs: ["only"] }),
      ),
    ).toEqual(["expression_numeric_required", "country", "only"]);
    // The non-numeric column, not the first one.
    expect(() =>
      compileRowExpression(
        call("add", field("amount"), field("country")),
        fields,
      ),
    ).toThrow("expression_numeric_required: country");
    // No column operand: nothing to name.
    expect(() =>
      compileRowExpression(
        call("add", lit("string", "x"), lit("integer", 1)),
        fields,
      ),
    ).toThrow(/^expression_numeric_required$/);
  });
  it("never names a valid column for another operand's type error (#652)", () => {
    const failing = (
      expression: Parameters<typeof compileRowExpression>[0],
    ) => {
      try {
        compileRowExpression(expression, fields);
      } catch (error) {
        return [
          (error as DataProcessingError).code,
          (error as DataProcessingError).fieldId,
        ];
      }
      throw new Error("expected a failure");
    };
    // The number column is fine; the other operand is not a column.
    expect(
      failing(call("add", field("amount"), call("upper", field("country")))),
    ).toEqual(["expression_numeric_required", undefined]);
    expect(failing(call("gt", field("amount"), lit("string", "abc")))).toEqual([
      "expression_numeric_required",
      undefined,
    ]);
    // A required type names the operand that has the wrong one.
    expect(failing(call("and", field("paid"), field("country")))).toEqual([
      "expression_type_mismatch",
      "country",
    ]);
    expect(failing(call("round", field("amount"), field("country")))).toEqual([
      "expression_type_mismatch",
      "country",
    ]);
    expect(failing(call("concat", field("country"), field("amount")))).toEqual([
      "expression_type_mismatch",
      "amount",
    ]);
    // Branches that do not match: not the condition, and no guess.
    expect(
      failing(call("if", field("paid"), field("amount"), field("country"))),
    ).toEqual(["expression_numeric_required", undefined]);
    // A condition that is not true / false is named, as a required type.
    expect(
      failing(call("if", field("country"), field("amount"), field("amount"))),
    ).toEqual(["expression_type_mismatch", "country"]);
    expect(
      failing(call("coalesce", field("amount"), field("country")))[1],
    ).toBeUndefined();
  });
  it("keeps the innermost step when later steps consume the failure", () => {
    const kept = {
      id: "kept",
      type: "filter",
      input: "calc",
      expression: lit("boolean", true),
    } as const;
    expect(
      failure({ version: 1, nodes: [source, broken, kept], outputs: ["kept"] })
        .nodeId,
    ).toBe("calc");
  });
  it("attributes a missing input to the step that refers to it", () => {
    const append: PreparationNode = {
      id: "both",
      type: "append",
      inputs: ["source", "ghost"],
    };
    expect(
      where(
        failure({ version: 1, nodes: [source, append], outputs: ["both"] }),
      ),
    ).toEqual(["preparation_input_not_found", undefined, "both"]);
  });
  it("names a duplicated step and a source whose dataset is missing", () => {
    expect(
      failure({ version: 1, nodes: [source, source], outputs: ["source"] })
        .nodeId,
    ).toBe("source");
    expect(
      where(
        failure({
          version: 1,
          nodes: [{ ...source, datasetId: "nowhere" }],
          outputs: ["source"],
        }),
      ),
    ).toEqual(["preparation_source_not_found", undefined, "source"]);
  });
  it("leaves graph-level failures without a step", () => {
    const error = failure({ version: 1, nodes: [source], outputs: [] });
    expect(error.code).toBe("preparation_graph_invalid");
    expect(error.nodeId).toBeUndefined();
  });
  it("leaves the whole-graph operation budget without a step", () => {
    let error: unknown;
    try {
      executePreparation(
        { version: 1, nodes: [source, broken], outputs: ["calc"] },
        sources,
        new ProcessingBudget(3),
      );
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(DataProcessingError);
    expect(where(error as DataProcessingError)).toEqual([
      "processing_budget_exceeded",
      undefined,
      undefined,
    ]);
    const budget = new DataProcessingError("processing_budget_exceeded");
    expect(attributeDataError(budget, "calc")).toBe(budget);
  });
  it("never re-attributes an already attributed error or foreign errors", () => {
    const deep = new DataProcessingError("x", undefined, "inner");
    expect(attributeDataError(deep, "outer")).toBe(deep);
    const other = new Error("x");
    expect(attributeDataError(other, "outer")).toBe(other);
    expect(
      (
        attributeDataError(
          new DataProcessingError("x", "f"),
          "outer",
        ) as DataProcessingError
      ).nodeId,
    ).toBe("outer");
  });
});
