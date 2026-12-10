import { describe, expect, it } from "vitest";
import type {
  DataExpression,
  DataField,
  VisualComparison,
  VisualOperand,
} from "@netrics/domain";
import { builderChoices } from "@/lib/builder-choices";

import {
  comparisonRowView,
  editedFixedValue,
  emptyComparison,
  emptyLiteral,
  fixedValueView,
  listItemType,
  listItemsText,
  listLiteral,
  literalInputMode,
  literalInputType,
  literalTextInvalid,
  literalTypeOptions,
  newOperand,
  offersCurrency,
  roundDigits,
  switchCalculationKind,
  valueView,
  withDefaultRight,
  withOperation,
  wrapOf,
} from "./builder-logic";

// The builders' shared logic (legacy Studio builders and the Data area's).
// The cases follow what expression-editor.test and the fields/ tests show
// through the markup, here without it.

const fields: DataField[] = [
  { id: "country", name: "Country", type: "string", nullable: true },
  {
    id: "amount",
    name: "Amount",
    type: "decimal",
    nullable: true,
    unit: "currency",
  },
  { id: "day", name: "Day", type: "date", nullable: true },
  { id: "paid", name: "Paid", type: "boolean", nullable: true },
  { id: "n", name: "N", type: "number", nullable: true },
  { id: "units", name: "Units", type: "integer", nullable: true },
];
const choices = builderChoices(fields);
const row = (patch: Partial<VisualComparison>): VisualComparison => ({
  ...emptyComparison(),
  ...patch,
});
const column = (fieldId: string): VisualOperand => ({ kind: "field", fieldId });

describe("empty parts", () => {
  it("starts a switch false and any other literal empty", () => {
    expect(emptyLiteral("boolean").value).toBe(false);
    expect(emptyLiteral("decimal").value).toBeNull();
    expect(emptyComparison()).toEqual({
      kind: "comparison",
      fieldId: "",
      operator: "eq",
      negated: false,
    });
  });
});

describe("comparison rows", () => {
  it("reads a missing column's list type from its items", () => {
    expect(listItemType({ kind: "literal", type: "json", value: [1, 2] })).toBe(
      "number",
    );
    expect(listItemType({ kind: "literal", type: "json", value: [true] })).toBe(
      "boolean",
    );
    expect(listItemType(undefined)).toBe("string");
  });

  it("starts a yes/no comparison at false, not empty", () => {
    expect(withDefaultRight(row({ fieldId: "paid" }), choices).right).toEqual({
      kind: "literal",
      literal: emptyLiteral("boolean"),
    });
    // Not for "is empty", "is one of" or other columns.
    expect(
      withDefaultRight(row({ fieldId: "paid", operator: "is_null" }), choices)
        .right,
    ).toBeUndefined();
    expect(
      withDefaultRight(row({ fieldId: "country" }), choices).right,
    ).toBeUndefined();
  });

  it("offers checker-approved operators, the stored one first if it is not", () => {
    const day = comparisonRowView(
      row({ fieldId: "day", operator: "gte" }),
      choices,
      undefined,
      "en",
    );
    expect(day.operators).toContain("gte");
    expect(day.operators).not.toContain("contains");
    const stored = comparisonRowView(
      row({ fieldId: "day", operator: "contains" }),
      choices,
      undefined,
      "en",
    );
    expect(stored.operators[0]).toBe("contains");
  });

  it("shows a stored integer in a decimal column as the column's type, and keeps it while typed", () => {
    const stored = row({
      fieldId: "amount",
      operator: "gt",
      right: {
        kind: "literal",
        literal: { kind: "literal", type: "integer", value: 0 },
      },
    });
    const first = comparisonRowView(stored, choices, undefined, "en");
    expect(first.literalType).toBe("decimal");
    // The same row again keeps its latched type.
    expect(
      comparisonRowView(stored, choices, first.display, "en").display,
    ).toBe(first.display);
  });

  it("lists items by the column's type, and a missing column by its items", () => {
    expect(
      comparisonRowView(
        row({ fieldId: "units", operator: "in" }),
        choices,
        undefined,
        "en",
      ).literalType,
    ).toBe("integer");
    expect(
      comparisonRowView(
        row({
          fieldId: "gone",
          operator: "in",
          right: {
            kind: "literal",
            literal: { kind: "literal", type: "json", value: [2] },
          },
        }),
        choices,
        undefined,
        "en",
      ).literalType,
    ).toBe("number");
  });
});

describe("calculations", () => {
  it("types a new fixed value like its partner, or as typed next to nothing", () => {
    expect(newOperand("field", null, choices)).toEqual(column(""));
    const nextToNumber = newOperand("literal", column("n"), choices);
    expect(nextToNumber).toMatchObject({
      kind: "literal",
      typed: true,
      literal: { type: "number" },
    });
    const alone = newOperand("literal", null, choices) as VisualOperand & {
      kind: "literal";
    };
    expect(alone.literal.type).toBe("decimal");
    const view = fixedValueView(alone, null, choices);
    expect(view).toEqual({
      mode: "typed",
      inputType: "decimal",
      shownType: "decimal",
    });
    // A whole number typed as typed becomes an integer.
    expect(
      editedFixedValue(alone, view.mode, {
        kind: "literal",
        type: "decimal",
        value: "3",
      }),
    ).toEqual({
      kind: "literal",
      literal: { kind: "literal", type: "integer", value: 3 },
      typed: true,
    });
  });

  it("keeps a stored type among the choices", () => {
    expect(literalTypeOptions("json")[0]).toBe("json");
    expect(literalTypeOptions("decimal")).not.toContain("json");
  });

  it("offers a currency for a decimal when money is around", () => {
    expect(offersCurrency("decimal", emptyLiteral("decimal"), choices)).toBe(
      true,
    );
    expect(offersCurrency("integer", emptyLiteral("integer"), choices)).toBe(
      false,
    );
  });

  it("adds and drops an operation, keeping the left operand", () => {
    const left = column("amount");
    const value = withOperation(left, null, "add");
    expect(value).toEqual({
      kind: "arithmetic",
      operator: "add",
      left,
      right: column(""),
    });
    expect(withOperation(left, column("n"), "")).toBe(left);
    const view = valueView(value, null, "value", choices);
    expect(view.left).toBe(left);
    expect(view.operator).toBe("add");
    expect(view.operators).toContain("add");
  });

  it("reads the result's wrap and its digits", () => {
    expect(wrapOf("round")).toEqual({ fn: "round", digits: 0 });
    expect(wrapOf("abs")).toEqual({ fn: "abs" });
    expect(wrapOf("coalesce")).toEqual({
      fn: "coalesce",
      fallback: column(""),
    });
    expect(wrapOf("none")).toBeUndefined();
    expect(roundDigits("2")).toBe(2);
    for (const text of ["", "-1", "19", "1.5", "x"])
      expect(roundDigits(text)).toBeNaN();
  });

  it("switches the kind, keeping the value and the condition", () => {
    const value = column("amount");
    const asIf = switchCalculationKind({ kind: "value", value }, "if");
    expect(asIf).toMatchObject({ kind: "if", then: value, else: column("") });
    const back = switchCalculationKind(asIf, "value");
    expect(back).toEqual({ kind: "value", value });
    const asBoolean = switchCalculationKind(asIf, "boolean");
    expect(asBoolean).toEqual({
      kind: "boolean",
      condition: (asIf as { condition: unknown }).condition,
    });
  });
});

describe("literal inputs", () => {
  it("picks the input and keyboard for a type", () => {
    expect(literalInputType("date")).toBe("date");
    expect(literalInputType("timestamp")).toBe("datetime-local");
    expect(literalInputType("decimal")).toBe("text");
    expect(literalInputMode("integer")).toBe("numeric");
    expect(literalInputMode("number")).toBe("decimal");
    expect(literalInputMode("string")).toBeUndefined();
  });

  it("flags text that does not read as its type, in the reader's language", () => {
    expect(literalTextInvalid("decimal", "1,5", "de")).toBe(false);
    expect(literalTextInvalid("decimal", "12x", "en")).toBe(true);
    expect(literalTextInvalid("decimal", "", "en")).toBe(false);
    expect(literalTextInvalid("boolean", "maybe", "en")).toBe(false);
  });

  it("turns list items into text and back", () => {
    const list: DataExpression & { kind: "literal" } = {
      kind: "literal",
      type: "json",
      value: ["DE", "AT"],
    };
    expect(listItemsText(list, "string", "en")).toEqual(["DE", "AT"]);
    expect(listItemsText(undefined, "string", "en")).toEqual([""]);
    expect(listLiteral("string", ["DE", "AT"], "en")).toMatchObject({
      value: ["DE", "AT"],
    });
    expect(listLiteral("integer", ["x"], "en")).toEqual({
      kind: "literal",
      type: "json",
      value: null,
    });
  });
});
