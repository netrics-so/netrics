"use client";
import {
  VISUAL_ARITHMETIC,
  type DataField,
  type DataType,
  type VisualArithmeticOperator,
  type VisualCalculation,
  type VisualCondition,
  type VisualOperand,
  type VisualValue,
  type VisualWrap,
} from "@netrics/domain";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import type { BuilderChoices } from "@/lib/builder-choices";
import { useT } from "@/lib/i18n/client";
import { fixedValueMode, typedNumericLiteral } from "@/lib/literal-input";
import {
  BuilderRow,
  ConditionBuilder,
  emptyComparison,
  fieldOptions,
  type BuilderNoun,
} from "./condition-builder";
import { emptyLiteral, LiteralField } from "./literal-field";

const LITERAL_TYPES: readonly DataType[] = [
  "decimal",
  "integer",
  "number",
  "string",
  "boolean",
  "date",
  "timestamp",
];
/** A Select value for "no operation" (never ""). */
const NO_OPERATION = "none";
const emptyField = (): VisualOperand => ({ kind: "field", fieldId: "" });
const emptyCondition = (): VisualCondition => ({
  kind: "condition",
  join: "and",
  items: [emptyComparison()],
});

/** The type of an operand, when the builder knows it. */
function operandType(
  operand: VisualOperand | null,
  choices: BuilderChoices,
): DataType | undefined {
  return operand?.kind === "field"
    ? choices.field(operand.fieldId)?.type
    : operand?.kind === "literal"
      ? operand.literal.type
      : undefined;
}

/** One operand: a column (from the offered ones) or a typed value. */
function OperandField({
  label,
  operand,
  partner,
  fields,
  choices,
  noun,
  invalidFieldId,
  onChange,
}: {
  label: string;
  operand: VisualOperand;
  /** The value next to this one, whose type a new fixed value follows. */
  partner: VisualOperand | null;
  fields: readonly DataField[];
  choices: BuilderChoices;
  noun: BuilderNoun;
  invalidFieldId?: string;
  onChange: (operand: VisualOperand) => void;
}) {
  const t = useT("data");
  // A value opened with the builder keeps its type; one added here follows
  // its neighbour or its text until a type is picked (#630). The mark lives
  // on the operand, so it survives switching views or the calculation kind.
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
  return (
    <BuilderRow label={label} nested>
      <div className="grid min-w-0 gap-3 phone:grid-cols-2">
        <Field label={t("builder.source")}>
          <Select
            value={operand.kind}
            options={[
              { value: "field", label: t(`builder.${noun}`) },
              { value: "literal", label: t("builder.fixedValue") },
            ]}
            onValueChange={(kind) => {
              const next = fixedValueMode(operandType(partner, choices));
              onChange(
                kind === "field"
                  ? emptyField()
                  : {
                      kind: "literal",
                      literal: emptyLiteral(
                        next === "typed" ? "decimal" : next,
                      ),
                      typed: true,
                    },
              );
            }}
          />
        </Field>
        {operand.kind === "field" ? (
          <Field label={t(`builder.${noun}`)}>
            <Select
              value={operand.fieldId || null}
              placeholder={t("choose")}
              aria-invalid={
                (!!invalidFieldId && invalidFieldId === operand.fieldId) ||
                undefined
              }
              options={fieldOptions(t, fields, operand.fieldId, choices.fields)}
              onValueChange={(fieldId) => onChange({ kind: "field", fieldId })}
            />
          </Field>
        ) : (
          <Field label={t("type")}>
            <Select
              value={shownType!}
              options={(LITERAL_TYPES.includes(shownType!)
                ? LITERAL_TYPES
                : [shownType!, ...LITERAL_TYPES]
              ).map((type) => ({ value: type, label: t(`types.${type}`) }))}
              onValueChange={(type) =>
                onChange({
                  kind: "literal",
                  literal: emptyLiteral(type as DataType),
                })
              }
            />
          </Field>
        )}
      </div>
      {operand.kind === "literal" ? (
        <LiteralField
          label={t("builder.fixedValue")}
          type={inputType!}
          literal={operand.literal}
          currency={
            inputType === "decimal" &&
            (operand.literal.currency !== undefined ||
              choices.fields.some((field) => field.unit === "currency"))
          }
          onChange={(literal) =>
            onChange({
              kind: "literal",
              literal:
                mode === "typed" ? typedNumericLiteral(literal) : literal,
              ...(operand.typed ? { typed: true as const } : {}),
            })
          }
        />
      ) : null}
    </BuilderRow>
  );
}

/** An operand, or two operands with an arithmetic operator. */
function ValueEditor({
  label,
  value,
  partner,
  role,
  choices,
  noun,
  invalidFieldId,
  onChange,
}: {
  label: string;
  value: VisualValue;
  /** The value next to this one (other branch, wrapped value), if any. */
  partner: VisualOperand | null;
  role: "value" | "branch";
  choices: BuilderChoices;
  noun: BuilderNoun;
  invalidFieldId?: string;
  onChange: (value: VisualValue) => void;
}) {
  const t = useT("data");
  const left = value.kind === "arithmetic" ? value.left : value;
  const right = value.kind === "arithmetic" ? value.right : null;
  const offered = choices.arithmetic(left, right ?? emptyField());
  const operator = value.kind === "arithmetic" ? value.operator : "";
  const operators: VisualArithmeticOperator[] =
    operator && !offered.includes(operator) ? [operator, ...offered] : offered;
  const leftFields = right
    ? choices.operandFields(right, "arithmetic")
    : role === "branch"
      ? choices.operandFields(partner, "branch")
      : choices.fields;
  return (
    <div data-slot="builder-value" className="grid min-w-0 gap-3">
      <OperandField
        label={label}
        operand={left}
        partner={right ?? (role === "branch" ? partner : null)}
        fields={leftFields}
        choices={choices}
        noun={noun}
        invalidFieldId={invalidFieldId}
        onChange={(operand) =>
          onChange(
            value.kind === "arithmetic" ? { ...value, left: operand } : operand,
          )
        }
      />
      <Field label={t("builder.operation")}>
        <Select
          value={operator || NO_OPERATION}
          options={[
            { value: NO_OPERATION, label: t("builder.arithmetic.none") },
            ...VISUAL_ARITHMETIC.filter((op) => operators.includes(op)).map(
              (op) => ({ value: op, label: t(`builder.arithmetic.${op}`) }),
            ),
          ]}
          onValueChange={(next) =>
            onChange(
              next === NO_OPERATION
                ? left
                : {
                    kind: "arithmetic",
                    operator: next as VisualArithmeticOperator,
                    left,
                    right: right ?? emptyField(),
                  },
            )
          }
        />
      </Field>
      {value.kind === "arithmetic" ? (
        <OperandField
          label={t("builder.secondValue")}
          operand={value.right}
          partner={value.left}
          fields={choices.operandFields(value.left, "arithmetic")}
          choices={choices}
          noun={noun}
          invalidFieldId={invalidFieldId}
          onChange={(operand) => onChange({ ...value, right: operand })}
        />
      ) : null}
    </div>
  );
}

const asOperand = (value: VisualValue): VisualOperand | null =>
  value.kind === "arithmetic" ? null : value;

function WrapEditor({
  wrap,
  value,
  choices,
  noun,
  invalidFieldId,
  onChange,
}: {
  wrap: VisualWrap | undefined;
  value: VisualValue;
  choices: BuilderChoices;
  noun: BuilderNoun;
  invalidFieldId?: string;
  onChange: (wrap: VisualWrap | undefined) => void;
}) {
  const t = useT("data");
  return (
    <>
      <div className="grid min-w-0 gap-3 phone:grid-cols-2">
        <Field label={t("builder.result")}>
          <Select
            value={wrap?.fn ?? "none"}
            options={(["none", "round", "abs", "coalesce"] as const).map(
              (fn) => ({ value: fn, label: t(`builder.wrap.${fn}`) }),
            )}
            onValueChange={(fn) =>
              onChange(
                fn === "round"
                  ? { fn: "round", digits: 0 }
                  : fn === "abs"
                    ? { fn: "abs" }
                    : fn === "coalesce"
                      ? { fn: "coalesce", fallback: emptyField() }
                      : undefined,
              )
            }
          />
        </Field>
        {wrap?.fn === "round" ? (
          <Field label={t("builder.digits")}>
            <Input
              type="number"
              min={0}
              max={18}
              step={1}
              inputMode="numeric"
              value={Number.isSafeInteger(wrap.digits) ? wrap.digits : ""}
              onChange={(e) => {
                const digits = Number(e.target.value);
                onChange({
                  fn: "round",
                  digits:
                    e.target.value !== "" &&
                    Number.isInteger(digits) &&
                    digits >= 0 &&
                    digits <= 18
                      ? digits
                      : Number.NaN,
                });
              }}
            />
          </Field>
        ) : null}
      </div>
      {wrap?.fn === "coalesce" ? (
        <OperandField
          label={t("builder.wrap.coalesce")}
          operand={wrap.fallback}
          partner={asOperand(value)}
          fields={choices.operandFields(asOperand(value), "fallback")}
          choices={choices}
          noun={noun}
          invalidFieldId={invalidFieldId}
          onChange={(fallback) => onChange({ fn: "coalesce", fallback })}
        />
      ) : null}
    </>
  );
}

/** A value (optionally wrapped), an if … then … otherwise, or a condition. */
export function CalculationBuilder({
  model,
  choices,
  noun = "column",
  invalidFieldId,
  onChange,
}: {
  model: VisualCalculation;
  choices: BuilderChoices;
  noun?: BuilderNoun;
  invalidFieldId?: string;
  onChange: (model: VisualCalculation) => void;
}) {
  const t = useT("data");
  const switchKind = (kind: VisualCalculation["kind"]) => {
    const value: VisualValue =
      model.kind === "value"
        ? model.value
        : model.kind === "if"
          ? model.then
          : emptyField();
    const condition =
      model.kind === "value" ? emptyCondition() : model.condition;
    onChange(
      kind === "value"
        ? { kind, value }
        : kind === "if"
          ? { kind, condition, then: value, else: emptyField() }
          : { kind, condition },
    );
  };
  return (
    <div data-slot="calculation-builder" className="grid min-w-0 gap-3">
      <Field label={t("builder.kind")}>
        <Select
          value={model.kind}
          options={(["value", "if", "boolean"] as const).map((kind) => ({
            value: kind,
            label: t(`builder.kinds.${kind}`),
          }))}
          onValueChange={(kind) =>
            switchKind(kind as VisualCalculation["kind"])
          }
        />
      </Field>
      {model.kind === "value" ? (
        <>
          <ValueEditor
            label={t("builder.value")}
            value={model.value}
            partner={null}
            role="value"
            choices={choices}
            noun={noun}
            invalidFieldId={invalidFieldId}
            onChange={(value) => onChange({ ...model, value })}
          />
          <WrapEditor
            wrap={model.wrap}
            value={model.value}
            choices={choices}
            noun={noun}
            invalidFieldId={invalidFieldId}
            onChange={(wrap) => {
              const { wrap: _wrap, ...rest } = model;
              onChange(wrap ? { ...rest, wrap } : rest);
            }}
          />
        </>
      ) : (
        <ConditionBuilder
          condition={model.condition}
          choices={choices}
          noun={noun}
          invalidFieldId={invalidFieldId}
          onChange={(condition) => onChange({ ...model, condition })}
        />
      )}
      {model.kind === "if" ? (
        <>
          <ValueEditor
            label={t("builder.then")}
            value={model.then}
            partner={asOperand(model.else)}
            role="branch"
            choices={choices}
            noun={noun}
            invalidFieldId={invalidFieldId}
            onChange={(then) => onChange({ ...model, then })}
          />
          <ValueEditor
            label={t("builder.else")}
            value={model.else}
            partner={asOperand(model.then)}
            role="branch"
            choices={choices}
            noun={noun}
            invalidFieldId={invalidFieldId}
            onChange={(otherwise) => onChange({ ...model, else: otherwise })}
          />
        </>
      ) : null}
    </div>
  );
}
