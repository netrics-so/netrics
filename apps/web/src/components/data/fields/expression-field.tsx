"use client";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  DataProcessingError,
  visualProblem,
  type DataExpression,
  type DataField,
  type VisualCalculation,
  type VisualTarget,
} from "@netrics/domain";
// One label row for two views (the formula input it labels, or the rows
// it names as a group), which no single Field holds.
// eslint-disable-next-line no-restricted-imports -- see above
import { FieldLabel } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { builderChoices } from "@/lib/builder-choices";
import { dataErrorCodeKey } from "@/lib/data-errors";
import {
  initialExpressionDraft,
  switchExpressionView,
  type ExpressionDraft,
} from "@/lib/expression-draft";
import { useT } from "@/lib/i18n/client";
import { CalculationBuilder } from "./calculation-builder";
import { ConditionBuilder, type BuilderNoun } from "./condition-builder";
import { FormulaInput } from "./formula-input";
import { ShowIncompleteContext } from "./incomplete";

/**
 * Edits one expression as visual rows or as formula text, on @netrics/ui
 * (the Data area's version of the legacy ExpressionEditor, same props).
 * Controlled: the draft lives with the caller, and only edits mark it
 * edited. A problem (a switch the builder cannot show, a row that does
 * not check) is an alert that describes the editor.
 */
export function ExpressionField({
  label,
  target,
  fields,
  noun = "column",
  initial,
  draft,
  onDraftChange,
  problem,
  description,
}: {
  label: string;
  target: VisualTarget;
  fields: readonly DataField[];
  noun?: BuilderNoun;
  initial: DataExpression | undefined;
  draft: ExpressionDraft | undefined;
  onDraftChange: (draft: ExpressionDraft) => void;
  problem?: { code: string; fieldId?: string };
  /** One line under the rows or the formula, tied to them (how to write it). */
  description?: string;
}) {
  const t = useT("data"),
    id = useId();
  const current = useMemo(
    () => draft ?? initialExpressionDraft(initial, target, fields),
    [draft, initial, target, fields],
  );
  const choices = useMemo(() => builderChoices(fields), [fields]);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const model = current.view === "visual" ? current.model : null;
  const edited = current.edited;
  const inline = useMemo(
    () => (model && edited ? visualProblem(model, fields, target) : null),
    [model, edited, fields, target],
  );
  // An unfinished model is reported when saving, not while it is being
  // built: after an apply found it incomplete (problem builder_incomplete),
  // each empty picker and value says so at its field, until the rows are
  // complete again. Only what no field can show is said below the rows.
  const incompleteNow = useMemo(
    () =>
      model
        ? visualProblem(model, fields, target)?.code === "builder_incomplete"
        : false,
    [model, fields, target],
  );
  const [reported, setReported] = useState(false);
  if (problem?.code === "builder_incomplete" && !reported && incompleteNow)
    setReported(true);
  if (reported && !incompleteNow) setReported(false);
  const rows = useRef<HTMLDivElement>(null);
  const [unmarked, setUnmarked] = useState(false);
  useLayoutEffect(() => {
    setUnmarked(
      reported && !rows.current?.querySelector('[aria-invalid="true"]'),
    );
  });
  const shown = inline && inline.code !== "builder_incomplete" ? inline : null;
  const invalidFieldId = problem?.fieldId ?? shown?.fieldId;
  const errorCode =
    switchError ?? shown?.code ?? (unmarked ? "builder_incomplete" : null);
  const errorId = id + "-error",
    noteId = id + "-note",
    labelId = id + "-label",
    formulaId = id + "-formula",
    descriptionId = description ? id + "-description" : undefined;
  const switchTo = (view: ExpressionDraft["view"]) => {
    if (view === current.view) return;
    try {
      onDraftChange(switchExpressionView(current, target, fields));
      setSwitchError(null);
    } catch (error) {
      if (!(error instanceof DataProcessingError)) throw error;
      setSwitchError(error.code);
    }
  };
  const visualEdit = (next: ExpressionDraft & { view: "visual" }) => {
    setSwitchError(null);
    onDraftChange(next);
  };
  const note = current.view === "formula" && current.note ? noteId : undefined;
  return (
    <div data-slot="expression-field" className="grid min-w-0 gap-3">
      {/* Field's label row with the view toggle at its end; the toggle
          wraps under the label when they do not fit (a phone, a long
          German title). The label names the formula, or the rows' group. */}
      <FieldLabel
        label={label}
        {...(current.view === "formula"
          ? { htmlFor: formulaId }
          : { id: labelId })}
        actions={
          <SegmentedControl
            label={t("builder.view")}
            labelHidden
            value={current.view}
            options={[
              { value: "visual", label: t("builder.visual") },
              { value: "formula", label: t("formula") },
            ]}
            onValueChange={(view) => switchTo(view as ExpressionDraft["view"])}
          />
        }
      />
      {current.view === "formula" ? (
        <>
          {current.note ? (
            <p
              id={noteId}
              className="m-0 text-[13px] leading-5 break-words text-ink-muted"
            >
              {t(`builder.notVisual.${current.note}`)}
            </p>
          ) : null}
          <FormulaInput
            id={formulaId}
            value={current.text}
            fields={fields}
            noun={noun}
            invalid={!!errorCode || !!problem}
            describedBy={
              [note, descriptionId, errorCode ? errorId : null]
                .filter(Boolean)
                .join(" ") || undefined
            }
            onChange={(text) => {
              setSwitchError(null);
              onDraftChange({ ...current, text, edited: true });
            }}
          />
        </>
      ) : (
        <div
          ref={rows}
          role="group"
          aria-labelledby={labelId}
          aria-describedby={
            [descriptionId, errorCode ? errorId : null]
              .filter(Boolean)
              .join(" ") || undefined
          }
        >
          <ShowIncompleteContext.Provider value={reported}>
            {current.model.kind === "condition" ? (
              <ConditionBuilder
                condition={current.model}
                choices={choices}
                noun={noun}
                invalidFieldId={invalidFieldId}
                onChange={(condition) =>
                  visualEdit({ view: "visual", model: condition, edited: true })
                }
              />
            ) : (
              <CalculationBuilder
                model={current.model}
                choices={choices}
                noun={noun}
                invalidFieldId={invalidFieldId}
                onChange={(calculation: VisualCalculation) =>
                  visualEdit({
                    view: "visual",
                    model: calculation,
                    edited: true,
                  })
                }
              />
            )}
          </ShowIncompleteContext.Provider>
        </div>
      )}
      {description ? (
        <p id={descriptionId} className="m-0 text-sm text-ink-muted">
          {description}
        </p>
      ) : null}
      {errorCode ? (
        <p
          id={errorId}
          role="alert"
          className="m-0 flex items-start gap-1.5 text-[13px] leading-5 break-words text-bad"
        >
          <Icon name="error" size={14} className="mt-[3px] shrink-0" />
          <span className="min-w-0">
            {t(`errors.${dataErrorCodeKey(errorCode)}`)}
          </span>
        </p>
      ) : null}
    </div>
  );
}
