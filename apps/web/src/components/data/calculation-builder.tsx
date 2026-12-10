"use client";
import { useId } from "react";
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
import type { BuilderChoices } from "@/lib/builder-choices";
import { useT } from "@/lib/i18n/client";
import {
  ConditionBuilder,
  FieldOptions,
  type BuilderNoun,
} from "./condition-builder";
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
} from "./lib/builder-logic";
import { LiteralField } from "./literal-field";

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
  const t = useT("data"),
    id = useId();
  // A value opened with the builder keeps its type; one added here follows
  // its neighbour or its text until a type is picked (#630).
  const { mode, inputType, shownType } = fixedValueView(
    operand,
    partner,
    choices,
  );
  return (
    <div role="group" aria-label={label} className="data-builder-row">
      <div className="field">
        <label htmlFor={id + "-source"}>{t("builder.source")}</label>
        <select
          id={id + "-source"}
          value={operand.kind}
          onChange={(e) =>
            onChange(newOperand(e.target.value, partner, choices))
          }
        >
          <option value="field">{t(`builder.${noun}`)}</option>
          <option value="literal">{t("builder.fixedValue")}</option>
        </select>
      </div>
      {operand.kind === "field" ? (
        <div className="field">
          <label htmlFor={id + "-field"}>{t(`builder.${noun}`)}</label>
          <select
            id={id + "-field"}
            value={operand.fieldId}
            aria-invalid={
              (!!invalidFieldId && invalidFieldId === operand.fieldId) ||
              undefined
            }
            onChange={(e) =>
              onChange({ kind: "field", fieldId: e.target.value })
            }
          >
            <FieldOptions
              fields={fields}
              value={operand.fieldId}
              all={choices.fields}
            />
          </select>
        </div>
      ) : (
        <>
          <div className="field">
            <label htmlFor={id + "-type"}>{t("type")}</label>
            <select
              id={id + "-type"}
              value={shownType!}
              onChange={(e) => {
                onChange({
                  kind: "literal",
                  literal: emptyLiteral(e.target.value as DataType),
                });
              }}
            >
              {literalTypeOptions(shownType!).map((type) => (
                <option key={type} value={type}>
                  {t(`types.${type}`)}
                </option>
              ))}
            </select>
          </div>
          <LiteralField
            label={t("builder.fixedValue")}
            type={inputType!}
            literal={operand.literal}
            currency={offersCurrency(inputType, operand.literal, choices)}
            onChange={(literal) =>
              onChange(editedFixedValue(operand, mode, literal))
            }
          />
        </>
      )}
    </div>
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
  const t = useT("data"),
    id = useId();
  const { left, right, operator, operators, leftFields } = valueView(
    value,
    partner,
    role,
    choices,
  );
  return (
    <div className="data-builder-value">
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
      <div className="field">
        <label htmlFor={id}>{t("builder.operation")}</label>
        <select
          id={id}
          value={operator}
          onChange={(e) =>
            onChange(
              withOperation(
                left,
                right,
                e.target.value as VisualArithmeticOperator | "",
              ),
            )
          }
        >
          <option value="">{t("builder.arithmetic.none")}</option>
          {VISUAL_ARITHMETIC.filter((op) => operators.includes(op)).map(
            (op) => (
              <option key={op} value={op}>
                {t(`builder.arithmetic.${op}`)}
              </option>
            ),
          )}
        </select>
      </div>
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
  const t = useT("data"),
    id = useId();
  return (
    <>
      <div className="field">
        <label htmlFor={id}>{t("builder.result")}</label>
        <select
          id={id}
          value={wrap?.fn ?? "none"}
          onChange={(e) => onChange(wrapOf(e.target.value))}
        >
          {(["none", "round", "abs", "coalesce"] as const).map((fn) => (
            <option key={fn} value={fn}>
              {t(`builder.wrap.${fn}`)}
            </option>
          ))}
        </select>
      </div>
      {wrap?.fn === "round" ? (
        <div className="field">
          <label htmlFor={id + "-digits"}>{t("builder.digits")}</label>
          <input
            id={id + "-digits"}
            type="number"
            min={0}
            max={18}
            step={1}
            value={Number.isSafeInteger(wrap.digits) ? wrap.digits : ""}
            onChange={(e) =>
              onChange({ fn: "round", digits: roundDigits(e.target.value) })
            }
          />
        </div>
      ) : null}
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
  const t = useT("data"),
    id = useId();
  const switchKind = (kind: VisualCalculation["kind"]) =>
    onChange(switchCalculationKind(model, kind));
  return (
    <div className="data-builder">
      <div className="field">
        <label htmlFor={id}>{t("builder.kind")}</label>
        <select
          id={id}
          value={model.kind}
          onChange={(e) =>
            switchKind(e.target.value as VisualCalculation["kind"])
          }
        >
          {(["value", "if", "boolean"] as const).map((kind) => (
            <option key={kind} value={kind}>
              {t(`builder.kinds.${kind}`)}
            </option>
          ))}
        </select>
      </div>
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
