/*
 * The pure logic of the visual expression builder, shared by the legacy
 * builders (components/data/{condition,calculation}-builder.tsx,
 * literal-field.tsx: the Studio's ExpressionEditor) and the Data area's
 * (components/data/fields/*), so both save the same expression for the
 * same input. Only the markup differs between them.
 */
import { useState } from "react";
import {
  reconcileComparison,
  type DataField,
  type DataLiteral,
  type DataType,
  type Locale,
  type VisualArithmeticOperator,
  type VisualCalculation,
  type VisualComparison,
  type VisualComparisonOperator,
  type VisualCondition,
  type VisualOperand,
  type VisualValue,
  type VisualWrap,
} from "@netrics/domain";
import type { BuilderChoices } from "@/lib/builder-choices";
import {
  fixedValueMode,
  listFromInput,
  literalFromInput,
  literalInputText,
  rowDisplayType,
  typedNumericLiteral,
  type FixedValueMode,
} from "@/lib/literal-input";

/** What the builder's fields are called: columns or measures. */
export type BuilderNoun = "column" | "measure";

/** A literal not filled in yet: `fromVisual` reads it as incomplete. */
export function emptyLiteral(type: DataType): DataLiteral {
  return {
    kind: "literal",
    type,
    value: type === "boolean" ? false : null,
  };
}

export function emptyComparison(): VisualComparison {
  return { kind: "comparison", fieldId: "", operator: "eq", negated: false };
}

export const emptyField = (): VisualOperand => ({ kind: "field", fieldId: "" });

export const emptyCondition = (): VisualCondition => ({
  kind: "condition",
  join: "and",
  items: [emptyComparison()],
});

/** The item type of a list literal whose column is missing: read from its items. */
export function listItemType(literal: DataLiteral | undefined): DataType {
  const first: unknown = Array.isArray(literal?.value)
    ? (literal.value as unknown[])[0]
    : undefined;
  return typeof first === "number"
    ? "number"
    : typeof first === "boolean"
      ? "boolean"
      : "string";
}

/** A boolean value starts as false (shown by the switch) rather than empty. */
export function withDefaultRight(
  row: VisualComparison,
  choices: BuilderChoices,
): VisualComparison {
  const field = choices.field(row.fieldId);
  if (
    row.right ||
    !field ||
    field.type !== "boolean" ||
    row.operator === "is_null" ||
    row.operator === "in"
  )
    return row;
  return {
    ...row,
    right: { kind: "literal", literal: emptyLiteral("boolean") },
  };
}

/** A row after a change of its column or operator: reconciled, with a default value. */
export function reconciledRow(
  row: VisualComparison,
  choices: BuilderChoices,
): VisualComparison {
  return withDefaultRight(reconcileComparison(row, choices.fields), choices);
}

/** The input type a row decided when it opened (kept while typing). */
export type RowDisplay = { key: string; type: DataType } | undefined;

/**
 * What a comparison row shows: its column, the operators offered (the
 * stored one first if no longer offered), the other columns it may be
 * compared with, its literal and the literal's input type. `display` is
 * the row's latched input type; the caller keeps `display` in state.
 */
export function comparisonRowView(
  row: VisualComparison,
  choices: BuilderChoices,
  previous: RowDisplay,
  locale: Locale,
) {
  const field = choices.field(row.fieldId);
  const offered = field ? choices.operators(field) : [];
  const operators: VisualComparisonOperator[] = offered.includes(row.operator)
    ? offered
    : [row.operator, ...offered];
  const rightFields =
    field && row.operator !== "in" && row.operator !== "is_null"
      ? choices.rightFields(field, row.operator)
      : [];
  const right = row.right;
  const literal = right?.kind === "literal" ? right.literal : undefined;
  // Decided when the row opens (or its column or operator changes), then
  // kept while the value is typed.
  const displayKey = [
    row.fieldId,
    row.operator,
    right?.kind ?? "",
    literal ? "literal" : "",
  ].join("\u0000");
  const display = field
    ? rowDisplayType(previous, field.type, literal, locale, displayKey)
    : undefined;
  const literalType: DataType | null = field
    ? field.type === "json"
      ? null
      : row.operator === "in"
        ? field.type
        : display!.type
    : row.operator === "in"
      ? listItemType(literal)
      : (literal?.type ?? null);
  return {
    field,
    operators,
    rightFields,
    right,
    literal,
    display,
    literalType,
    offerColumn: rightFields.length > 0 || right?.kind === "field",
  };
}

/** The types a fixed value can take. */
export const LITERAL_TYPES: readonly DataType[] = [
  "decimal",
  "integer",
  "number",
  "string",
  "boolean",
  "date",
  "timestamp",
];

/** The type choices for a fixed value shown as `shown` (kept if not offered). */
export function literalTypeOptions(shown: DataType): readonly DataType[] {
  return LITERAL_TYPES.includes(shown)
    ? LITERAL_TYPES
    : [shown, ...LITERAL_TYPES];
}

/** The type of an operand, when the builder knows it. */
export function operandType(
  operand: VisualOperand | null,
  choices: BuilderChoices,
): DataType | undefined {
  return operand?.kind === "field"
    ? choices.field(operand.fieldId)?.type
    : operand?.kind === "literal"
      ? operand.literal.type
      : undefined;
}

/**
 * How a fixed value reads and shows its type. A value opened with the
 * builder keeps its type; one added here follows its neighbour or its
 * text until a type is picked (#630). The mark lives on the operand, so
 * it survives switching views or the calculation kind.
 */
export function fixedValueView(
  operand: VisualOperand,
  partner: VisualOperand | null,
  choices: BuilderChoices,
): {
  mode: FixedValueMode | null;
  inputType: DataType | null;
  shownType: DataType | null;
} {
  const mode =
    operand.kind === "literal" && operand.typed
      ? fixedValueMode(operandType(partner, choices))
      : null;
  const inputType =
    operand.kind !== "literal"
      ? null
      : mode === null
        ? operand.literal.type
        : mode === "typed"
          ? "decimal"
          : mode;
  // Before anything is typed, the type shown is the one the input reads.
  const shownType =
    operand.kind !== "literal"
      ? null
      : mode !== null && operand.literal.value === null
        ? inputType!
        : operand.literal.type;
  return { mode, inputType, shownType };
}

/** A new operand of `kind`: an empty column, or a fixed value typed like its partner. */
export function newOperand(
  kind: string,
  partner: VisualOperand | null,
  choices: BuilderChoices,
): VisualOperand {
  const next = fixedValueMode(operandType(partner, choices));
  return kind === "field"
    ? emptyField()
    : {
        kind: "literal",
        literal: emptyLiteral(next === "typed" ? "decimal" : next),
        typed: true,
      };
}

/** A fixed value after its literal was edited, keeping its typing mark. */
export function editedFixedValue(
  operand: VisualOperand & { kind: "literal" },
  mode: FixedValueMode | null,
  literal: DataLiteral,
): VisualOperand {
  return {
    kind: "literal",
    literal: mode === "typed" ? typedNumericLiteral(literal) : literal,
    ...(operand.typed ? { typed: true as const } : {}),
  };
}

/** Whether a fixed value of `inputType` offers a currency code. */
export function offersCurrency(
  inputType: DataType | null,
  literal: DataLiteral,
  choices: BuilderChoices,
): boolean {
  return (
    inputType === "decimal" &&
    (literal.currency !== undefined ||
      choices.fields.some((field) => field.unit === "currency"))
  );
}

/**
 * What a value editor shows: its operands, the arithmetic offered (the
 * stored one first if no longer offered) and the columns the left
 * operand may take.
 */
export function valueView(
  value: VisualValue,
  partner: VisualOperand | null,
  role: "value" | "branch",
  choices: BuilderChoices,
) {
  const left = value.kind === "arithmetic" ? value.left : value;
  const right = value.kind === "arithmetic" ? value.right : null;
  const offered = choices.arithmetic(left, right ?? emptyField());
  const operator = value.kind === "arithmetic" ? value.operator : "";
  const operators: VisualArithmeticOperator[] =
    operator && !offered.includes(operator) ? [operator, ...offered] : offered;
  const leftFields: readonly DataField[] = right
    ? choices.operandFields(right, "arithmetic")
    : role === "branch"
      ? choices.operandFields(partner, "branch")
      : choices.fields;
  return { left, right, operator, operators, leftFields };
}

/** The value after choosing an operation ("" for none). */
export function withOperation(
  left: VisualOperand,
  right: VisualOperand | null,
  next: VisualArithmeticOperator | "",
): VisualValue {
  return next === ""
    ? left
    : {
        kind: "arithmetic",
        operator: next,
        left,
        right: right ?? emptyField(),
      };
}

export const asOperand = (value: VisualValue): VisualOperand | null =>
  value.kind === "arithmetic" ? null : value;

/** The wrap a result choice gives ("none" and unknown: none). */
export function wrapOf(fn: string): VisualWrap | undefined {
  return fn === "round"
    ? { fn: "round", digits: 0 }
    : fn === "abs"
      ? { fn: "abs" }
      : fn === "coalesce"
        ? { fn: "coalesce", fallback: emptyField() }
        : undefined;
}

/** Rounding digits from the input's text: 0 to 18, else NaN (flagged). */
export function roundDigits(text: string): number {
  const digits = Number(text);
  return text !== "" && Number.isInteger(digits) && digits >= 0 && digits <= 18
    ? digits
    : Number.NaN;
}

/** A calculation switched to `kind`, keeping its value and condition. */
export function switchCalculationKind(
  model: VisualCalculation,
  kind: VisualCalculation["kind"],
): VisualCalculation {
  const value: VisualValue =
    model.kind === "value"
      ? model.value
      : model.kind === "if"
        ? model.then
        : emptyField();
  const condition = model.kind === "value" ? emptyCondition() : model.condition;
  return kind === "value"
    ? { kind, value }
    : kind === "if"
      ? { kind, condition, then: value, else: emptyField() }
      : { kind, condition };
}

/** The HTML input type of a literal's input. */
export const literalInputType = (type: DataType) =>
  type === "date" ? "date" : type === "timestamp" ? "datetime-local" : "text";

/** The virtual keyboard of a literal's input. */
export const literalInputMode = (type: DataType) =>
  type === "integer"
    ? "numeric"
    : type === "number" || type === "decimal"
      ? "decimal"
      : undefined;

/** Whether typed text does not read as `type` (a switch always does). */
export function literalTextInvalid(
  type: DataType,
  text: string,
  locale: Locale,
): boolean {
  return (
    text !== "" &&
    type !== "boolean" &&
    literalFromInput(type, text, locale) === null
  );
}

/** The items of a list literal as input texts (one empty item for none). */
export function listItemsText(
  literal: DataLiteral | undefined,
  type: DataType,
  locale: Locale,
): string[] {
  return literal && Array.isArray(literal.value)
    ? literal.value.map((item) =>
        literalInputText(
          { kind: "literal", type, value: item as unknown },
          locale,
        ),
      )
    : [""];
}

/** The list literal of typed items; unreadable: an empty list. */
export function listLiteral(
  type: DataType,
  items: string[],
  locale: Locale,
): DataLiteral {
  return (
    listFromInput(type, items, locale) ?? {
      kind: "literal" as const,
      type: "json" as const,
      value: null,
    }
  );
}

/**
 * Local input text that follows the literal: when the literal changes from
 * outside (another column, a reset), the text is read from it again.
 */
export function useLiteralText<T>(
  literal: T,
  text: (literal: T) => string[],
): [string[], (next: string[], emitted: T) => void] {
  const [state, setState] = useState(() => ({
    literal,
    text: text(literal),
  }));
  let current = state;
  if (state.literal !== literal) {
    current = { literal, text: text(literal) };
    setState(current);
  }
  return [
    current.text,
    (next, emitted) => setState({ literal: emitted, text: next }),
  ];
}
