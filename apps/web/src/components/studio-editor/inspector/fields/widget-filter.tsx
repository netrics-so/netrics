"use client";

import { Button } from "@netrics/ui/components/button";
import { Icon } from "@netrics/ui/components/icon";
import { useState } from "react";

import type {
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";
import {
  DataProcessingError,
  emptyVisualModel,
  formatDataFormula,
  fromVisual,
  visualModelComplete,
  type DataExpression,
  type DataField,
} from "@netrics/domain";

import { ExpressionField } from "@/components/data/fields/expression-field";
import {
  resolveExpressionDraft,
  switchExpressionView,
  type ExpressionDraft,
} from "@/lib/expression-draft";
import { dataErrorKey } from "@/lib/data-editing";
import { useLocale, useT } from "@/lib/i18n/client";
import { formulaDraftKey, widgetName } from "@/lib/studio-document";

import { useHeld } from "../../session/use-held";

type CatalogModel = PublishedModelCatalog["models"][number];

/*
 * A data widget's filter on its rows (spec "Shared parts adopted":
 * `ExpressionField` for every filter expression; web UI redesign, stage 5): its
 * unapplied draft is the widget's formula draft in the Studio's unfinished-text
 * registry (`formulaDraftKey`).
 */

/** The formula text of a draft as the Studio keeps it (`formulaDraftKey`). */
function draftText(
  draft: ExpressionDraft,
  fields: readonly DataField[],
): string {
  if (draft.view === "formula") return draft.text;
  return visualModelComplete(draft.model)
    ? formatDataFormula(fromVisual(draft.model), fields)
    : "";
}

/** A kept formula text as the field's draft: rows where they can show it. */
function draftOf(text: string, fields: readonly DataField[]): ExpressionDraft {
  const formula = { view: "formula" as const, text, edited: true };
  if (!text.trim()) return formula;
  try {
    return switchExpressionView(formula, "condition", fields);
  } catch {
    return formula;
  }
}

/** Whether a draft says "no filter": no text, or no rows. */
function emptyDraft(draft: ExpressionDraft): boolean {
  return draft.view === "formula"
    ? draft.text.trim() === ""
    : JSON.stringify(draft.model) ===
        JSON.stringify(emptyVisualModel("condition"));
}

/**
 * The filter on the widget's rows (`ExpressionField`, rows or formula).
 * What is not applied yet is the widget's formula draft, held by the
 * Studio under `formulaDraftKey(widget)` (Save refuses while it is held,
 * and it outlives a reselection): Apply takes it, Discard drops it.
 */
export function WidgetFilterField({
  widget,
  slideId,
  label,
  fields,
  published,
  onApply,
}: {
  /** Its widget: an issue about the unapplied filter leads here. */
  widget: DashboardWidget;
  /** The slide the widget is on (the held draft is listed there). */
  slideId: string | null;
  /** Its label; "Filter" unless the widget words it ("Row filter"). */
  label?: string;
  /** What the filter may name: the source's fields, by name. */
  fields: readonly DataField[];
  published: DataExpression | undefined;
  /** Takes the filter (undefined: none). */
  onApply: (filter: DataExpression | undefined) => void;
}) {
  const t = useT("studio.fields.measure");
  const data = useT("data.dashboard");
  const locale = useLocale();
  // The unapplied text, held per widget and type (another type's editor
  // never reads it) until Apply or Discard; `keep` says whether to hold.
  const formula = useHeld({
    key: formulaDraftKey(widget),
    value: "",
    at: {
      widgetId: widget.id,
      slideId,
      tab: "data",
      fieldId: widgetFilterId(widget.id),
      label: widgetName(widget, locale),
    },
    parse: (text, keep: boolean) =>
      keep ? { ok: false, issue: null } : { ok: true, value: text },
  });
  const held = formula.held ? formula.text : undefined;
  const onHeld = (text: string | undefined) =>
    formula.onTextChange(text ?? "", text !== undefined);
  const [draft, setDraft] = useState<ExpressionDraft | undefined>(() =>
    held === undefined ? undefined : draftOf(held, fields),
  );
  const errors = useT("data.errors");
  const [problem, setProblem] = useState<
    { code: string; fieldId?: string; message: string } | undefined
  >(undefined);
  // The held text dropped elsewhere (another source chosen, Discard, a
  // reload): the field shows the filter as it is again.
  const [seen, setSeen] = useState(held);
  if (held !== seen) {
    setSeen(held);
    if (held === undefined && draft !== undefined) {
      setDraft(undefined);
      setProblem(undefined);
    }
  }
  const publishedText = published ? formatDataFormula(published, fields) : "";
  const change = (next: ExpressionDraft) => {
    setDraft(next);
    setProblem(undefined);
    const text = draftText(next, fields);
    // Rows still being built are held as they are; a finished draft only
    // when it says something else than the filter applied.
    const finished =
      next.view === "formula" ||
      emptyDraft(next) ||
      visualModelComplete(next.model);
    onHeld(
      next.edited && !(finished && text === publishedText) ? text : undefined,
    );
  };
  const apply = () => {
    if (!draft) return;
    try {
      onApply(
        emptyDraft(draft)
          ? undefined
          : resolveExpressionDraft(draft, published, "condition", fields),
      );
      setDraft(undefined);
      onHeld(undefined);
    } catch (failure) {
      setProblem({
        code: failure instanceof DataProcessingError ? failure.code : "invalid",
        ...(failure instanceof DataProcessingError && failure.fieldId
          ? { fieldId: failure.fieldId }
          : {}),
        message: errors(dataErrorKey(failure)),
      });
    }
  };
  const discard = () => {
    setDraft(undefined);
    setProblem(undefined);
    onHeld(undefined);
  };
  return (
    <div id={widgetFilterId(widget.id)} className="flex min-w-0 flex-col gap-2">
      <ExpressionField
        label={label ?? t("filter")}
        target="condition"
        fields={fields}
        initial={published}
        draft={draft}
        onDraftChange={change}
        {...(problem
          ? {
              problem: {
                code: problem.code,
                ...(problem.fieldId ? { fieldId: problem.fieldId } : {}),
              },
            }
          : {})}
        description={
          held !== undefined ? data("applyBeforeSave") : t("filterHelp")
        }
      />
      {problem ? (
        <p
          role="alert"
          className="m-0 flex items-start gap-1.5 text-[13px] leading-5 break-words text-bad"
        >
          <Icon name="error" size={14} className="mt-[3px] shrink-0" />
          <span className="min-w-0">{problem.message}</span>
        </p>
      ) : null}
      {held !== undefined ? (
        <div className="flex flex-wrap gap-2">
          <Button size="small" variant="secondary" onClick={apply}>
            {data("applyFilter")}
          </Button>
          <Button size="small" variant="ghost" onClick={discard}>
            {data("discardFilter")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The element an issue about a widget's unapplied filter leads to: the
 * filter's first control (the rows-or-formula switch) takes the focus.
 */
export function widgetFilterId(widgetId: string): string {
  return `widget-filter-${widgetId}`;
}

/** A model's dimensions as the fields a filter may name. */
export function dimensionFields(model: CatalogModel | undefined): DataField[] {
  return (model?.dimensions ?? []).map((dimension) => ({
    id: dimension.id,
    name: dimension.name,
    type: dimension.type,
    nullable: true,
  }));
}
