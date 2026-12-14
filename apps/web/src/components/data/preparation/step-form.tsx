"use client";
import { useEffect, useId, useRef, useState } from "react";
import {
  DataProcessingError,
  parseDataFormula,
  formatDataFormula,
  type DataField,
  type PreparationNode,
  type PreparationGraph,
} from "@netrics/domain";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";
import type { DataSource } from "@/lib/data-api";
import { dataErrorKey, newDataId } from "@/lib/data-editing";
import {
  preparationInputNodes,
  buildAppendStep,
  PreparationStepFailureShown,
  stepDraft,
  preparationKey,
} from "@/lib/preparation-editing";
import { resolveExpressionDraft } from "@/lib/expression-draft";
import { useLocale, useT } from "@/lib/i18n/client";
import { detectedCasts, detectTypeSteps } from "@/lib/type-detection";
import { ColumnChecks, ColumnSelect } from "../fields/columns";
import {
  AppendStep,
  appendMapping,
  useAppendSchemas,
} from "./steps/append-step";
import { CastStep } from "./steps/cast-step";
import { DeduplicateStep } from "./steps/deduplicate-step";
import { DetectStep, useDetectedColumns } from "./steps/detect-step";
import { CalculationName, ExpressionStep } from "./steps/expression-step";
import { FORMAT_TYPES, FormatStep } from "./steps/format-step";
import { GroupStep } from "./steps/group-step";
import { JoinStep, useJoinFields } from "./steps/join-step";
import { RenameStep } from "./steps/rename-step";
import { ReplaceStep } from "./steps/replace-step";
import { SourceStep } from "./steps/source-step";
import type { StepKind } from "./step-kinds";
import { failedField, replaceValue, stepFieldErrors } from "./step-validation";
import { operations, useStepFormState } from "./steps/step-state";

export function StepForm({
  workspaceId,
  input,
  fields,
  sources,
  busy,
  graph,
  initial,
  draft,
  kind,
  onApply,
  onCancel,
  onDraft,
}: {
  workspaceId: string;
  input: string;
  fields: DataField[];
  sources: DataSource[];
  busy: boolean;
  graph?: PreparationGraph;
  initial?: PreparationNode;
  draft?: { id: string; version: number };
  /** A new step's kind, as chosen from "Add a step". */
  kind?: StepKind;
  onApply: (nodes: PreparationNode[]) => Promise<void>;
  onCancel: () => void;
  /**
   * The step as the form stands, whenever it changes (#950): the nodes it
   * would apply, or null while it is incomplete or does not check here.
   */
  onDraft?: (nodes: PreparationNode[] | null) => void;
}) {
  const t = useT("data"),
    locale = useLocale(),
    nameId = useId(),
    form = useRef<HTMLFormElement>(null);
  const state = useStepFormState({ input, fields, initial, kind, locale, t });
  const {
    operation,
    setOperation,
    fieldId,
    setFieldId,
    keys,
    setKeys,
    renames,
    name,
    expressionDraft,
    setExpressionDraft,
    setExpressionProblem,
    toType,
    onError,
    castRead,
    detected,
    detectChoices,
    loadingDetect,
    from,
    to,
    fromNull,
    toNull,
    format,
    setFormat,
    keep,
    sourceId,
    other,
    joinKeys,
    appendInputs,
    matchColumns,
    loadingAppend,
    mode,
    cardinality,
    namePrefix,
    aggregates,
    aggregateFilters,
    error,
    setError,
    loadingOther,
    fieldErrors,
    setFieldErrors,
  } = state;
  const initialExpression =
    initial && "expression" in initial ? initial.expression : undefined;
  const castReadable =
    fields.find((field) => field.id === fieldId)?.type === "string" &&
    toType !== "string" &&
    toType !== "json";
  // A value the chosen type does not read fails on apply, naming its
  // column, or becomes empty with "Use an empty value".
  const detectCasts = detectedCasts(detected ?? [], detectChoices, locale);
  const inputNodes = graph
    ? preparationInputNodes(graph, initial?.id ?? "")
    : [];
  const nodeName = (node: PreparationNode) =>
    node.type === "source"
      ? (sources.find((source) => source.id === node.datasetId)?.name ??
        node.datasetId)
      : node.type === "calculate"
        ? node.name
        : t(node.type);
  useJoinFields({ state, workspaceId, graph, draft, t });
  useDetectedColumns({ state, workspaceId, graph, input, draft, locale, t });
  useAppendSchemas({ state, workspaceId, graph, initial, draft, t });
  function mappingFor(choice: string): Record<string, string> {
    return appendMapping(state, initial, choice);
  }
  // IDs a new step keeps while its form is open, so every draft of it (and
  // the applied step) is the same step to the preview (#950).
  const [newIds] = useState(() => ({
    step: newDataId(),
    field: newDataId(),
    prefix: newDataId() + ".",
  }));
  /** The nodes the form describes; throws when they cannot be built. */
  function buildStep(): PreparationNode[] {
    const id = initial?.id ?? newIds.step;
    const added: PreparationNode[] = [];
    // A dataset chosen as an input becomes a source step, named after its
    // slot so the draft stays the same step while the form is open.
    const resolveInput = (choice: string, slot: string) => {
      if (
        choice.startsWith("step:") &&
        inputNodes.some((node) => node.id === choice.slice(5))
      )
        return choice.slice(5);
      if (
        !choice.startsWith("dataset:") ||
        !sources.some((source) => source.id === choice.slice(8))
      )
        throw new DataProcessingError("preparation_input_invalid");
      const source: PreparationNode = {
        id: `${newIds.step}.${slot}`,
        type: "source",
        datasetId: choice.slice(8),
      };
      added.push(source);
      return source.id;
    };
    if (operation === "detect") {
      const nodes = detectTypeSteps(id, input, detectCasts, onError);
      if (!nodes.length)
        throw new DataProcessingError("preparation_detect_empty");
      return nodes;
    }
    let node: PreparationNode;
    if (operation === "source")
      node = { id, type: "source", datasetId: sourceId };
    else if (operation === "select")
      node = { id, type: "select", input, fields: keys };
    else if (operation === "rename") {
      if (
        new Set(renames.map((rename) => rename.fieldId)).size !== renames.length
      )
        throw new DataProcessingError("preparation_rename_invalid");
      node = {
        id,
        type: "rename",
        input,
        names: Object.fromEntries(
          renames.map(({ fieldId, name }) => [fieldId, name.trim()]),
        ),
      };
    } else if (operation === "cast")
      node = {
        id,
        type: "cast",
        input,
        fieldId,
        to: toType,
        onError,
        ...(castRead && castReadable ? { read: castRead } : {}),
      };
    else if (operation === "replace") {
      const field = fields.find((field) => field.id === fieldId)!;
      node = {
        id,
        type: "replace",
        input,
        fieldId,
        from: fromNull ? null : replaceValue(field.type, from, locale),
        to: toNull ? null : replaceValue(field.type, to, locale),
      };
    } else if (operation === "filter" || operation === "calculate") {
      const expression = resolveExpressionDraft(
        expressionDraft,
        initialExpression,
        operation === "filter" ? "condition" : "calculation",
        fields,
      );
      // Applied unchanged, the step stays the stored object (same key
      // order), so the editor sees no change.
      const unchanged =
        expression === initialExpression &&
        (initial?.type === "filter" ||
          (initial?.type === "calculate" && initial.name === name.trim())) &&
        initial.input === input;
      node = unchanged
        ? initial
        : operation === "filter"
          ? { id, type: "filter", input, expression }
          : {
              id,
              type: "calculate",
              input,
              fieldId:
                initial?.type === "calculate" ? initial.fieldId : newIds.field,
              name: name.trim(),
              expression,
            };
    } else if (operation === "deduplicate")
      node = { id, type: "deduplicate", input, keys, keep };
    else if (operation === "format")
      node = { id, type: "format", input, fieldId, format };
    else if (operation === "group")
      node = {
        id,
        type: "group",
        input,
        keys,
        aggregates: aggregates.map((aggregate) => {
          const text = aggregateFilters[aggregate.id] ?? "";
          const original =
            initial?.type === "group"
              ? initial.aggregates.find((item) => item.id === aggregate.id)
              : undefined;
          const originalText = original?.filter
            ? formatDataFormula(original.filter, fields)
            : "";
          return {
            ...aggregate,
            filter:
              text === originalText
                ? original?.filter
                : text.trim()
                  ? parseDataFormula(text, fields)
                  : undefined,
          };
        }),
      };
    else if (operation === "append") {
      node = buildAppendStep(
        id,
        appendInputs.map((choice, index) => ({
          id: resolveInput(choice, `in${index}`),
          ...(matchColumns ? { mapping: mappingFor(choice) } : {}),
        })),
      );
    } else
      node = {
        id,
        type: "join",
        left: input,
        right: resolveInput(other, "right"),
        keys: joinKeys,
        mode,
        cardinality,
        rightPrefix:
          initial?.type === "join" ? initial.rightPrefix : newIds.prefix,
        ...(namePrefix ? { rightNamePrefix: namePrefix } : {}),
      };
    return [...added, node];
  }
  // The draft for the automatic preview: built like the applied step and
  // checked against the step contract, so a half-typed formula or an empty
  // name previews nothing instead of failing on the server.
  const draftNodes =
    onDraft &&
    !loadingOther &&
    !(operation === "detect" && loadingDetect) &&
    !(operation === "append" && matchColumns && loadingAppend)
      ? stepDraft(buildStep)
      : null;
  // The nodes go out as built: an append's column mappings keep their
  // order, which is the order of its columns (#950).
  const draftKey = draftNodes ? preparationKey(draftNodes) : null;
  useEffect(() => {
    onDraft?.(draftNodes);
    // Only a changed draft is reported (draftKey stands for draftNodes);
    // onDraft can change on every render.
  }, [draftKey]);
  // A field's error goes once the form is edited again; the typed text
  // stays as it was.
  const edits = JSON.stringify([
    operation,
    fieldId,
    keys,
    renames,
    name,
    from,
    to,
    fromNull,
    toNull,
    sourceId,
    other,
    joinKeys,
    appendInputs,
    aggregateFilters,
  ]);
  const [checked, setChecked] = useState(edits);
  if (checked !== edits) {
    setChecked(edits);
    if (Object.keys(fieldErrors).length) setFieldErrors({});
  }
  // After a failed apply, the focus goes to the first field it marked.
  const [focusInvalid, setFocusInvalid] = useState(0);
  useEffect(() => {
    if (!focusInvalid) return;
    form.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]:not([disabled])')
      ?.focus();
  }, [focusInvalid]);
  // Why Apply waits or cannot run yet, in words (disabledReason).
  const waitReason =
    loadingOther || (operation === "append" && matchColumns && loadingAppend)
      ? t("stepForm.loadingColumns")
      : operation === "detect" && loadingDetect
        ? t("detectLoading")
        : operation === "detect" && !detectCasts.length
          ? t("detectNothing")
          : undefined;
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || waitReason) return;
    setError(null);
    setExpressionProblem(undefined);
    const missing = stepFieldErrors(state, fields, t, {
      locale,
      datasets: new Set(sources.map((source) => source.id)),
      inputs: new Set([
        ...inputNodes.map((node) => "step:" + node.id),
        ...sources.map((source) => "dataset:" + source.id),
      ]),
    });
    if (Object.keys(missing).length) {
      setFieldErrors(missing);
      setFocusInvalid((count) => count + 1);
      return;
    }
    try {
      await onApply(buildStep());
    } catch (failure) {
      if (failure instanceof PreparationStepFailureShown) {
        // The step list shows it on the failed step; mark the column here.
        const { fieldId } = failure.location;
        setExpressionProblem(
          fieldId && (operation === "filter" || operation === "calculate")
            ? { code: "step_failed", fieldId }
            : undefined,
        );
        setError(null);
        return;
      }
      const message = t(`errors.${dataErrorKey(failure)}`);
      const field = failedField(operation, failure);
      if (field) {
        setFieldErrors({ [field]: message });
        setFocusInvalid((count) => count + 1);
        return;
      }
      // A formula that does not read marks the formula itself, and the
      // focus goes to it, as to any field the apply marks.
      const marked =
        failure instanceof DataProcessingError &&
        (!!failure.fieldId ||
          operation === "filter" ||
          operation === "calculate");
      setExpressionProblem(
        marked
          ? {
              code: failure.code,
              ...(failure.fieldId ? { fieldId: failure.fieldId } : {}),
            }
          : undefined,
      );
      // Unfinished visual rows are said at their fields (ExpressionField),
      // not in the banner, which is for what no field can show.
      setError(
        failure instanceof DataProcessingError &&
          failure.code === "builder_incomplete"
          ? null
          : message,
      );
      if (marked) setFocusInvalid((count) => count + 1);
    }
  }
  const editingSource = initial?.type === "source";
  const many = { searchable: true };
  return (
    // noValidate: the form checks its fields itself and says what is
    // missing at each (Field's error), not in the browser's bubble.
    <form
      ref={form}
      noValidate
      aria-busy={busy || undefined}
      className="flex min-w-0 flex-col gap-5 p-4"
      onSubmit={(e) => void submit(e)}
    >
      <fieldset
        disabled={busy}
        className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0"
      >
        {editingSource ? null : (
          <Field label={t("operation")}>
            {/* An existing step keeps its kind: shown, read-only. */}
            <Select
              value={operation}
              readOnly={!!initial}
              onValueChange={(next) => {
                setOperation(next as typeof operation);
                setExpressionDraft(undefined);
                setExpressionProblem(undefined);
                setKeys(next === "group" ? [] : fields.map((f) => f.id));
                if (next === "format") {
                  const numeric = fields.find((field) =>
                    FORMAT_TYPES.has(field.type),
                  );
                  setFieldId(numeric?.id ?? "");
                  setFormat(numeric?.format ?? null);
                }
                setError(null);
              }}
              options={operations.map((op) => ({ value: op, label: t(op) }))}
            />
          </Field>
        )}
        {["select", "deduplicate", "group"].includes(operation) ? (
          <ColumnChecks
            label={t(
              operation === "select"
                ? "columns"
                : operation === "group"
                  ? "groupKeys"
                  : "keys",
            )}
            fields={fields}
            value={keys}
            onChange={setKeys}
            error={fieldErrors.keys}
            {...many}
          />
        ) : null}
        {operation === "source" ? (
          <SourceStep state={state} sources={sources} t={t} />
        ) : null}
        {["cast", "replace"].includes(operation) ? (
          <ColumnSelect
            label={t("field")}
            fields={fields}
            value={fieldId}
            onChange={setFieldId}
            error={fieldErrors.field}
            {...many}
          />
        ) : null}
        {operation === "format" ? (
          <FormatStep state={state} fields={fields} t={t} />
        ) : null}
        {operation === "rename" ? (
          <RenameStep state={state} fields={fields} t={t} />
        ) : null}
        {operation === "calculate" ? (
          <CalculationName state={state} nameId={nameId} t={t} />
        ) : null}
        {operation === "filter" || operation === "calculate" ? (
          <ExpressionStep
            state={state}
            fields={fields}
            initialExpression={initialExpression}
            t={t}
          />
        ) : null}
        {operation === "cast" ? (
          <CastStep
            state={state}
            castReadable={castReadable}
            locale={locale}
            t={t}
          />
        ) : null}
        {operation === "detect" ? (
          <DetectStep
            state={state}
            detectCasts={detectCasts}
            locale={locale}
            t={t}
          />
        ) : null}
        {operation === "replace" ? <ReplaceStep state={state} t={t} /> : null}
        {operation === "deduplicate" ? (
          <DeduplicateStep state={state} t={t} />
        ) : null}
        {operation === "append" ? (
          <AppendStep
            state={state}
            mappingFor={mappingFor}
            inputNodes={inputNodes}
            nodeName={nodeName}
            sources={sources}
            t={t}
          />
        ) : null}
        {operation === "join" ? (
          <JoinStep
            state={state}
            fields={fields}
            inputNodes={inputNodes}
            nodeName={nodeName}
            sources={sources}
            t={t}
          />
        ) : null}
        {operation === "group" ? (
          <GroupStep state={state} fields={fields} t={t} />
        ) : null}
      </fieldset>
      {error ? <Banner role="alert" tone="error" title={error} /> : null}
      <Actions>
        <Button
          type="submit"
          loading={!!busy}
          disabled={!!waitReason}
          disabledReason={waitReason}
        >
          {t(busy ? "previewing" : initial ? "applyStepChanges" : "applyStep")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={onCancel}
        >
          {t("cancel")}
        </Button>
      </Actions>
    </form>
  );
}
