"use client";
import type { DataExpression, DataField } from "@netrics/domain";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { ExpressionField } from "../../fields/expression-field";
import type { StepFormState } from "./step-state";

/** A calculation's name: the column it adds. */
export function CalculationName({
  state: { name, setName, fieldErrors },
  nameId,
  t,
}: {
  state: StepFormState;
  nameId: string;
  t: WebTranslator<"data">;
}) {
  return (
    <Field label={t("newName")} error={fieldErrors.name}>
      <Input
        id={nameId}
        maxLength={100}
        autoComplete="off"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
    </Field>
  );
}

/** A filter's condition or a calculation's formula. */
export function ExpressionStep({
  state: {
    operation,
    expressionDraft,
    setExpressionDraft,
    expressionProblem,
    setExpressionProblem,
  },
  fields,
  initialExpression,
  t,
}: {
  state: StepFormState;
  fields: DataField[];
  initialExpression: DataExpression | undefined;
  t: WebTranslator<"data">;
}) {
  return (
    <ExpressionField
      key={operation}
      label={t(
        operation === "filter" ? "builder.keepWhen" : "builder.newValue",
      )}
      target={operation === "filter" ? "condition" : "calculation"}
      fields={fields}
      initial={initialExpression}
      draft={expressionDraft}
      onDraftChange={(next) => {
        setExpressionDraft(next);
        setExpressionProblem(undefined);
      }}
      problem={expressionProblem}
    />
  );
}
