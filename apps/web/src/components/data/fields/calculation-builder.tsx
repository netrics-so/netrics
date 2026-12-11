"use client";
import {
  VISUAL_ARITHMETIC,
  type DataField,
  type DataType,
  type VisualArithmeticOperator,
  type VisualCalculation,
  type VisualOperand,
  type VisualValue,
  type VisualWrap,
} from "@netrics/domain";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import type { BuilderChoices } from "@/lib/builder-choices";
import { useT } from "@/lib/i18n/client";
import {
  asOperand,
  editedFixedValue,
  emptyLiteral,
  fixedValueView,
  literalTypeOptions,
  newOperand,
  offersCurrency,
  roundDigits,
  switchCalculationKind,
  valueView,
  withOperation,
  wrapOf,
} from "../lib/builder-logic";
import {
  BuilderRow,
  ConditionBuilder,
  fieldOptions,
  type BuilderNoun,
} from "./condition-builder";
import { ColumnPicker } from "../fields";
import { useShowIncomplete } from "./incomplete";
import { LiteralField } from "./literal-field";

/** A Select value for "no operation" (never an operator). */
const NO_OPERATION = "none";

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
  // After an apply found the rows incomplete: an empty picker says so.
  const incomplete = useShowIncomplete();
  // A value opened with the builder keeps its type; one added here follows
  // its neighbour or its text until a type is picked (#630).
  const { mode, inputType, shownType } = fixedValueView(
    operand,
    partner,
    choices,
  );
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
            onValueChange={(kind) =>
              onChange(newOperand(kind, partner, choices))
            }
          />
        </Field>
        {operand.kind === "field" ? (
          <Field
            label={t(`builder.${noun}`)}
            error={
              incomplete && !operand.fieldId
                ? t("stepForm.chooseColumn")
                : undefined
            }
          >
            {/* Searchable from 13 columns on, as every column picker. */}
            <ColumnPicker
              columns={choices.fields.length}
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
              options={literalTypeOptions(shownType!).map((type) => ({
                value: type,
                label: t(`types.${type}`),
              }))}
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
          currency={offersCurrency(inputType, operand.literal, choices)}
          onChange={(literal) =>
            onChange(editedFixedValue(operand, mode, literal))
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
  const { left, right, operator, operators, leftFields } = valueView(
    value,
    partner,
    role,
    choices,
  );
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
              withOperation(
                left,
                right,
                next === NO_OPERATION ? "" : (next as VisualArithmeticOperator),
              ),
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
            onValueChange={(fn) => onChange(wrapOf(fn))}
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
              onChange={(e) =>
                onChange({ fn: "round", digits: roundDigits(e.target.value) })
              }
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
  const switchKind = (kind: VisualCalculation["kind"]) =>
    onChange(switchCalculationKind(model, kind));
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
