"use client";
import type { DataExpression, DataField } from "@netrics/domain";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { ExpressionEditor } from "../../expression-editor";
import type { StepFormState } from "./step-state";

/** A calculation's name: the column it adds. */
export function CalculationName({
  state: { name, setName },
  nameId,
  t,
}: {
  state: StepFormState;
  nameId: string;
  t: WebTranslator<"data">;
}) {
  return (
    <div className="field">
      <label htmlFor={nameId}>{t("newName")}</label>
      <input
        id={nameId}
        required
        maxLength={100}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
    </div>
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
    <ExpressionEditor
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
